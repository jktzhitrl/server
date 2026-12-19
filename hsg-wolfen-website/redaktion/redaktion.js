// Redaktionsseite: Instagram-Beiträge von Hand eintragen.
// Speichert direkt im GitHub-Repository (instagram-daten/manuell.json + instagram-daten/bilder-manuell/),
// der GitHub-Ablauf lädt die Änderungen danach automatisch zu IONOS hoch.

import { TEAMS, teamsErkennen } from '../instagram/src/zuordnung.js';
import { kuerzelAus, titelUndText } from '../instagram/src/beitrag.js';

const REPO = 'jktzhitrl/server';
const ORDNER = 'hsg-wolfen-website/instagram-daten';
const DATEI = `${ORDNER}/manuell.json`;
const BILDORDNER = 'bilder-manuell';
const MAX_BREITE = 1080;
const API = 'https://api.github.com';

const $ = (id) => document.getElementById(id);
const speicher = {
  get token() { return localStorage.getItem('hsg-redaktion-token') || ''; },
  set token(v) { v ? localStorage.setItem('hsg-redaktion-token', v) : localStorage.removeItem('hsg-redaktion-token'); },
  get branch() { return localStorage.getItem('hsg-redaktion-branch') || ''; },
  set branch(v) { v ? localStorage.setItem('hsg-redaktion-branch', v) : localStorage.removeItem('hsg-redaktion-branch'); },
};

let branch = '';            // tatsächlich benutzter Branch
let beitraege = [];         // Inhalt von manuell.json
let automatischKuerzel = new Set(); // Kürzel, die Instagram schon automatisch liefert
let bearbeitet = null;      // id des Beitrags, der gerade bearbeitet wird
let bilder = [];            // [{ pfad?: 'bilder-manuell/…jpg', blob?: Blob, url }]
let teamsAngefasst = false; // hat jemand die Haken selbst gesetzt?
const bildCache = new Map();

// ------------------------------------------------------------------ GitHub

async function gh(pfad, { methode = 'GET', daten, roh = false } = {}) {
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

const pfadKodiert = (p) => p.split('/').map(encodeURIComponent).join('/');

async function dateiLesen(pfad) {
  try {
    const blob = await gh(`/repos/${REPO}/contents/${pfadKodiert(pfad)}?ref=${encodeURIComponent(branch)}`, { roh: true });
    return await blob.text();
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
 * Ein Commit mit allen Änderungen: manuell.json neu schreiben, neue Bilder hinzufügen, alte löschen.
 * neu: [{ pfad, blob }], weg: [pfad]
 */
async function committen(nachricht, liste, neu = [], weg = []) {
  const blobs = [];
  for (const n of neu) {
    const b = await gh(`/repos/${REPO}/git/blobs`, { methode: 'POST', daten: { content: await blobZuBase64(n.blob), encoding: 'base64' } });
    blobs.push({ path: `${ORDNER}/${n.pfad}`, mode: '100644', type: 'blob', sha: b.sha });
  }
  const json = JSON.stringify({
    hinweis: 'Von Hand eingetragene Instagram-Beiträge – bitte über die Redaktionsseite (redaktion/) bearbeiten.',
    beitraege: liste,
  }, null, 1) + '\n';
  for (let versuch = 1; ; versuch++) {
    const ref = await gh(`/repos/${REPO}/git/ref/heads/${pfadKodiert(branch)}`);
    const basis = await gh(`/repos/${REPO}/git/commits/${ref.object.sha}`);
    const tree = await gh(`/repos/${REPO}/git/trees`, {
      methode: 'POST',
      daten: {
        base_tree: basis.tree.sha,
        tree: [
          { path: DATEI, mode: '100644', type: 'blob', content: json },
          ...blobs,
          ...weg.map((p) => ({ path: `${ORDNER}/${p}`, mode: '100644', type: 'blob', sha: null })),
        ],
      },
    });
    const commit = await gh(`/repos/${REPO}/git/commits`, {
      methode: 'POST', daten: { message: nachricht, tree: tree.sha, parents: [ref.object.sha] },
    });
    try {
      await gh(`/repos/${REPO}/git/refs/heads/${pfadKodiert(branch)}`, { methode: 'PATCH', daten: { sha: commit.sha } });
      return;
    } catch (e) {
      // Inzwischen hat jemand anderes (z. B. der automatische Abruf) etwas gespeichert → neu aufsetzen
      if (e.status === 422 && versuch < 3) continue;
      throw e;
    }
  }
}

// ------------------------------------------------------------------ Bilder

async function verkleinern(datei) {
  const quelle = await createImageBitmap(datei, { imageOrientation: 'from-image' }).catch(() => null);
  if (!quelle) throw new Error(`„${datei.name}“ ist kein lesbares Bild.`);
  const faktor = Math.min(1, MAX_BREITE / quelle.width);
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

async function bildUrl(pfad) {
  if (!bildCache.has(pfad)) {
    bildCache.set(pfad, gh(`/repos/${REPO}/contents/${pfadKodiert(`${ORDNER}/${pfad}`)}?ref=${encodeURIComponent(branch)}`, { roh: true })
      .then((b) => URL.createObjectURL(b))
      .catch(() => '../instagram-daten/' + pfad));
  }
  return bildCache.get(pfad);
}

function bilderZeigen() {
  const ziel = $('bilder');
  ziel.replaceChildren();
  bilder.forEach((b, i) => {
    const kachel = document.createElement('div');
    kachel.className = 'bild';
    const img = document.createElement('img');
    img.alt = `Bild ${i + 1}`;
    if (b.url) img.src = b.url; else bildUrl(b.pfad).then((u) => { img.src = u; });
    const knoepfe = document.createElement('div');
    knoepfe.className = 'knoepfe';
    const knopf = (text, titel, aktion, aus) => {
      const k = document.createElement('button');
      k.type = 'button'; k.textContent = text; k.title = titel; k.disabled = aus;
      k.addEventListener('click', aktion);
      return k;
    };
    knoepfe.append(
      knopf('←', 'nach vorne', () => { [bilder[i - 1], bilder[i]] = [bilder[i], bilder[i - 1]]; bilderZeigen(); }, i === 0),
      knopf('✕', 'entfernen', () => { bilder.splice(i, 1); bilderZeigen(); }, false),
      knopf('→', 'nach hinten', () => { [bilder[i + 1], bilder[i]] = [bilder[i], bilder[i + 1]]; bilderZeigen(); }, i === bilder.length - 1),
    );
    kachel.append(img, knoepfe);
    ziel.append(kachel);
  });
}

// ------------------------------------------------------------------ Formular

function teamsAufbauen() {
  const ziel = $('teams');
  for (const t of TEAMS) {
    const l = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = t.slug;
    cb.addEventListener('change', () => { teamsAngefasst = true; });
    l.append(cb, ' ' + t.label + (t.seite ? '' : ' (keine Teamseite)'));
    l.dataset.slug = t.slug;
    ziel.append(l);
  }
}

function teamsSetzen(slugs, vorschlag = []) {
  for (const l of $('teams').children) {
    l.querySelector('input').checked = slugs.includes(l.dataset.slug);
    l.classList.toggle('vorschlag', vorschlag.includes(l.dataset.slug));
  }
}

const gewaehlteTeams = () => [...$('teams').querySelectorAll('input:checked')].map((c) => c.value);

let titelAngefasst = false;
function beschreibungGeaendert() {
  const text = $('beschreibung').value;
  const erkannt = teamsErkennen(text);
  if (!teamsAngefasst) teamsSetzen(erkannt, erkannt);
  else teamsSetzen(gewaehlteTeams(), erkannt);
  if (!titelAngefasst) $('titel').value = titelUndText(text).titel;
}

const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

function formularLeeren() {
  bearbeitet = null;
  bilder = [];
  teamsAngefasst = false;
  titelAngefasst = false;
  $('formular').reset();
  $('datum').value = heute();
  teamsSetzen([]);
  bilderZeigen();
  $('formular-titel').textContent = 'Neuer Beitrag';
  $('abbrechen').hidden = true;
}

function formularFuellen(b) {
  formularLeeren();
  bearbeitet = b.id;
  $('link').value = b.link;
  $('datum').value = String(b.datum).slice(0, 10);
  $('video').checked = !!b.video;
  $('beschreibung').value = b.beschreibung ?? [b.titel, b.text].filter(Boolean).join('\n');
  $('titel').value = b.titel || '';
  titelAngefasst = true;
  teamsAngefasst = true;
  teamsSetzen(b.teams.map((t) => t.slug), teamsErkennen($('beschreibung').value));
  bilder = b.bilder.map((pfad) => ({ pfad }));
  bilderZeigen();
  $('formular-titel').textContent = 'Beitrag bearbeiten';
  $('abbrechen').hidden = false;
  $('formular').scrollIntoView({ behavior: 'smooth' });
}

function meldung(ziel, art, text) {
  const el = $(ziel);
  el.replaceChildren();
  if (!text) return;
  const d = document.createElement('div');
  d.className = 'meldung ' + art;
  d.textContent = text;
  el.append(d);
}

async function absenden(ev) {
  ev.preventDefault();
  const roh = $('link').value.trim();
  const kuerzel = kuerzelAus(roh);
  // ohne Tracking-Anhang (?igsh=…) speichern
  const link = kuerzel ? `https://www.instagram.com/${/\/(reels?|tv)\//.test(roh) ? 'reel' : 'p'}/${kuerzel}/` : roh;
  const datum = $('datum').value;
  const beschreibung = $('beschreibung').value.trim();
  if (!kuerzel) return meldung('formular-meldung', 'fehler', 'Bitte den Link zum Instagram-Beitrag einfügen (z. B. https://www.instagram.com/p/ABC123/).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return meldung('formular-meldung', 'fehler', 'Bitte ein Datum angeben.');
  if (!bilder.length) return meldung('formular-meldung', 'fehler', 'Bitte mindestens ein Bild auswählen.');
  const id = 'm-' + kuerzel;
  if (id !== bearbeitet && beitraege.some((b) => b.id === id)) {
    return meldung('formular-meldung', 'fehler', 'Dieser Beitrag ist schon eingetragen – in der Liste unten auf „Bearbeiten“ tippen.');
  }

  const { titel: vorschlag, text: rest } = titelUndText(beschreibung);
  const titel = $('titel').value.trim();
  // Steht die Überschrift schon als erste Zeile in der Beschreibung, nicht doppelt zeigen
  const text = titel && titel === vorschlag ? rest : beschreibung;
  const teamListe = gewaehlteTeams().map((s) => TEAMS.find((t) => t.slug === s)).map(({ slug, label, seite }) => ({ slug, label, seite }));

  const alt = beitraege.find((b) => b.id === bearbeitet);
  const stempel = Date.now().toString(36);
  const neu = [];
  const pfade = bilder.map((b, i) => {
    if (b.pfad) return b.pfad;
    const pfad = `${BILDORDNER}/${kuerzel}-${stempel}-${i + 1}.jpg`;
    neu.push({ pfad, blob: b.blob });
    return pfad;
  });
  const weg = alt ? alt.bilder.filter((p) => !pfade.includes(p)) : [];

  const eintrag = {
    id, kuerzel, link, datum: `${datum}T12:00:00Z`, video: $('video').checked,
    titel, text, beschreibung, teams: teamListe, bilder: pfade, manuell: true,
  };
  const liste = [...beitraege.filter((b) => b.id !== bearbeitet && b.id !== id), eintrag]
    .sort((a, b) => String(b.datum).localeCompare(String(a.datum)));

  $('speichern').disabled = true;
  meldung('formular-meldung', 'info', 'Wird gespeichert …');
  try {
    await committen(`Instagram-Beitrag von Hand ${alt ? 'geändert' : 'eingetragen'}: ${titel || kuerzel}`, liste, neu, weg);
    beitraege = liste;
    neu.forEach((n, i) => bildCache.set(n.pfad, Promise.resolve(URL.createObjectURL(n.blob))));
    formularLeeren();
    listeZeigen();
    const doppelt = automatischKuerzel.has(kuerzel) ? ' Hinweis: Diesen Beitrag holt Instagram schon automatisch – auf der Website wird die automatische Fassung gezeigt.' : '';
    meldung('formular-meldung', 'ok', 'Gespeichert! In ein paar Minuten ist der Beitrag auf der Website.' + doppelt);
  } catch (e) {
    meldung('formular-meldung', 'fehler', 'Nicht gespeichert: ' + e.message);
  } finally {
    $('speichern').disabled = false;
  }
}

async function loeschen(b) {
  if (!confirm(`„${b.titel || b.kuerzel}“ wirklich von der Website löschen?\n(Auf Instagram bleibt der Beitrag natürlich.)`)) return;
  const liste = beitraege.filter((x) => x.id !== b.id);
  meldung('formular-meldung', 'info', 'Wird gelöscht …');
  try {
    await committen(`Instagram-Beitrag von Hand gelöscht: ${b.titel || b.kuerzel}`, liste, [], b.bilder);
    beitraege = liste;
    if (bearbeitet === b.id) formularLeeren();
    listeZeigen();
    meldung('formular-meldung', 'ok', 'Gelöscht. In ein paar Minuten ist er auch von der Website verschwunden.');
  } catch (e) {
    meldung('formular-meldung', 'fehler', 'Nicht gelöscht: ' + e.message);
  }
}

// ------------------------------------------------------------------ Liste

function listeZeigen() {
  const ziel = $('liste');
  ziel.replaceChildren();
  $('anzahl').textContent = beitraege.length ? `(${beitraege.length})` : '';
  if (!beitraege.length) {
    const p = document.createElement('p');
    p.className = 'leer';
    p.textContent = 'Noch keine Beiträge eingetragen.';
    ziel.append(p);
    return;
  }
  for (const b of beitraege) {
    const zeile = document.createElement('div');
    zeile.className = 'eintrag';
    const img = document.createElement('img');
    img.alt = '';
    if (b.bilder[0]) bildUrl(b.bilder[0]).then((u) => { img.src = u; });
    const mitte = document.createElement('div');
    const t = document.createElement('b');
    t.textContent = b.titel || '(ohne Überschrift)';
    const info = document.createElement('div');
    info.className = 'klein';
    const d = new Date(b.datum).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    info.textContent = `${d} · ${b.teams.length ? b.teams.map((x) => x.label).join(', ') : 'nur News'} · ${b.bilder.length} Bild${b.bilder.length === 1 ? '' : 'er'}${b.video ? ' · Video' : ''}`;
    mitte.append(t, info);
    const knoepfe = document.createElement('div');
    knoepfe.className = 'reihe';
    const bearb = document.createElement('button');
    bearb.type = 'button'; bearb.className = 'klein'; bearb.textContent = 'Bearbeiten';
    bearb.addEventListener('click', () => formularFuellen(b));
    const weg = document.createElement('button');
    weg.type = 'button'; weg.className = 'klein gefahr'; weg.textContent = 'Löschen';
    weg.addEventListener('click', () => loeschen(b));
    knoepfe.append(bearb, weg);
    zeile.append(img, mitte, knoepfe);
    ziel.append(zeile);
  }
}

// ------------------------------------------------------------------ Start

async function verbinden() {
  meldung('zugang-meldung', 'info', 'Verbinde …');
  try {
    const repo = await gh(`/repos/${REPO}`);
    if (repo.permissions && !repo.permissions.push) throw new Error('Der Schlüssel hat nur Lese-Zugriff. Er braucht „Contents: Read and write“.');
    branch = speicher.branch || repo.default_branch;
    await gh(`/repos/${REPO}/branches/${pfadKodiert(branch)}`);
    const text = await dateiLesen(DATEI);
    beitraege = text ? (JSON.parse(text).beitraege || []) : [];
    const auto = await dateiLesen(`${ORDNER}/beitraege.json`).catch(() => null);
    automatischKuerzel = new Set(auto ? (JSON.parse(auto).beitraege || []).map((b) => b.kuerzel) : []);
    $('zugang').hidden = true;
    $('arbeit').hidden = false;
    $('einstellungen-knopf').hidden = false;
    meldung('zugang-meldung');
    listeZeigen();
  } catch (e) {
    $('zugang').hidden = false;
    $('arbeit').hidden = true;
    meldung('zugang-meldung', 'fehler', e.message);
  }
}

teamsAufbauen();
formularLeeren();
$('repo-name-hilfe').textContent = REPO;
$('token').value = speicher.token;
$('branch').value = speicher.branch;

$('beschreibung').addEventListener('input', beschreibungGeaendert);
$('titel').addEventListener('input', () => { titelAngefasst = $('titel').value.trim() !== ''; });
$('link').addEventListener('change', () => {
  if (/\/(reels?|tv)\//.test($('link').value)) $('video').checked = true;
});
$('dateien').addEventListener('change', async (ev) => {
  const dateien = [...ev.target.files];
  ev.target.value = '';
  meldung('formular-meldung', 'info', 'Bilder werden vorbereitet …');
  try {
    for (const datei of dateien) {
      const blob = await verkleinern(datei);
      bilder.push({ blob, url: URL.createObjectURL(blob) });
    }
    meldung('formular-meldung');
  } catch (e) {
    meldung('formular-meldung', 'fehler', e.message);
  }
  bilderZeigen();
});
$('formular').addEventListener('submit', absenden);
$('abbrechen').addEventListener('click', () => { formularLeeren(); meldung('formular-meldung'); });
$('verbinden').addEventListener('click', () => {
  speicher.token = $('token').value.trim();
  speicher.branch = $('branch').value.trim();
  if (!speicher.token) return meldung('zugang-meldung', 'fehler', 'Bitte den Zugangsschlüssel einfügen.');
  verbinden();
});
$('abmelden').addEventListener('click', () => {
  speicher.token = ''; speicher.branch = '';
  $('token').value = ''; $('branch').value = '';
  $('arbeit').hidden = true; $('einstellungen-knopf').hidden = true;
  meldung('zugang-meldung', 'ok', 'Abgemeldet – der Schlüssel ist aus diesem Browser gelöscht.');
});
$('einstellungen-knopf').addEventListener('click', () => {
  $('zugang').hidden = !$('zugang').hidden;
  if (!$('zugang').hidden) $('zugang').scrollIntoView({ behavior: 'smooth' });
});

if (speicher.token) verbinden(); else $('zugang').hidden = false;
