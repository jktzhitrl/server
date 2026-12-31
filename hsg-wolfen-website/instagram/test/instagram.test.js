import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { alleBeitraegeLaden, aufbereiten, speichern, schluesselVerlaengern, titelUndText, kuerzelAus } from '../src/instagram.js';

const SEITE1 = {
  data: [
    { id: '101', caption: 'Frauenmannschaft gewinnt 22:20 gegen Holzdorf!\nGlückwunsch 💛💙 #frauen', media_type: 'IMAGE',
      media_url: 'https://cdn.example/101.jpg', permalink: 'https://www.instagram.com/p/AAA101/', timestamp: '2025-09-14T10:00:00+0000' },
    { id: '102', caption: 'Spieltag der wJD in Raguhn', media_type: 'CAROUSEL_ALBUM', permalink: 'https://www.instagram.com/p/BBB102/',
      timestamp: '2025-09-20T10:00:00+0000',
      children: { data: [
        { id: '1021', media_type: 'IMAGE', media_url: 'https://cdn.example/1021.jpg' },
        { id: '1022', media_type: 'VIDEO', media_url: 'https://cdn.example/1022.mp4', thumbnail_url: 'https://cdn.example/1022.jpg' },
      ] } },
  ],
  paging: { next: 'https://graph.instagram.com/me/media?after=X' },
};
const SEITE2 = {
  data: [
    { id: '103', caption: 'Die schönsten Paraden 🧤 #1maenner', media_type: 'VIDEO', thumbnail_url: 'https://cdn.example/103.jpg',
      media_url: 'https://cdn.example/103.mp4', permalink: 'https://www.instagram.com/reel/CCC103/', timestamp: '2024-11-16T10:00:00+0000' },
    { id: '104', caption: 'Einladung zur Mitgliederversammlung', media_type: 'IMAGE', media_url: 'https://cdn.example/104.jpg',
      permalink: 'https://www.instagram.com/p/DDD104/', timestamp: '2024-10-01T10:00:00+0000' },
  ],
};

function nachbildung() {
  const aufrufe = [];
  const holen = async (url) => {
    url = String(url);
    aufrufe.push(url);
    if (url.includes('/refresh_access_token')) return Response.json({ access_token: 'NEU', expires_in: 5184000 });
    if (url.includes('/me/media?after=X')) return Response.json(SEITE2);
    if (url.includes('/me/media')) return Response.json(SEITE1);
    if (url.startsWith('https://cdn.example/')) return new Response('BILD:' + url);
    return new Response('?', { status: 404 });
  };
  return { aufrufe, holen };
}

test('lädt alle Seiten (auch alte Beiträge) und ordnet Teams zu', async () => {
  const { aufrufe, holen } = nachbildung();
  const roh = await alleBeitraegeLaden('T', holen);
  assert.equal(roh.length, 4);
  assert.ok(aufrufe.some((u) => u.includes('after=X')), 'zweite Seite abgerufen');
  const b = aufbereiten(roh);
  assert.deepEqual(b.map((x) => x.id), ['102', '101', '103', '104'], 'neueste zuerst');
  assert.deepEqual(b[0].teams.map((t) => t.slug), ['weibliche-d-jugend']);
  assert.deepEqual(b[0].quellen, ['https://cdn.example/1021.jpg', 'https://cdn.example/1022.jpg'], 'bei Videos das Vorschaubild');
  assert.deepEqual(b[1].teams.map((t) => t.slug), ['frauen']);
  assert.equal(b[2].video, true);
  assert.deepEqual(b[3].teams, []);
});

test('speichert Bilder und JSON, lädt vorhandene Bilder nicht erneut, räumt auf', async () => {
  const ziel = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-'));
  const { aufrufe, holen } = nachbildung();
  const beitraege = aufbereiten(await alleBeitraegeLaden('T', holen));
  const e1 = await speichern(ziel, beitraege, { holen, stand: 'S1' });
  assert.deepEqual(e1, { beitraege: 4, neueBilder: 5, geloeschteBilder: 0 });
  const daten = JSON.parse(await fs.readFile(path.join(ziel, 'beitraege.json'), 'utf8'));
  assert.equal(daten.stand, 'S1');
  assert.deepEqual(daten.beitraege[0].bilder, ['bilder/102-0.jpg', 'bilder/102-1.jpg']);
  assert.equal(daten.beitraege[0].quellen, undefined, 'Meta-Adressen landen nicht in der Website');
  assert.equal(await fs.readFile(path.join(ziel, 'bilder', '102-1.jpg'), 'utf8'), 'BILD:https://cdn.example/1022.jpg');

  // zweiter Lauf: Beitrag 104 gelöscht → kein Bild neu geladen, sein Bild entfernt
  aufrufe.length = 0;
  const e2 = await speichern(ziel, beitraege.filter((b) => b.id !== '104'), { holen });
  assert.deepEqual(e2, { beitraege: 3, neueBilder: 0, geloeschteBilder: 1 });
  assert.equal(aufrufe.length, 0);
});

test('Schlüssel verlängern', async () => {
  const { holen } = nachbildung();
  assert.deepEqual(await schluesselVerlaengern('ALT', holen), { token: 'NEU', gueltigTage: 60 });
  await assert.rejects(schluesselVerlaengern('ALT', async () => Response.json({ error: { message: 'abgelaufen' } }, { status: 400 })));
});

test('Überschrift aus der Beschreibung', () => {
  assert.deepEqual(titelUndText('Sieg in Raguhn!\nToller Kampf.'), { titel: 'Sieg in Raguhn!', text: 'Toller Kampf.' });
  assert.deepEqual(titelUndText('#hsg #handball'), { titel: '', text: '#hsg #handball' });
  const lang = titelUndText('Was für ein Spiel unserer C-Jugend! Bis zur letzten Minute offen, dann haben die Jungs den Sieg nach Hause gebracht.');
  assert.equal(lang.titel, 'Was für ein Spiel unserer C-Jugend!');
  assert.match(lang.text, /^Bis zur letzten Minute/);
  assert.equal(kuerzelAus('https://www.instagram.com/reel/Cx1_ab/'), 'Cx1_ab');
});

test('zusammenfuehren: Instagram gewinnt bei gleichem Kürzel, neueste zuerst', async () => {
  const { zusammenfuehren } = await import('../src/beitrag.js');
  const auto = [{ id: '1', kuerzel: 'AAA', datum: '2026-03-01T10:00:00Z' }];
  const hand = [
    { id: 'm-AAA', kuerzel: 'AAA', datum: '2026-03-01T12:00:00Z' },
    { id: 'm-BBB', kuerzel: 'BBB', datum: '2026-04-01T12:00:00Z' },
    { id: 'm-CCC', kuerzel: 'CCC', datum: '2025-01-01T12:00:00Z' },
  ];
  assert.deepEqual(zusammenfuehren(auto, hand).map((b) => b.id), ['m-BBB', '1', 'm-CCC']);
  assert.deepEqual(zusammenfuehren(undefined, hand).length, 3);
});

test('kuerzelAus: Beitrag, Reel, mit Profilname und Parametern', () => {
  assert.equal(kuerzelAus('https://www.instagram.com/p/C1a2B3c4D5e/?igsh=abc'), 'C1a2B3c4D5e');
  assert.equal(kuerzelAus('https://instagram.com/reel/DAb_Cd-Ef/'), 'DAb_Cd-Ef');
  assert.equal(kuerzelAus('https://www.instagram.com/hsgwolfen2000e.v/p/XYZ123/'), 'XYZ123');
  assert.equal(kuerzelAus('https://example.com/p/abc'), null);
});
