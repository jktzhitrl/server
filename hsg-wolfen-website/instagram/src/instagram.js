// HSG Wolfen 2000 – Instagram-Beiträge für die Vereinswebsite
//
// Holt ALLE Beiträge von @hsgwolfen2000e.v über die offizielle Instagram-API (auch alte),
// ordnet sie den Mannschaften zu und legt Texte + Bilder neben die Website:
//   <ziel>/beitraege.json      – alle Beiträge, neueste zuerst
//   <ziel>/bilder/<id>-<nr>.jpg – Bilder (bei Videos das Vorschaubild)
// Die Website liest nur diese Dateien – Besucher laden nichts von Instagram/Meta.
// Läuft automatisch über GitHub Actions (.github/workflows/hsg-website.yml).

import fs from 'node:fs/promises';
import path from 'node:path';
import { TEAMS, zuordnen } from './zuordnung.js';

const FELDER = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}';
const MAX_SEITEN = 60;              // 60 × 50 = bis zu 3000 Beiträge
const API = (process.env.IG_API || 'https://graph.instagram.com').replace(/\/$/, '');

// ---------------------------------------------------------------- Abruf

/** Langzeit-Schlüssel verlängern (gilt danach wieder 60 Tage). Gibt den (evtl. neuen) Schlüssel zurück. */
export async function schluesselVerlaengern(token, holen = fetch) {
  const r = await holen(`${API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error('Schlüssel nicht verlängert: ' + JSON.stringify(d.error || d).slice(0, 300));
  return { token: d.access_token, gueltigTage: Math.round((d.expires_in || 0) / 86400) };
}

export async function alleBeitraegeLaden(token, holen = fetch) {
  const liste = [];
  let url = `${API}/me/media?fields=${encodeURIComponent(FELDER)}&limit=50&access_token=${encodeURIComponent(token)}`;
  for (let seite = 0; url && seite < MAX_SEITEN; seite++) {
    const r = await holen(url);
    const d = await r.json();
    if (!r.ok || d.error) throw new Error('Instagram-API: ' + JSON.stringify(d.error || d).slice(0, 300));
    liste.push(...(d.data || []));
    url = d.paging && d.paging.next;
  }
  return liste;
}

// ---------------------------------------------------------------- Aufbereiten

export function kuerzelAus(link) {
  const m = /instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\/([^/?#]+)/.exec(link || '');
  return m ? m[1] : null;
}

/** Beschreibung in Überschrift (erste Zeile/erster Satz) und Text teilen. */
export function titelUndText(caption) {
  const text = String(caption || '').trim();
  if (!text) return { titel: '', text: '' };
  const zeilen = text.split(/\n/);
  let erste = zeilen[0].trim();
  let rest = zeilen.slice(1).join('\n').trim();
  if (/^(#\S+\s*)+$/.test(erste)) return { titel: '', text };   // nur Hashtags
  if (erste.length > 90) {
    const satz = /^(.{20,90}?[.!?])\s/.exec(erste);
    if (satz) {
      rest = [erste.slice(satz[1].length).trim(), rest].filter(Boolean).join('\n');
      erste = satz[1];
    } else {
      const schnitt = erste.slice(0, 90).replace(/\s+\S*$/, '');
      rest = ['… ' + erste.slice(schnitt.length).trim(), rest].filter(Boolean).join('\n');
      erste = schnitt + ' …';
    }
  }
  return { titel: erste, text: rest };
}

/** Rohdaten der API → Beiträge für die Website (ohne ausgeblendete). `quellen` = Bildadressen bei Meta. */
export function aufbereiten(roh) {
  const teams = new Map(TEAMS.map((t) => [t.slug, t]));
  const out = [];
  for (const b of roh) {
    const kuerzel = kuerzelAus(b.permalink);
    const zuordnung = zuordnen(kuerzel, b.caption);
    if (zuordnung === null) continue;
    const teile = b.media_type === 'CAROUSEL_ALBUM' && b.children && b.children.data ? b.children.data : [b];
    const quellen = teile.map((t) => (t.media_type === 'VIDEO' ? t.thumbnail_url : t.media_url)).filter(Boolean);
    if (!quellen.length) continue;
    const { titel, text } = titelUndText(b.caption);
    out.push({
      id: String(b.id),
      kuerzel,
      link: b.permalink,
      datum: b.timestamp,
      video: b.media_type === 'VIDEO',
      titel,
      text,
      teams: zuordnung.map((s) => ({ slug: s, label: teams.get(s).label, seite: teams.get(s).seite })),
      quellen,
    });
  }
  out.sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  return out;
}

// ---------------------------------------------------------------- Speichern

const dateiname = (id, nr) => `${id}-${nr}.jpg`;

/**
 * Lädt fehlende Bilder, schreibt beitraege.json und löscht Bilder gelöschter/ausgeblendeter Beiträge.
 * Bereits vorhandene Bilder werden nicht erneut geladen.
 */
export async function speichern(ziel, beitraege, { holen = fetch, stand = new Date().toISOString(), extra = {} } = {}) {
  const ordner = path.join(ziel, 'bilder');
  await fs.mkdir(ordner, { recursive: true });
  const vorhanden = new Set(await fs.readdir(ordner));
  const gebraucht = new Set();
  let neu = 0;
  const fertig = [];
  for (const b of beitraege) {
    const bilder = [];
    for (let i = 0; i < b.quellen.length; i++) {
      const name = dateiname(b.id, i);
      gebraucht.add(name);
      if (!vorhanden.has(name)) {
        const r = await holen(b.quellen[i]);
        if (!r.ok) { console.warn(`Bild ${name} nicht geladen (${r.status})`); continue; }
        await fs.writeFile(path.join(ordner, name), Buffer.from(await r.arrayBuffer()));
        neu++;
      }
      bilder.push('bilder/' + name);
    }
    if (!bilder.length) continue;
    const { quellen, ...rest } = b;
    fertig.push({ ...rest, bilder });
  }
  let geloescht = 0;
  for (const name of vorhanden) {
    if (!gebraucht.has(name) && name.endsWith('.jpg')) { await fs.unlink(path.join(ordner, name)); geloescht++; }
  }
  const daten = { stand, ...extra, gesamt: fertig.length, beitraege: fertig };
  await fs.writeFile(path.join(ziel, 'beitraege.json'), JSON.stringify(daten, null, 1) + '\n');
  return { beitraege: fertig.length, neueBilder: neu, geloeschteBilder: geloescht };
}

/** Übersicht für das Protokoll: wie viele Beiträge je Team. */
export function uebersicht(beitraege) {
  const zeilen = TEAMS.map((t) => `${t.label.padEnd(20)} ${beitraege.filter((b) => b.teams.some((x) => x.slug === t.slug)).length}`);
  zeilen.push(`${'ohne Team (nur News)'.padEnd(20)} ${beitraege.filter((b) => !b.teams.length).length}`);
  return zeilen.join('\n');
}
