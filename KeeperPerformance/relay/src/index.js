// Keeper Garmin-Relay (Cloudflare Worker, kostenloser Tarif ausreichend)
//
// Zweck: Die Garmin Health API liefert Daten per Push/Ping an einen HTTPS-Endpunkt des Entwicklers.
// Dieser Worker
//   1. führt die OAuth-2.0-PKCE-Anmeldung bei Garmin durch (Client-Secret bleibt hier, nie in der App),
//   2. nimmt Garmins Push-Benachrichtigungen entgegen und speichert sie in Cloudflare KV,
//   3. stellt sie der App unter /api/summaries mit einem persönlichen Token bereit,
//   4. reicht optional Trainings an die Garmin Training API weiter.
//
// WICHTIG: Funktioniert erst mit einem von Garmin freigeschalteten Developer-Zugang (Consumer Key/Secret).
// Alle Garmin-URLs sind als Variablen konfigurierbar und müssen nach Freischaltung mit der aktuellen
// Garmin-Dokumentation abgeglichen werden (siehe docs/GARMIN.md). Nur für eine Person (dich) gedacht.

const SUMMARY_TYPES = ["dailies", "sleeps", "hrv", "bodyComps", "userMetrics", "stressDetails", "activities"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/garmin/connect") return connect(env);
      if (url.pathname === "/garmin/callback") return callback(url, env);
      if (url.pathname.startsWith("/garmin/push/") && request.method === "POST") return push(url, request, env);
      if (url.pathname === "/api/summaries") return summaries(url, request, env);
      if (url.pathname === "/api/workouts" && request.method === "POST") return workouts(request, env);
      if (url.pathname === "/health") return json({ ok: true });
      return new Response("Not found", { status: 404 });
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }
  },
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function randomString(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256base64url(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// 1. Anmeldung starten (PKCE)
async function connect(env) {
  const verifier = randomString(48);
  const state = randomString(16);
  await env.KEEPER_KV.put(`pkce:${state}`, verifier, { expirationTtl: 600 });
  const challenge = await sha256base64url(verifier);
  const auth = new URL(env.GARMIN_AUTHORIZE_URL);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("client_id", env.GARMIN_CLIENT_ID);
  auth.searchParams.set("code_challenge", challenge);
  auth.searchParams.set("code_challenge_method", "S256");
  auth.searchParams.set("redirect_uri", `${env.PUBLIC_URL}/garmin/callback`);
  auth.searchParams.set("state", state);
  return Response.redirect(auth.toString(), 302);
}

// 2. Rückkehr von Garmin: Code gegen Token tauschen, App-Token ausgeben
async function callback(url, env) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const verifier = state && (await env.KEEPER_KV.get(`pkce:${state}`));
  if (!code || !verifier) return new Response("Ungültige Anmeldung", { status: 400 });
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: env.GARMIN_CLIENT_ID,
    client_secret: env.GARMIN_CLIENT_SECRET,
    code,
    code_verifier: verifier,
    redirect_uri: `${env.PUBLIC_URL}/garmin/callback`,
  });
  const res = await fetch(env.GARMIN_TOKEN_URL, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } });
  if (!res.ok) return new Response(`Token-Fehler ${res.status}`, { status: 502 });
  const tokens = await res.json();
  tokens.obtained_at = Date.now();
  await env.KEEPER_KV.put("garmin:tokens", JSON.stringify(tokens));
  await env.KEEPER_KV.delete(`pkce:${state}`);
  const appToken = randomString(32);
  await env.KEEPER_KV.put("app:token", await sha256base64url(appToken));
  return Response.redirect(`keeperperformance://garmin?token=${encodeURIComponent(appToken)}`, 302);
}

async function accessToken(env) {
  const raw = await env.KEEPER_KV.get("garmin:tokens");
  if (!raw) throw new Error("Nicht mit Garmin verbunden");
  let t = JSON.parse(raw);
  const expiresAt = t.obtained_at + (t.expires_in || 0) * 1000 - 60000;
  if (Date.now() > expiresAt && t.refresh_token) {
    const body = new URLSearchParams({ grant_type: "refresh_token", client_id: env.GARMIN_CLIENT_ID,
      client_secret: env.GARMIN_CLIENT_SECRET, refresh_token: t.refresh_token });
    const res = await fetch(env.GARMIN_TOKEN_URL, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } });
    if (!res.ok) throw new Error(`Token-Erneuerung fehlgeschlagen (${res.status})`);
    t = { ...(await res.json()), obtained_at: Date.now() };
    await env.KEEPER_KV.put("garmin:tokens", JSON.stringify(t));
  }
  return t.access_token;
}

async function authorizeApp(request, env) {
  const header = request.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "");
  const stored = await env.KEEPER_KV.get("app:token");
  return token && stored && (await sha256base64url(token)) === stored;
}

// 3. Push-Endpunkt (im Garmin-Developer-Portal je Datentyp eintragen, z. B. .../garmin/push/dailies?key=PUSH_SECRET)
async function push(url, request, env) {
  if (url.searchParams.get("key") !== env.PUSH_SECRET) return new Response("Forbidden", { status: 403 });
  const type = url.pathname.split("/").pop();
  if (!SUMMARY_TYPES.includes(type)) return new Response("Unbekannter Typ", { status: 400 });
  const payload = await request.json();
  // Garmin sendet { "<typ>": [ ... ] }. Bei "Ping" stattdessen callbackURL abrufen.
  let items = payload[type] || [];
  if (!items.length && Array.isArray(payload[type + "Pings"] || payload.pings)) {
    items = [];
    for (const ping of payload[type + "Pings"] || payload.pings) {
      if (!ping.callbackURL) continue;
      const r = await fetch(ping.callbackURL, { headers: { authorization: `Bearer ${await accessToken(env)}` } });
      if (r.ok) items.push(...((await r.json()) || []));
    }
  }
  for (const item of items) {
    const id = item.summaryId || `${type}-${item.startTimeInSeconds || item.measurementTimeInSeconds || Date.now()}`;
    const ts = item.startTimeInSeconds || item.measurementTimeInSeconds || Math.floor(Date.now() / 1000);
    await env.KEEPER_KV.put(`sum:${type}:${ts}:${id}`, JSON.stringify(item), { expirationTtl: 60 * 60 * 24 * 400 });
  }
  return new Response(null, { status: 200 });
}

// App: Zusammenfassungen seit Zeitpunkt abrufen
async function summaries(url, request, env) {
  if (!(await authorizeApp(request, env))) return new Response("Unauthorized", { status: 401 });
  const since = Number(url.searchParams.get("since") || 0);
  const out = {};
  for (const type of SUMMARY_TYPES) {
    out[type] = [];
    let cursor;
    do {
      const list = await env.KEEPER_KV.list({ prefix: `sum:${type}:`, cursor });
      for (const key of list.keys) {
        const ts = Number(key.name.split(":")[2]);
        if (ts >= since) {
          const v = await env.KEEPER_KV.get(key.name);
          if (v) out[type].push(JSON.parse(v));
        }
      }
      cursor = list.list_complete ? undefined : list.cursor;
    } while (cursor);
  }
  return json(out);
}

// 4. Training an Garmin Training API weiterreichen.
// Das App-Format (GarminWorkoutExport) wird hier in das Workout-Format der Training API übersetzt.
// Die genaue Struktur (Steps, Ziele, Übungskategorien) bitte nach Freischaltung mit der
// Training-API-Dokumentation abgleichen – unten ist eine vereinfachte Zuordnung.
async function workouts(request, env) {
  if (!(await authorizeApp(request, env))) return new Response("Unauthorized", { status: 401 });
  const w = await request.json();
  const steps = [];
  let order = 1;
  for (const s of w.steps || []) {
    for (let i = 0; i < (s.sets || 1); i++) {
      steps.push({
        type: "WorkoutStep", stepOrder: order++, intensity: "ACTIVE", description: s.exerciseName,
        durationType: s.durationSeconds ? "TIME" : (s.reps ? "REPS" : "OPEN"),
        durationValue: s.durationSeconds || s.reps || null,
      });
      if (s.restSeconds) steps.push({ type: "WorkoutStep", stepOrder: order++, intensity: "REST", durationType: "TIME", durationValue: s.restSeconds });
    }
  }
  const garminWorkout = { workoutName: w.name, description: w.description, sport: w.sport, steps };
  const res = await fetch(env.GARMIN_WORKOUT_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken(env)}`, "content-type": "application/json" },
    body: JSON.stringify(garminWorkout),
  });
  if (!res.ok) return json({ error: `Garmin Training API: ${res.status}`, detail: await res.text() }, 502);
  const created = await res.json().catch(() => ({}));
  if (w.scheduledDate && env.GARMIN_SCHEDULE_URL && created.workoutId) {
    await fetch(env.GARMIN_SCHEDULE_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${await accessToken(env)}`, "content-type": "application/json" },
      body: JSON.stringify({ workoutId: created.workoutId, date: w.scheduledDate }),
    });
  }
  return json({ ok: true, created });
}
