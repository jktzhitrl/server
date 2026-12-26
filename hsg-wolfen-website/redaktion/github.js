// Gemeinsame Hilfen der Redaktionsseite: GitHub-Zugriff, Speichern in einem Commit, Bilder verkleinern.
// Alle Pfade sind relativ zum Website-Ordner (hsg-wolfen-website/) im Repository.

export const REPO = 'jktzhitrl/server';
const BASIS = 'hsg-wolfen-website';
const API = 'https://api.github.com';

export const speicher = {
  get token() { return localStorage.getItem('hsg-redaktion-token') || ''; },
  set token(v) { v ? localStorage.setItem('hsg-redaktion-token', v) : localStorage.removeItem('hsg-redaktion-token'); },
  get branch() { return localStorage.getItem('hsg-redaktion-branch') || ''; },
  set branch(v) { v ? localStorage.setItem('hsg-redaktion-branch', v) : localStorage.removeItem('hsg-redaktion-branch'); },
};

export const zustand = { branch: '' };   // tatsächlich benutzter Branch
const bildCache = new Map();

export async function gh(pfad, { methode = 'GET', daten, roh = false } = {}) {
  const r = await fetch(API + pfad, {
    method: methode,
    headers: {
      Authorization: 'Bearer ' + speicher.token,
      Accept: roh ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(daten ? { 'Content-Type': 'application/json' } : {}),
    },
    body: daten ? JSON.stringify(daten) : undefined,
    cache: 'no-store',
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    const fehler = new Error(fehlertext(r.status, text));
    fehler.status = r.status;
    throw fehler;
  }
  if (roh) return r.blob();
  return r.status === 204 ? null : r.json();
}

function fehlertext(status, text) {
  if (status === 401) return 'Der Zugangsschlüssel ist ungültig oder abgelaufen.';
  if (status === 403) return 'Der Zugangsschlüssel darf das nicht. Er braucht „Contents: Read and write“ für ' + REPO + '.';
  if (status === 404) return 'Nicht gefunden (Repository, Branch oder Datei). Hat der Schlüssel Zugriff auf ' + REPO + '?';
  let msg = '';
  try { msg = JSON.parse(text).message; } catch { msg = text.slice(0, 200); }
  return `GitHub-Fehler ${status}: ${msg}`;
}

const kodiert = (p) => p.split('/').map(encodeURIComponent).join('/');
const inhaltPfad = (pfad) => `/repos/${REPO}/contents/${kodiert(`${BASIS}/${pfad}`)}?ref=${encodeURIComponent(zustand.branch)}`;

/** Prüft den Schlüssel und legt den Branch fest. */
export async function verbinden() {
  const repo = await gh(`/repos/${REPO}`);
  if (repo.permissions && !repo.permissions.push) throw new Error('Der Schlüssel hat nur Lese-Zugriff. Er braucht „Contents: Read and write“.');
  zustand.branch = speicher.branch || repo.default_branch;
  await gh(`/repos/${REPO}/branches/${kodiert(zustand.branch)}`);
}

/** Textdatei lesen; null, wenn es sie nicht gibt. */
export async function dateiLesen(pfad) {
  try {
    return await (await gh(inhaltPfad(pfad), { roh: true })).text();
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

function blobZuBase64(blob) {
  return new Promise((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => fehler(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Alle Änderungen in einem Commit.
 * schreiben: [{ pfad, text } | { pfad, blob }], loeschen: [pfad]
 */
export async function committen(nachricht, schreiben = [], loeschen = []) {
  const eintraege = [];
  for (const d of schreiben) {
    if (d.blob) {
      const b = await gh(`/repos/${REPO}/git/blobs`, { methode: 'POST', daten: { content: await blobZuBase64(d.blob), encoding: 'base64' } });
      eintraege.push({ path: `${BASIS}/${d.pfad}`, mode: '100644', type: 'blob', sha: b.sha });
    } else {
      eintraege.push({ path: `${BASIS}/${d.pfad}`, mode: '100644', type: 'blob', content: d.text });
    }
  }
  const weg = loeschen.filter((p) => !schreiben.some((d) => d.pfad === p))
    .map((p) => ({ path: `${BASIS}/${p}`, mode: '100644', type: 'blob', sha: null }));
  for (let versuch = 1; ; versuch++) {
    const ref = await gh(`/repos/${REPO}/git/ref/heads/${kodiert(zustand.branch)}`);
    const basis = await gh(`/repos/${REPO}/git/commits/${ref.object.sha}`);
    const tree = await gh(`/repos/${REPO}/git/trees`, { methode: 'POST', daten: { base_tree: basis.tree.sha, tree: [...eintraege, ...weg] } });
    const commit = await gh(`/repos/${REPO}/git/commits`, { methode: 'POST', daten: { message: nachricht, tree: tree.sha, parents: [ref.object.sha] } });
    try {
      await gh(`/repos/${REPO}/git/refs/heads/${kodiert(zustand.branch)}`, { methode: 'PATCH', daten: { sha: commit.sha } });
      return;
    } catch (e) {
      // Inzwischen hat jemand anderes (z. B. der automatische Abruf) etwas gespeichert → neu aufsetzen
      if (e.status === 422 && versuch < 3) continue;
      throw e;
    }
  }
}

/** Bild im Browser verkleinern (JPEG). */
export async function verkleinern(datei, maxBreite = 1080) {
  const quelle = await createImageBitmap(datei, { imageOrientation: 'from-image' }).catch(() => null);
  if (!quelle) throw new Error(`„${datei.name}“ ist kein lesbares Bild.`);
  const faktor = Math.min(1, maxBreite / quelle.width);
  const c = document.createElement('canvas');
  c.width = Math.round(quelle.width * faktor);
  c.height = Math.round(quelle.height * faktor);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(quelle, 0, 0, c.width, c.height);
  quelle.close?.();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}

/** Vorschau-Adresse für ein Bild im Repository (über GitHub, sonst vom Webspace). */
export function bildUrl(pfad) {
  if (!bildCache.has(pfad)) {
    bildCache.set(pfad, gh(inhaltPfad(pfad), { roh: true }).then((b) => URL.createObjectURL(b)).catch(() => '../' + pfad));
  }
  return bildCache.get(pfad);
}
export function bildMerken(pfad, blob) { bildCache.set(pfad, Promise.resolve(URL.createObjectURL(blob))); }

export function meldung(ziel, art, text) {
  const el = typeof ziel === 'string' ? document.getElementById(ziel) : ziel;
  el.replaceChildren();
  if (!text) return;
  const d = document.createElement('div');
  d.className = 'meldung ' + art;
  d.textContent = text;
  el.append(d);
}
