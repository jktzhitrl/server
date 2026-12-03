// Erkennung von Spielern (Rückennummer, Name, Position) aus eingefügtem Text oder dem Text
// eines Spielberichts (PDF). Reine Funktionen – im Browser und in den Tests identisch.
//
// Unterstützte Zeilenformen (Beispiele):
//   "7 Mustermann, Max"        "7  MUSTERMANN Max  TW"     "#7 Max Mustermann (RL)"
//   "Nr. 12 Max Mustermann"    "12. Mustermann Max 1998"   "Max Mustermann"  (reine Namensliste)
//   "7;Max;Mustermann;RL"      "7<TAB>Mustermann<TAB>Max"   (aus Excel/CSV kopiert)

import type { Position } from './types.ts';

export interface ParsedPlayer {
  line: number; // Zeilennummer in rosterLines(text) (ab 1)
  block: number; // zusammenhängende Liste (bei Spielberichten: Heim/Gast)
  jersey: number | null;
  first_name: string;
  last_name: string;
  position: Position | null; // null = nicht erkannt
  raw: string;
}

const POS_WORDS: Record<string, Position> = {
  tw: 'TW', torwart: 'TW', torhüter: 'TW', torhueter: 'TW', goalie: 'TW',
  la: 'LA', linksaußen: 'LA', linksaussen: 'LA',
  rl: 'RL', 'rückraum-links': 'RL', rückraumlinks: 'RL',
  rm: 'RM', 'rückraum-mitte': 'RM', rückraummitte: 'RM', mitte: 'RM',
  rr: 'RR', 'rückraum-rechts': 'RR', rückraumrechts: 'RR',
  ra: 'RA', rechtsaußen: 'RA', rechtsaussen: 'RA',
  km: 'KM', kl: 'KM', kreis: 'KM', kreisläufer: 'KM', kreislaeufer: 'KM',
};

// Wörter, die in Spielberichten vorkommen, aber keine Namen sind
const STOP_WORDS = new Set(
  [
    'heim', 'gast', 'mannschaft', 'spielbericht', 'spielverlauf', 'spielnummer', 'spiel', 'tore', 'tor', 'zeit', 'minute', 'min',
    'verwarnung', 'verwarnungen', 'hinausstellung', 'hinausstellungen', 'disqualifikation', 'disqualifikationen', 'disq', 'gelbe', 'karte', 'karten', 'timeout', 'auszeit', 'gelb', 'rot', 'blau',
    'offizielle', 'offizieller', 'mannschaftsverantwortlicher', 'trainer', 'betreuer', 'schiedsrichter', 'sekretär', 'zeitnehmer',
    'halbzeit', 'endstand', 'ergebnis', 'datum', 'uhrzeit', 'halle', 'staffel', 'liga', 'klasse', 'saison', 'nr', 'name', 'vorname',
    'nachname', 'spieler', 'position', 'summe', 'gesamt', 'unterschrift', 'bemerkung', 'bemerkungen', 'freigabe', 'kapitän',
    'technische', 'delegierter', 'aufsicht', 'pass', 'passnummer', 'geburtsdatum', 'jahrgang', 'herren', 'damen', 'jugend',
    'männer', 'frauen', 'kreisliga', 'bezirksliga', 'landesliga', 'oberliga', 'verbandsliga', 'regionalliga', 'bundesliga', 'pokal',
  ],
);

const NAME_WORD = /^[A-Za-zÀ-ÖØ-öø-ÿĀ-žḀ-ỿ][A-Za-zÀ-ÖØ-öø-ÿĀ-žḀ-ỿ'’.-]*$/;

const titleCase = (w: string) =>
  w
    .split(/([-'’])/)
    .map((part) => (/^[-'’]$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join('');

const PARTICLE = /^(von|van|de|der|den|di|da|du|del|la|le|zu|ten|ter)$/i;
const isUpperWord = (w: string) => w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
const fixCase = (w: string) => (isUpperWord(w) || w === w.toLowerCase() ? titleCase(w) : w);

/** Normalisierter Vergleichsschlüssel für Namen (Groß/Klein, Akzente, Umlaute). */
export function nameKey(first: string, last: string): string {
  const n = (s: string) =>
    s
      .toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z]/g, '');
  return `${n(first)}|${n(last)}`;
}

interface LineResult {
  jersey: number | null;
  first_name: string;
  last_name: string;
  position: Position | null;
}

function splitName(words: string[], hadComma: boolean, commaIndex: number): { first: string; last: string } | null {
  if (words.length < 2 || words.length > 5) return null;
  if (hadComma && commaIndex > 0 && commaIndex < words.length) {
    return { last: words.slice(0, commaIndex).map(fixCase).join(' '), first: words.slice(commaIndex).map(fixCase).join(' ') };
  }
  // "MUSTERMANN Max" → Nachname in Großbuchstaben vorne
  const upperLead = words.findIndex((w) => !isUpperWord(w));
  if (upperLead > 0 && words.slice(upperLead).every((w) => !isUpperWord(w))) {
    return { last: words.slice(0, upperLead).map(fixCase).join(' '), first: words.slice(upperLead).map(fixCase).join(' ') };
  }
  // "Max MUSTERMANN" → Nachname in Großbuchstaben hinten
  const upperTail = words.findIndex((w) => isUpperWord(w));
  if (upperTail > 0 && words.slice(upperTail).every(isUpperWord)) {
    return { first: words.slice(0, upperTail).map(fixCase).join(' '), last: words.slice(upperTail).map(fixCase).join(' ') };
  }
  // Namenszusätze (von, van, de …) gehören zum Nachnamen
  const particle = words.findIndex((w, i) => i > 0 && PARTICLE.test(w));
  if (particle > 0) {
    const keepParticle = (w: string) => (PARTICLE.test(w) ? w.toLowerCase() : fixCase(w));
    return { first: words.slice(0, particle).map(fixCase).join(' '), last: words.slice(particle).map(keepParticle).join(' ') };
  }
  return { first: words.slice(0, -1).map(fixCase).join(' '), last: fixCase(words[words.length - 1]) };
}

/** Wertet eine einzelne Zeile aus; null, wenn sie keinen Spieler enthält. */
export function parseLine(input: string): LineResult | null {
  let s = input.replace(/ /g, ' ').trim();
  if (!s) return null;

  // Tabellarische Eingaben (Excel/CSV): Felder getrennt durch Tab oder Semikolon
  if (/[\t;]/.test(s)) {
    const cells = s.split(/[\t;]/).map((c) => c.trim()).filter(Boolean);
    let jersey: number | null = null;
    let position: Position | null = null;
    const nameCells: string[] = [];
    for (const c of cells) {
      if (jersey === null && /^#?\d{1,2}\.?$/.test(c)) jersey = Number(c.replace(/\D/g, ''));
      else if (!position && POS_WORDS[c.toLowerCase()]) position = POS_WORDS[c.toLowerCase()];
      else if (/^\d/.test(c)) continue; // Jahrgang, Passnummer, Statistik
      else nameCells.push(c);
    }
    if (nameCells.length === 2 && nameCells.every((c) => c.split(/\s+/).every((w) => NAME_WORD.test(w)))) {
      // Bei zwei Namensspalten: "Nachname;Vorname" wenn die erste Spalte in Großbuchstaben oder mit Komma, sonst "Vorname;Nachname"
      const [a, b] = nameCells;
      const lastFirst = isUpperWord(a.split(/\s+/)[0]) && !isUpperWord(b.split(/\s+/)[0]);
      const first = lastFirst ? b : a;
      const last = lastFirst ? a : b;
      if (STOP_WORDS.has(first.toLowerCase()) || STOP_WORDS.has(last.toLowerCase())) return null;
      return { jersey: jersey !== null && jersey >= 1 && jersey <= 99 ? jersey : null, first_name: first.split(/\s+/).map(fixCase).join(' '), last_name: last.split(/\s+/).map(fixCase).join(' '), position };
    }
    s = cells.join(' ');
  }

  // Rückennummer am Anfang ("7", "#7", "Nr. 7", "7.", "07")
  let jersey: number | null = null;
  const m = /^(?:nr\.?\s*|#\s*)?(\d{1,2})(?:[.):]|\s|$)\s*/i.exec(s);
  if (m) {
    jersey = Number(m[1]);
    s = s.slice(m[0].length);
  }

  // Position in Klammern oder als eigenes Wort
  let position: Position | null = null;
  s = s.replace(/[([]\s*([A-Za-zäöüÄÖÜ-]{2,16})\s*[)\]]/g, (all, w: string) => {
    const p = POS_WORDS[w.toLowerCase()];
    if (p) {
      position = p;
      return ' ';
    }
    return /^(c|k|a|kapitän|captain)$/i.test(w) ? ' ' : all;
  });

  const hadComma = s.includes(',');
  const tokens = s.split(/\s+|,/).filter(Boolean);
  const words: string[] = [];
  let commaIndex = -1;
  // Komma-Position in Wortindizes ermitteln
  if (hadComma) {
    const before = s.slice(0, s.indexOf(',')).split(/\s+/).filter(Boolean);
    commaIndex = before.length;
  }
  let removedBeforeComma = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const lower = t.toLowerCase();
    const p = POS_WORDS[lower];
    if (p && (t === t.toUpperCase() || lower.length > 3)) {
      position = position ?? p;
      if (hadComma && i < commaIndex) removedBeforeComma++;
      continue;
    }
    // Eine weitere Rückennummer zwischen Namen = zwei Spieler in einer Zeile → nicht raten
    if (/^#?\d{1,2}\.?$/.test(t) && words.length > 0 && tokens.slice(i + 1).some((x) => NAME_WORD.test(x) && !POS_WORDS[x.toLowerCase()] && !/^[A-Z]$/.test(x))) return null;
    // Datum, Jahrgang, Statistikwerte, Kapitänskennzeichen am Ende ignorieren
    if (/^\d/.test(t) || /^[A-Z]$/.test(t) || /^\(?[ck]\)?$/i.test(t) || /^[-–/:]+$/.test(t)) {
      if (hadComma && i < commaIndex) removedBeforeComma++;
      continue;
    }
    if (!NAME_WORD.test(t)) return null;
    if (STOP_WORDS.has(lower.replace(/[.:]$/, ''))) return null;
    words.push(t.replace(/[.:]$/, ''));
  }
  const split = splitName(words, hadComma, commaIndex - removedBeforeComma);
  if (!split) return null;
  if (split.first.length < 2 || split.last.length < 2) return null;
  return { jersey: jersey !== null && jersey >= 1 && jersey <= 99 ? jersey : null, first_name: split.first, last_name: split.last, position };
}

/**
 * Erkennt alle Spieler im Text. Zusammenhängende Listen werden als "Block" markiert –
 * in einem Spielbericht stehen typischerweise Heim- und Gastmannschaft als getrennte Blöcke.
 * Enthält der Text Zeilen mit Rückennummer, werden Zeilen ohne Nummer ignoriert
 * (das filtert Offizielle, Schiedsrichter usw. heraus).
 */
/** Zeilen, wie sie der Parser auswertet (nebeneinander stehende Listen untereinander gestellt). */
export const rosterLines = (text: string): string[] => unstackColumns(dropEventLog(text.split(/\r?\n/)));

/**
 * Blendet den Spielverlauf (Torfolge) eines Spielberichts aus, z. B. bei nuLiga:
 * Dort stehen dieselben Spieler mit Nummer noch einmal pro Tor bzw. Strafe und würden
 * sonst als zusätzliche Listen erkannt. Die Zeilen bleiben als Leerzeilen erhalten.
 */
function dropEventLog(lines: string[]): string[] {
  let inLog = false;
  return lines.map((l) => {
    const t = l.trim();
    if (/^(spielverlauf|torfolge|spielablauf)$/i.test(t)) inLog = true;
    else if (/^(heim|gast)mannschaft$/i.test(t)) inLog = false;
    if (inLog) return '';
    // einzelne Ereigniszeilen ("Heim 12:15 6:7 Tor 26 Döring, Alex")
    if (/^(heim|gast)\b.*\b\d{1,2}:\d{2}\b/i.test(t)) return '';
    return l;
  });
}

export function parseRosterText(text: string): ParsedPlayer[] {
  const lines = rosterLines(text);
  const parsed = lines.map((raw, i) => ({ raw: raw.trim(), i, r: parseLine(raw) }));
  const withNumber = parsed.filter((p) => p.r && p.r.jersey !== null).length;
  const requireNumber = withNumber >= 2;

  const out: ParsedPlayer[] = [];
  let block = 0;
  let gap = 0;
  let seenInBlock = new Set<number>();
  let lastJersey: number | null = null;
  const seenNames = new Set<string>();
  for (const p of parsed) {
    const ok = p.r && (!requireNumber || p.r.jersey !== null);
    if (!ok) {
      if (p.raw) gap++;
      continue;
    }
    const r = p.r!;
    // Neuer Block nach mehreren Nicht-Spieler-Zeilen oder wenn eine Nummer im Block erneut vorkommt
    // (nur bei Rücksprung der Nummern – eine aufsteigend sortierte Kaderliste darf eine Nummer
    // doppelt enthalten, z. B. wenn zwei Spieler sie im Laufe der Saison getragen haben)
    const repeat = r.jersey !== null && seenInBlock.has(r.jersey) && lastJersey !== null && r.jersey < lastJersey;
    const restart = r.jersey !== null && lastJersey !== null && r.jersey < lastJersey && gap >= 1;
    if (out.length && (gap >= 2 || repeat || restart)) {
      block++;
      seenInBlock = new Set();
      seenNames.clear();
    }
    gap = 0;
    const key = nameKey(r.first_name, r.last_name);
    if (seenNames.has(key)) continue; // doppelte Zeile im selben Block
    seenNames.add(key);
    if (r.jersey !== null) seenInBlock.add(r.jersey);
    lastJersey = r.jersey;
    out.push({ line: p.i + 1, block, raw: p.raw, ...r });
  }
  return out;
}

/**
 * Stehen Heim- und Gastmannschaft nebeneinander (zwei Tabellen in einer Zeile, durch Tabulatoren
 * getrennt), werden die rechten Hälften als eigene Liste hinter die linken gestellt.
 */
function unstackColumns(lines: string[]): string[] {
  const left: string[] = [];
  const right: string[] = [];
  let splitCount = 0;
  for (const line of lines) {
    const cells = line.split('\t');
    let k = -1;
    for (let i = 1; i < cells.length; i++) {
      const numOnly = /^\s*#?\d{1,2}\.?\s*$/.test(cells[i]);
      const numWithName = /^\s*#?\d{1,2}\.?\s+[A-Za-zÀ-ÿ]{2,}/.test(cells[i]);
      const before = cells.slice(0, i).some((c) => /[A-Za-zÀ-ÿ]{2,}/.test(c));
      const after = numWithName || cells.slice(i + 1).some((c) => /[A-Za-zÀ-ÿ]{2,}/.test(c));
      if ((numOnly && i >= 2) || numWithName) if (before && after) {
        k = i;
        break;
      }
    }
    if (k > 0) {
      splitCount++;
      left.push(cells.slice(0, k).join('\t'));
      right.push(cells.slice(k).join('\t'));
    } else {
      left.push(line);
    }
  }
  return splitCount >= 2 ? [...left, '', '', ...right] : lines;
}

/** Fügt PDF-Textfragmente anhand ihrer Position zu Zeilen zusammen. */
export function joinPdfItems(items: { str: string; x: number; y: number; w?: number }[]): string {
  const rows: { y: number; items: { str: string; x: number; w: number }[] }[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    let row = rows.find((r) => Math.abs(r.y - it.y) <= 2.5);
    if (!row) {
      row = { y: it.y, items: [] };
      rows.push(row);
    }
    row.items.push({ str: it.str, x: it.x, w: it.w ?? 0 });
  }
  rows.sort((a, b) => b.y - a.y); // PDF-Koordinaten: y wächst nach oben
  return rows
    .map((r) => {
      const sorted = r.items.sort((a, b) => a.x - b.x);
      let line = '';
      let end = -Infinity;
      for (const it of sorted) {
        // Großer horizontaler Abstand = neue Spalte → Tabulator (hilft bei Tabellen)
        const sep = !line ? '' : it.x - end > 12 ? '\t' : it.x - end > 1.5 ? ' ' : '';
        line += sep + it.str.trim();
        end = it.x + it.w;
      }
      return line;
    })
    .join('\n');
}
