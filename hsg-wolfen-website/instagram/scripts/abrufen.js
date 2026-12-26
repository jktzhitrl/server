// Instagram-Beiträge abrufen und neben die Website legen.
//   IG_TOKEN=... node scripts/abrufen.js [zielordner]
// Zielordner: standardmäßig ../instagram-daten (also hsg-wolfen-website/instagram-daten)
//
// Optional IG_TOKEN_DATEI: Pfad, in den ein verlängerter Schlüssel geschrieben wird
// (der GitHub-Ablauf speichert ihn damit wieder als Secret).

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alleBeitraegeLaden, aufbereiten, schluesselVerlaengern, speichern, uebersicht } from '../src/instagram.js';

const hier = path.dirname(fileURLToPath(import.meta.url));
const ziel = path.resolve(process.argv[2] || path.join(hier, '..', '..', 'instagram-daten'));
let token = (process.env.IG_TOKEN || '').trim();
if (!token) {
  console.error('Fehler: IG_TOKEN ist nicht gesetzt (Instagram-Zugangsschlüssel, siehe README).');
  process.exit(1);
}

// Schlüssel verlängern – er gilt danach wieder 60 Tage.
let verlaengert = null;
try {
  const v = await schluesselVerlaengern(token);
  verlaengert = v.gueltigTage;
  if (v.token !== token) {
    token = v.token;
    if (process.env.IG_TOKEN_DATEI) await fs.writeFile(process.env.IG_TOKEN_DATEI, token);
  }
  console.log(`Zugangsschlüssel verlängert, gültig noch ${v.gueltigTage} Tage.`);
} catch (e) {
  console.warn('Hinweis: ' + e.message + ' – es geht mit dem bisherigen Schlüssel weiter.');
}

const roh = await alleBeitraegeLaden(token);
const beitraege = aufbereiten(roh);
const ergebnis = await speichern(ziel, beitraege, { extra: verlaengert != null ? { schluessel_gueltig_tage: verlaengert } : {} });
console.log(`Instagram: ${roh.length} Beiträge abgerufen, ${ergebnis.beitraege} auf der Website, ` +
  `${ergebnis.neueBilder} neue Bilder, ${ergebnis.geloeschteBilder} Bilder entfernt.`);
console.log(uebersicht(beitraege));
