// HTTP-API (Hono). Plattformunabhängig: läuft in Cloudflare Workers (D1) und unter Node (node:sqlite).
//
// Rollen:
//   coach  – Trainer/Betreuer, angemeldet über HttpOnly-Sitzungscookie (Lese- und Schreibrechte)
//   admin  – Trainer mit zusätzlichen Verwaltungsrechten (Benutzer, Wiederherstellung)
//   viewer – Spieler über Freigabelink (Header X-Share-Token), NUR Lesezugriff auf freigegebene Spiele
// Alle Rechte werden hier serverseitig geprüft.

import { Hono, type Context, type Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Db } from './db.ts';
import { hashPassword, randomToken, sha256, verifyPassword } from './crypto.ts';
import { ENTITY_DEFS, validateRow } from './entities.ts';
import { ENTITY_NAMES, type EntityName, type SyncOp, type SyncResult } from '../shared/types.ts';
import { ACTIONS } from '../shared/actions.ts';

export interface Env {
  DB: Db;
  SETUP_CODE?: string;
  PBKDF2_ITERATIONS?: string;
  COOKIE_INSECURE?: string;
}

interface CoachRow {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'coach';
  password_hash: string;
  created_at: string;
  last_login_at: string | null;
}

type Auth = { kind: 'coach'; coach: CoachRow } | { kind: 'viewer'; shareId: string };
type Vars = { auth: Auth | null };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const SESSION_COOKIE = 'hb_session';
const SESSION_DAYS = 180;
const MAX_OPS = 25;
const nowIso = () => new Date().toISOString();

export const app = new Hono<{ Bindings: Env; Variables: Vars }>();

// ---------------------------------------------------------------------------
// Grundlegende Sicherheits-Header & Fehlerbehandlung
// ---------------------------------------------------------------------------

app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
});

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Interner Serverfehler' }, 500);
});

// CSRF-Schutz: Schreibende Anfragen müssen den Header X-HB tragen. Fremde Websites können diesen
// Header nicht ohne CORS-Freigabe setzen (die API erlaubt kein CORS); zusätzlich SameSite=Strict-Cookie.
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.header('X-HB') !== '1') return c.json({ error: 'Ungültige Anfrage' }, 403);
  await next();
});

// Authentifizierung auflösen
app.use('/api/*', async (c, next) => {
  c.set('auth', await resolveAuth(c));
  await next();
});

async function resolveAuth(c: C): Promise<Auth | null> {
  const db = c.env.DB;
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const sid = await sha256(token);
    const row = await db
      .prepare('SELECT s.expires_at, c.* FROM session s JOIN coach c ON c.id = s.coach_id WHERE s.id = ?')
      .bind(sid)
      .first<CoachRow & { expires_at: string }>();
    if (row && row.expires_at > nowIso()) {
      // Gleitende Verlängerung, wenn weniger als die Hälfte der Laufzeit übrig ist
      const half = new Date(Date.now() + (SESSION_DAYS / 2) * 86400_000).toISOString();
      if (row.expires_at < half) {
        const exp = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
        await db.prepare('UPDATE session SET expires_at = ? WHERE id = ?').bind(exp, sid).run();
        setSessionCookie(c, token);
      }
      return { kind: 'coach', coach: row };
    }
  }
  const share = c.req.header('X-Share-Token');
  if (share && share.length >= 20 && share.length <= 100) {
    const row = await db.prepare('SELECT id, expires_at, revoked_at, last_used_at FROM share_link WHERE token = ?').bind(share).first<{
      id: string;
      expires_at: string | null;
      revoked_at: string | null;
      last_used_at: string | null;
    }>();
    if (row && !row.revoked_at && (!row.expires_at || row.expires_at > nowIso())) {
      // Nutzung höchstens stündlich protokollieren (spart Schreibvorgänge)
      if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 3600_000)
        await db.prepare('UPDATE share_link SET last_used_at = ? WHERE id = ?').bind(nowIso(), row.id).run();
      return { kind: 'viewer', shareId: row.id };
    }
  }
  return null;
}

function setSessionCookie(c: C, token: string) {
  const url = new URL(c.req.url);
  const insecure = c.env.COOKIE_INSECURE === '1' || url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: !insecure,
    sameSite: 'Strict',
    path: '/api',
    maxAge: SESSION_DAYS * 86400,
  });
}

const requireCoach = async (c: C, next: Next) => {
  const a = c.get('auth');
  if (!a || a.kind !== 'coach') return c.json({ error: 'Anmeldung als Trainer erforderlich' }, a ? 403 : 401);
  await next();
};
const requireAdmin = async (c: C, next: Next) => {
  const a = c.get('auth');
  if (!a || a.kind !== 'coach') return c.json({ error: 'Anmeldung als Trainer erforderlich' }, a ? 403 : 401);
  if (a.coach.role !== 'admin') return c.json({ error: 'Nur für Administratoren' }, 403);
  await next();
};
const requireAny = async (c: C, next: Next) => {
  if (!c.get('auth')) return c.json({ error: 'Kein Zugriff. Bitte Mannschaftslink verwenden oder anmelden.' }, 401);
  await next();
};

const coachOf = (c: C) => (c.get('auth') as { kind: 'coach'; coach: CoachRow }).coach;
const publicCoach = (r: CoachRow) => ({ id: r.id, email: r.email, display_name: r.display_name, role: r.role, created_at: r.created_at, last_login_at: r.last_login_at });

async function readJson<T>(c: C): Promise<T | null> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Status, Ersteinrichtung, Anmeldung
// ---------------------------------------------------------------------------

app.get('/api/health', (c) => c.json({ ok: true, time: nowIso() }));

app.get('/api/auth/status', async (c) => {
  const cnt = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM coach').first<{ n: number }>();
  const a = c.get('auth');
  return c.json({
    needsSetup: (cnt?.n ?? 0) === 0,
    setupEnabled: !!c.env.SETUP_CODE,
    role: a ? (a.kind === 'coach' ? a.coach.role : 'viewer') : null,
    user: a?.kind === 'coach' ? publicCoach(a.coach) : null,
  });
});

function validPassword(p: unknown): p is string {
  return typeof p === 'string' && p.length >= 10 && p.length <= 200;
}
function validEmail(e: unknown): e is string {
  return typeof e === 'string' && e.length <= 120 && /^[^\s@]+@[^\s@]+$/.test(e);
}

app.post('/api/auth/setup', async (c) => {
  const db = c.env.DB;
  const body = await readJson<{ code: string; email: string; name: string; password: string; teamName?: string }>(c);
  if (!body) return c.json({ error: 'Ungültige Anfrage' }, 400);
  const cnt = await db.prepare('SELECT COUNT(*) AS n FROM coach').first<{ n: number }>();
  if ((cnt?.n ?? 0) > 0) return c.json({ error: 'Die Ersteinrichtung ist bereits abgeschlossen.' }, 403);
  if (!c.env.SETUP_CODE) return c.json({ error: 'Auf dem Server ist kein SETUP_CODE konfiguriert.' }, 403);
  if (typeof body.code !== 'string' || body.code !== c.env.SETUP_CODE) return c.json({ error: 'Einrichtungscode ist falsch.' }, 403);
  if (!validEmail(body.email)) return c.json({ error: 'Bitte gültige E-Mail-Adresse angeben.' }, 400);
  if (!validPassword(body.password)) return c.json({ error: 'Das Passwort muss mindestens 10 Zeichen lang sein.' }, 400);
  const name = (body.name || '').trim().slice(0, 60) || 'Trainer';
  const id = crypto.randomUUID();
  const hash = await hashPassword(body.password, iterations(c));
  await db.prepare('INSERT INTO coach (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, body.email.trim(), name, hash, 'admin', nowIso()).run();
  await seedDefaults(db, (body.teamName || '').trim().slice(0, 80) || 'Meine Mannschaft');
  await createSession(c, id);
  return c.json({ ok: true });
});

const iterations = (c: C) => Math.min(100000, Math.max(10000, Number(c.env.PBKDF2_ITERATIONS) || 60000));

/** Legt Mannschaft, Aktionstypen und Grundeinstellungen an (idempotent). */
export async function seedDefaults(db: Db, teamName = 'Meine Mannschaft') {
  const ts = nowIso();
  const stmts = [
    db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'rev'"),
    db
      .prepare("INSERT OR IGNORE INTO team (id, name, short_name, primary_color, secondary_color, logo, rev, updated_at) VALUES ('team', ?, '', '#0f766e', '#f59e0b', NULL, (SELECT value FROM counters WHERE name='rev'), ?)")
      .bind(teamName, ts),
    ...ACTIONS.map((a, i) =>
      db
        .prepare("INSERT OR IGNORE INTO action_type (id, label, enabled, sort, rev, updated_at) VALUES (?, ?, ?, ?, (SELECT value FROM counters WHERE name='rev'), ?)")
        .bind(a.key, a.label, a.defaultEnabled ? 1 : 0, i * 10, ts),
    ),
  ];
  await db.batch(stmts);
}

async function createSession(c: C, coachId: string) {
  const token = randomToken(32);
  const exp = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await c.env.DB.prepare('INSERT INTO session (id, coach_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), coachId, nowIso(), exp, (c.req.header('User-Agent') || '').slice(0, 200))
    .run();
  await c.env.DB.prepare('UPDATE coach SET last_login_at = ? WHERE id = ?').bind(nowIso(), coachId).run();
  setSessionCookie(c, token);
}

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_FAILS = 8;

app.post('/api/auth/login', async (c) => {
  const db = c.env.DB;
  const body = await readJson<{ email: string; password: string }>(c);
  if (!body || typeof body.email !== 'string' || typeof body.password !== 'string') return c.json({ error: 'Ungültige Anfrage' }, 400);
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For')?.split(',')[0].trim() || 'local';
  const keys = [`e:${body.email.toLowerCase().trim()}`, `i:${ip}`];
  // Brute-Force-Schutz: max. 8 Fehlversuche je E-Mail bzw. IP in 15 Minuten
  for (const k of keys) {
    const r = await db.prepare('SELECT count, first_at FROM login_attempt WHERE key = ?').bind(k).first<{ count: number; first_at: number }>();
    if (r && Date.now() - r.first_at < LOGIN_WINDOW_MS && r.count >= LOGIN_MAX_FAILS)
      return c.json({ error: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' }, 429);
  }
  const coach = await db.prepare('SELECT * FROM coach WHERE email = ?').bind(body.email.trim()).first<CoachRow>();
  const ok = coach ? await verifyPassword(body.password, coach.password_hash) : (await hashPassword('dummy-timing', 10000), false);
  if (!coach || !ok) {
    const t = Date.now();
    await db.batch(
      keys.map((k) =>
        db
          .prepare(
            'INSERT INTO login_attempt (key, count, first_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN ? - first_at > ? THEN 1 ELSE count + 1 END, first_at = CASE WHEN ? - first_at > ? THEN ? ELSE first_at END',
          )
          .bind(k, t, t, LOGIN_WINDOW_MS, t, LOGIN_WINDOW_MS, t),
      ),
    );
    return c.json({ error: 'E-Mail oder Passwort ist falsch.' }, 401);
  }
  await db.batch(keys.map((k) => db.prepare('DELETE FROM login_attempt WHERE key = ?').bind(k)));
  await createSession(c, coach.id);
  return c.json({ ok: true, user: publicCoach(coach) });
});

app.post('/api/auth/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await c.env.DB.prepare('DELETE FROM session WHERE id = ?').bind(await sha256(token)).run();
  deleteCookie(c, SESSION_COOKIE, { path: '/api' });
  return c.json({ ok: true });
});

app.post('/api/auth/password', requireCoach, async (c) => {
  const body = await readJson<{ current: string; next: string }>(c);
  const me = coachOf(c);
  if (!body || !(await verifyPassword(String(body.current ?? ''), me.password_hash))) return c.json({ error: 'Aktuelles Passwort ist falsch.' }, 403);
  if (!validPassword(body.next)) return c.json({ error: 'Das neue Passwort muss mindestens 10 Zeichen lang sein.' }, 400);
  const hash = await hashPassword(body.next, iterations(c));
  const token = getCookie(c, SESSION_COOKIE)!;
  // Alle anderen Sitzungen beenden
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE coach SET password_hash = ? WHERE id = ?').bind(hash, me.id),
    c.env.DB.prepare('DELETE FROM session WHERE coach_id = ? AND id <> ?').bind(me.id, await sha256(token)),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Trainer-/Betreuerverwaltung (nur Admin)
// ---------------------------------------------------------------------------

app.get('/api/coaches', requireCoach, async (c) => {
  const rows = await c.env.DB.prepare('SELECT * FROM coach ORDER BY created_at').all<CoachRow>();
  return c.json(rows.results.map(publicCoach));
});

app.post('/api/coaches', requireAdmin, async (c) => {
  const body = await readJson<{ email: string; name: string; password: string; role?: string }>(c);
  if (!body || !validEmail(body.email)) return c.json({ error: 'Bitte gültige E-Mail-Adresse angeben.' }, 400);
  if (!validPassword(body.password)) return c.json({ error: 'Das Passwort muss mindestens 10 Zeichen lang sein.' }, 400);
  const exists = await c.env.DB.prepare('SELECT id FROM coach WHERE email = ?').bind(body.email.trim()).first();
  if (exists) return c.json({ error: 'Diese E-Mail-Adresse ist bereits vergeben.' }, 409);
  const id = crypto.randomUUID();
  await c.env.DB.prepare('INSERT INTO coach (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, body.email.trim(), (body.name || 'Betreuer').slice(0, 60), await hashPassword(body.password, iterations(c)), body.role === 'admin' ? 'admin' : 'coach', nowIso())
    .run();
  return c.json({ ok: true, id });
});

app.delete('/api/coaches/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  if (id === coachOf(c).id) return c.json({ error: 'Das eigene Konto kann nicht gelöscht werden.' }, 400);
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM session WHERE coach_id = ?').bind(id), c.env.DB.prepare('DELETE FROM coach WHERE id = ?').bind(id)]);
  return c.json({ ok: true });
});

app.post('/api/coaches/:id/password', requireAdmin, async (c) => {
  const body = await readJson<{ password: string }>(c);
  if (!body || !validPassword(body.password)) return c.json({ error: 'Das Passwort muss mindestens 10 Zeichen lang sein.' }, 400);
  const id = c.req.param('id');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE coach SET password_hash = ? WHERE id = ?').bind(await hashPassword(body.password, iterations(c)), id),
    c.env.DB.prepare('DELETE FROM session WHERE coach_id = ?').bind(id),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Freigabelinks (Spielerzugang ohne Anmeldung)
// ---------------------------------------------------------------------------

app.get('/api/shares', requireCoach, async (c) => {
  const rows = await c.env.DB.prepare('SELECT id, token, label, created_at, expires_at, revoked_at, last_used_at FROM share_link ORDER BY created_at DESC').all();
  return c.json(rows.results);
});

app.post('/api/shares', requireCoach, async (c) => {
  const body = await readJson<{ label?: string; expires_at?: string | null }>(c);
  const id = crypto.randomUUID();
  const token = randomToken(24); // 192 Bit – nicht erratbar
  const exp = body?.expires_at && /^\d{4}-\d{2}-\d{2}/.test(body.expires_at) ? new Date(body.expires_at).toISOString() : null;
  await c.env.DB.prepare('INSERT INTO share_link (id, token, label, created_at, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, token, (body?.label || 'Mannschaftslink').slice(0, 60), nowIso(), coachOf(c).id, exp)
    .run();
  return c.json({ id, token });
});

app.post('/api/shares/:id/revoke', requireCoach, async (c) => {
  await c.env.DB.prepare('UPDATE share_link SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').bind(nowIso(), c.req.param('id')).run();
  return c.json({ ok: true });
});

app.delete('/api/shares/:id', requireCoach, async (c) => {
  await c.env.DB.prepare('DELETE FROM share_link WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Daten lesen (Delta für Trainer, gefilterter Komplettstand für Spieler)
// ---------------------------------------------------------------------------

async function counters(db: Db) {
  const rows = await db.prepare('SELECT name, value FROM counters').all<{ name: string; value: number }>();
  const m = Object.fromEntries(rows.results.map((r) => [r.name, r.value]));
  return { rev: m.rev ?? 0, epoch: m.epoch ?? 1 };
}

const PUBLIC_SETTING_KEYS = ['ui', 'leaderboard', 'league'];

app.get('/api/data', requireAny, async (c) => {
  const db = c.env.DB;
  const auth = c.get('auth')!;
  const since = Math.max(0, Number(c.req.query('since')) || 0);
  const epochClient = Number(c.req.query('epoch')) || 0;
  const { rev, epoch } = await counters(db);
  const full = since === 0 || epochClient !== epoch;

  if (auth.kind === 'coach') {
    // Nichts geändert: keine Tabellen lesen (schont das D1-Kontingent beim häufigen Abgleich)
    if (!full && since >= rev) return c.json({ rev, epoch, full: false, unchanged: true });
    const data: Record<string, unknown[]> = {};
    for (const t of ENTITY_NAMES) {
      const r = await db.prepare(`SELECT * FROM ${t} WHERE rev > ?`).bind(full ? 0 : since).all();
      data[t] = r.results.map(stripInternal);
    }
    return c.json({ rev, epoch, full, data });
  }

  // Spieleransicht: nur abgeschlossene UND freigegebene Spiele, keine internen Notizen
  if (!full && since >= rev) return c.json({ rev, epoch, full: false, unchanged: true });
  const games = (await db.prepare("SELECT * FROM game WHERE deleted = 0 AND status = 'finished' AND released = 1").all<Record<string, unknown>>()).results.map((g) => {
    const out = stripInternal(g);
    if (!g.notes_public) out.notes = null;
    out.clock = null;
    return out;
  });
  const gameIds = games.map((g) => g.id as string);
  const inList = async (table: string) => {
    if (gameIds.length === 0) return [];
    const out: Record<string, unknown>[] = [];
    for (let i = 0; i < gameIds.length; i += 90) {
      const chunk = gameIds.slice(i, i + 90);
      const r = await db.prepare(`SELECT * FROM ${table} WHERE deleted = 0 AND game_id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<Record<string, unknown>>();
      out.push(...r.results.map(stripInternal));
    }
    return out;
  };
  const all = async (table: string) => (await db.prepare(`SELECT * FROM ${table} WHERE deleted = 0`).all<Record<string, unknown>>()).results.map(stripInternal);
  const events = (await inList('event')).map((e) => ({ ...e, created_by: null, device_id: null }));
  const settings = (await all('setting')).filter((s) => PUBLIC_SETTING_KEYS.includes(s.id as string));
  return c.json({
    rev,
    epoch,
    full: true,
    data: {
      team: await all('team'),
      season: await all('season'),
      player: await all('player'),
      season_player: await all('season_player'),
      opponent: await all('opponent'),
      game: games,
      roster: await inList('roster'),
      event: events,
      action_type: await all('action_type'),
      setting: settings,
    },
  });
});

function stripInternal(r: Record<string, unknown>): Record<string, unknown> {
  const { last_device: _ld, synced_at: _sa, ...rest } = r;
  return rest;
}

// ---------------------------------------------------------------------------
// Synchronisierung: Änderungen aus der Offline-Warteschlange anwenden
// ---------------------------------------------------------------------------

app.post('/api/sync', requireCoach, async (c) => {
  const body = await readJson<{ ops: SyncOp[] }>(c);
  if (!body || !Array.isArray(body.ops)) return c.json({ error: 'Ungültige Anfrage' }, 400);
  if (body.ops.length > MAX_OPS) return c.json({ error: `Maximal ${MAX_OPS} Änderungen pro Anfrage` }, 400);
  const results = await applyOps(c.env.DB, body.ops, coachOf(c).id);
  const { rev, epoch } = await counters(c.env.DB);
  return c.json({ results, rev, epoch });
});

export async function applyOps(db: Db, ops: SyncOp[], coachId: string): Promise<SyncResult[]> {
  const results: SyncResult[] = [];
  if (ops.length === 0) return results;

  // 1) Bereits verarbeitete Operationen erkennen (Wiederholung nach Verbindungsabbruch)
  const opIds = ops.map((o) => String(o.op_id ?? ''));
  const seen = new Map<string, SyncResult>();
  const prev = await db.prepare(`SELECT op_id, result FROM sync_op WHERE op_id IN (${opIds.map(() => '?').join(',')})`).bind(...opIds).all<{ op_id: string; result: string }>();
  for (const r of prev.results) seen.set(r.op_id, { ...(JSON.parse(r.result) as SyncResult), status: 'duplicate' });

  // 2) Vorhandene Zeilen je Entität laden
  const existing = new Map<string, Record<string, unknown>>();
  const byEntity = new Map<EntityName, string[]>();
  for (const o of ops) {
    if (!ENTITY_NAMES.includes(o.entity) || !o.data || typeof o.data.id !== 'string') continue;
    const arr = byEntity.get(o.entity) ?? [];
    arr.push(o.data.id);
    byEntity.set(o.entity, arr);
  }
  for (const [entity, ids] of byEntity) {
    const uniq = [...new Set(ids)];
    const r = await db.prepare(`SELECT * FROM ${entity} WHERE id IN (${uniq.map(() => '?').join(',')})`).bind(...uniq).all<Record<string, unknown>>();
    for (const row of r.results) existing.set(`${entity}|${row.id}`, row);
  }

  // 3) Entscheidungen treffen und Schreibvorgänge sammeln
  const stmts = [db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'rev' RETURNING value")];
  const pending: { result: SyncResult; opId: string }[] = [];
  const ts = nowIso();
  for (const op of ops) {
    const opId = String(op.op_id ?? '');
    if (seen.has(opId)) {
      results.push(seen.get(opId)!);
      continue;
    }
    if (!opId || opId.length > 80) {
      results.push({ op_id: opId, status: 'error', message: 'op_id fehlt' });
      continue;
    }
    if (!ENTITY_NAMES.includes(op.entity)) {
      results.push({ op_id: opId, status: 'error', message: 'Unbekannte Entität' });
      continue;
    }
    const { row, error } = validateRow(op.entity, op.data ?? {});
    if (error) {
      const res: SyncResult = { op_id: opId, status: 'error', message: error };
      results.push(res);
      pending.push({ result: res, opId });
      continue;
    }
    const key = `${op.entity}|${row.id}`;
    const ex = existing.get(key);
    const clientTs = typeof op.client_ts === 'string' && op.client_ts.length <= 40 ? op.client_ts : ts;
    const device = typeof op.device_id === 'string' ? op.device_id.slice(0, 80) : null;
    let status: SyncResult['status'] = 'ok';
    let message: string | undefined;
    if (ex && op.base_rev !== null && op.base_rev !== undefined && Number(ex.rev) > Number(op.base_rev) && ex.last_device !== device) {
      // Gleichzeitige Änderung auf einem anderen Gerät → Konflikt. Regel: die zeitlich neuere Änderung gewinnt.
      if (clientTs < String(ex.updated_at)) {
        const res: SyncResult = { op_id: opId, status: 'conflict', message: 'Auf einem anderen Gerät wurde dieser Datensatz später geändert. Die Serverversion wurde übernommen.', server_row: stripInternal(ex) };
        results.push(res);
        pending.push({ result: res, opId });
        continue;
      }
      status = 'conflict';
      message = 'Gleichzeitige Änderung auf einem anderen Gerät wurde durch diese neuere Änderung überschrieben.';
    }
    if (op.entity === 'event' && !row.created_by) row.created_by = coachId;
    const cols = [...Object.keys(ENTITY_DEFS[op.entity]), 'deleted'];
    const extra = op.entity === 'event' ? ['synced_at'] : [];
    const allCols = ['id', ...cols, ...extra, 'rev', 'updated_at', 'last_device'];
    const values = [row.id, ...cols.map((k) => row[k]), ...extra.map(() => ts), clientTs, device];
    const placeholders = ['?', ...cols.map(() => '?'), ...extra.map(() => '?'), "(SELECT value FROM counters WHERE name='rev')", '?', '?'];
    const sql = `INSERT INTO ${op.entity} (${allCols.join(', ')}) VALUES (${placeholders.join(', ')}) ON CONFLICT(id) DO UPDATE SET ${allCols
      .filter((k) => k !== 'id')
      .map((k) => `${k} = excluded.${k}`)
      .join(', ')}`;
    stmts.push(db.prepare(sql).bind(...values));
    existing.set(key, { ...row, updated_at: clientTs, last_device: device, rev: Number.MAX_SAFE_INTEGER });
    const res: SyncResult = { op_id: opId, status, message };
    results.push(res);
    pending.push({ result: res, opId });
  }

  const now = Date.now();
  for (const p of pending) stmts.push(db.prepare('INSERT OR IGNORE INTO sync_op (op_id, result, created_at) VALUES (?, ?, ?)').bind(p.opId, JSON.stringify(p.result), now));
  // Alte Idempotenz-Einträge (> 60 Tage) gelegentlich aufräumen
  if (Math.random() < 0.02) stmts.push(db.prepare('DELETE FROM sync_op WHERE created_at < ?').bind(now - 60 * 86400_000));

  const out = await db.batch(stmts);
  const newRev = Number((out[0].results[0] as { value: number })?.value ?? 0);
  for (const p of pending) if (p.result.status === 'ok' || (p.result.status === 'conflict' && !p.result.server_row)) p.result.rev = newRev;
  return results;
}

// ---------------------------------------------------------------------------
// Sicherung, Wiederherstellung, Massenimport, Beispieldaten
// ---------------------------------------------------------------------------

app.get('/api/backup', requireCoach, async (c) => {
  const db = c.env.DB;
  const data: Record<string, unknown[]> = {};
  for (const t of ENTITY_NAMES) data[t] = (await db.prepare(`SELECT * FROM ${t} WHERE deleted = 0`).all<Record<string, unknown>>()).results.map(stripInternal);
  return c.json({ format: 'handball-analytics-backup', version: 1, created_at: nowIso(), data });
});

/** Löscht alle Fachdaten (Benutzer und Freigabelinks bleiben erhalten) – erster Schritt einer Wiederherstellung. */
app.post('/api/restore/begin', requireAdmin, async (c) => {
  const db = c.env.DB;
  const body = await readJson<{ confirm: string }>(c);
  if (body?.confirm !== 'WIEDERHERSTELLEN') return c.json({ error: 'Bestätigung fehlt' }, 400);
  await db.batch([...ENTITY_NAMES.map((t) => db.prepare(`DELETE FROM ${t}`)), db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'epoch'")]);
  return c.json({ ok: true, ...(await counters(db)) });
});

/** Massenimport (Upsert) einer Entität – genutzt für Wiederherstellung und Beispieldaten. */
app.post('/api/bulk', requireAdmin, async (c) => {
  const db = c.env.DB;
  const body = await readJson<{ entity: EntityName; rows: Record<string, unknown>[] }>(c);
  if (!body || !ENTITY_NAMES.includes(body.entity) || !Array.isArray(body.rows)) return c.json({ error: 'Ungültige Anfrage' }, 400);
  if (body.rows.length > 500) return c.json({ error: 'Maximal 500 Zeilen pro Anfrage' }, 400);
  const errors: string[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const r of body.rows) {
    const v = validateRow(body.entity, r);
    if (v.error) errors.push(`${String(r.id)}: ${v.error}`);
    else rows.push({ ...v.row, updated_at: typeof r.updated_at === 'string' ? r.updated_at : nowIso() });
  }
  if (errors.length) return c.json({ error: 'Ungültige Daten', details: errors.slice(0, 20) }, 400);
  await bulkUpsert(db, body.entity, rows);
  return c.json({ ok: true, count: rows.length });
});

export async function bulkUpsert(db: Db, entity: EntityName, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const cols = ['id', ...Object.keys(ENTITY_DEFS[entity]), 'deleted', 'updated_at'];
  const stmts = [db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'rev'")];
  // Mehrere Zeilen pro Anweisung über json_each (eine Bindung je Paket, schont D1-Limits)
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100).map((r) => Object.fromEntries(cols.map((k) => [k, r[k] ?? null])));
    const select = cols.map((k) => `json_extract(value, '$.${k}')`).join(', ');
    stmts.push(
      db
        .prepare(
          `INSERT INTO ${entity} (${cols.join(', ')}, rev) SELECT ${select}, (SELECT value FROM counters WHERE name='rev') FROM json_each(?) WHERE true ON CONFLICT(id) DO UPDATE SET ${[...cols.slice(1), 'rev']
            .map((k) => `${k} = excluded.${k}`)
            .join(', ')}`,
        )
        .bind(JSON.stringify(chunk)),
    );
  }
  await db.batch(stmts);
}

/** Entfernt sämtliche Beispieldaten (IDs mit Präfix "demo-"). */
app.post('/api/demo/remove', requireAdmin, async (c) => {
  const db = c.env.DB;
  await db.batch([
    // Auch nachträglich in Demo-Spielen erfasste Aktionen / Zuordnungen zu Demo-Spielern entfernen
    db.prepare("DELETE FROM event WHERE id LIKE 'demo-%' OR game_id LIKE 'demo-%' OR player_id LIKE 'demo-%'"),
    db.prepare("DELETE FROM roster WHERE id LIKE 'demo-%' OR game_id LIKE 'demo-%' OR player_id LIKE 'demo-%'"),
    db.prepare("DELETE FROM season_player WHERE id LIKE 'demo-%' OR season_id LIKE 'demo-%' OR player_id LIKE 'demo-%'"),
    ...['game', 'player', 'opponent', 'season'].map((t) => db.prepare(`DELETE FROM ${t} WHERE id LIKE 'demo-%'`)),
    db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'epoch'"),
  ]);
  return c.json({ ok: true });
});

/** DSGVO: Personenbezogene Daten eines Spielers endgültig löschen. Aktionen bleiben anonym für Mannschaftswerte erhalten. */
app.post('/api/players/:id/purge', requireCoach, async (c) => {
  const db = c.env.DB;
  const id = c.req.param('id');
  const ts = nowIso();
  await db.batch([
    db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'rev'"),
    // Aktionen bleiben anonym erhalten (Gegentore werden zu Gegentoren ohne Torhüter, Spielstand unverändert)
    db.prepare("UPDATE event SET player_id = NULL, rev = (SELECT value FROM counters WHERE name='rev'), updated_at = ? WHERE player_id = ?").bind(ts, id),
    db.prepare("UPDATE roster SET deleted = 1, rev = (SELECT value FROM counters WHERE name='rev'), updated_at = ? WHERE player_id = ?").bind(ts, id),
    db.prepare("UPDATE season_player SET deleted = 1, rev = (SELECT value FROM counters WHERE name='rev'), updated_at = ? WHERE player_id = ?").bind(ts, id),
    db
      .prepare("UPDATE player SET first_name = 'Gelöschter', last_name = 'Spieler', nickname = NULL, photo = NULL, jersey_number = NULL, active = 0, deleted = 1, rev = (SELECT value FROM counters WHERE name='rev'), updated_at = ? WHERE id = ?")
      .bind(ts, id),
  ]);
  return c.json({ ok: true });
});

app.all('/api/*', (c) => c.json({ error: 'Nicht gefunden' }, 404));
