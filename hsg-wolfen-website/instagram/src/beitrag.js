// Hilfen für einen einzelnen Beitrag – ohne Node-Abhängigkeiten,
// damit auch die Redaktionsseite (redaktion/) sie im Browser nutzen kann.

/** Kürzel aus dem Instagram-Link: instagram.com/p/<KÜRZEL>/ oder /reel/<KÜRZEL>/ */
export function kuerzelAus(link) {
  const m = /instagram\.com\/(?:[^/]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/.exec(link || '');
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

/**
 * Beiträge von Instagram (beitraege.json) und von Hand eingetragene (manuell.json) zusammenführen.
 * Gibt es einen Beitrag in beiden, gewinnt der von Instagram. Neueste zuerst.
 */
export function zusammenfuehren(automatisch = [], manuell = []) {
  const schon = new Set(automatisch.map((b) => b.kuerzel).filter(Boolean));
  return [...automatisch, ...manuell.filter((b) => !b.kuerzel || !schon.has(b.kuerzel))]
    .sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
}
