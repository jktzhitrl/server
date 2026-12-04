// Spielplan-Import: Spiele der eigenen Mannschaft aus eingefügtem Text (nuLiga, handball.net, PDF-Text).
// Reine Funktionen.
//
// Erkannt wird je Zeile: Datum (TT.MM.JJJJ, TT.MM.JJ oder TT.MM.), Uhrzeit, Spielnummer, Heim- und
// Gastmannschaft (bekannte Namen aus Liga/Gegnern, sonst Tabellenzellen bzw. Text neben der eigenen
// Mannschaft) und ein Ergebnis. Steht das Datum nur in der ersten Zeile eines Spieltags, gilt es weiter.

import { normTeam, isOwnTeam } from './league.ts';

export interface ScheduleEntry {
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM
  number: string | null; // Spielnummer
  home: string;
  away: string;
  ownHome: boolean;
  opponent: string;
  result: { home: number; away: number } | null;
  line: string;
}

export interface ScheduleOptions {
  ownNames: (string | null | undefined)[];
  knownTeams: string[]; // Namen aus Liga und Gegnerliste
  /** Jahr für Datumsangaben ohne Jahr (z. B. aus der Saison). */
  yearFor?: (month: number, day: number) => number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const DATE_RE = /(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2}(?![\d:]))?/;
const TIME_RE = /(?<![\d:.])([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:Uhr|h))?(?![\d:])/;
const SCORE_RE = /(?<![\d:])(\d{1,3})\s*:\s*(\d{1,3})(?![\d:])/;
const SKIP_RE = /\bspielfrei\b/i;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex, die einen Mannschaftsnamen auch mit anderen Leerzeichen, Bindestrichen oder ß/ss findet. */
function teamRegex(name: string): RegExp {
  const parts = name.trim().split(/[\s\-/]+/).filter(Boolean).map((p) => esc(p).replace(/ß|ss/gi, '(?:ß|ss)'));
  return new RegExp(`(?<![\\p{L}\\d])${parts.join('[\\s\\-/]*')}(?![\\p{L}\\d])`, 'iu');
}

interface Hit {
  name: string;
  start: number;
  end: number;
}

function findTeams(line: string, names: string[]): Hit[] {
  const hits: Hit[] = [];
  // längste Namen zuerst, damit "HSG Wolfen 2000 II" nicht als "HSG Wolfen 2000" erkannt wird
  for (const name of [...new Set(names)].filter((n) => n.trim().length > 2).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(teamRegex(name).source, 'giu');
    for (const m of line.matchAll(re)) {
      const start = m.index!;
      const end = start + m[0].length;
      if (hits.some((h) => start < h.end && end > h.start)) continue;
      hits.push({ name, start, end });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

/** Text, der als Mannschaftsname taugt: Buchstaben, keine reinen Zahlen/Zeiten/Tabellenwerte. */
function teamLike(s: string): string | null {
  const t = s
    .replace(DATE_RE, ' ')
    .replace(/^\s*(mo|di|mi|do|fr|sa|so)\.?\s+/i, ' ')
    .replace(/(?<![\p{L}])(\d{1,2}[:.]\d{2})(\s*Uhr)?/giu, ' ')
    .replace(/(^|\s)\d+(?=\s|$)/g, ' ')
    .replace(/\s*-\s*$/, '')
    .replace(/^\s*-\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length < 3 || !/\p{L}{2,}/u.test(t)) return null;
  if (/^(heim|gast|halle|datum|zeit|tag|nr|spiel|ergebnis|tore|sr|schiedsrichter|bem|bemerkung|info)\b/i.test(t)) return null;
  return t.slice(0, 80);
}

export function parseSchedule(text: string, opts: ScheduleOptions): ScheduleEntry[] {
  const out: ScheduleEntry[] = [];
  const own = opts.ownNames.filter((x): x is string => !!x && x.trim().length > 2);
  const names = [...own, ...opts.knownTeams];
  const isOwn = (n: string) => isOwnTeam(n, own);
  let lastDate: string | null = null;
  const seen = new Set<string>();

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/ /g, ' ').trimEnd();
    if (!line.trim()) continue;

    const dm = line.match(DATE_RE);
    if (dm) {
      const day = +dm[1];
      const month = +dm[2];
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        let year = dm[3] ? +dm[3] : (opts.yearFor?.(month, day) ?? new Date().getFullYear());
        if (year < 100) year += 2000;
        lastDate = `${year}-${pad(month)}-${pad(day)}`;
      }
    }
    if (SKIP_RE.test(line)) continue;

    const hits = findTeams(line, names);
    let home: string | null = null;
    let away: string | null = null;
    let teamsEnd = -1;
    let teamsStart = -1;

    if (hits.length >= 2) {
      // eigene Mannschaft muss beteiligt sein; die ersten beiden Treffer sind Heim und Gast
      const a = hits[0];
      const b = hits[1];
      home = a.name;
      away = b.name;
      teamsStart = a.start;
      teamsEnd = b.end;
    } else {
      // eine bekannte Mannschaft gefunden (oder keine): Tabellenzellen bzw. Text daneben verwenden
      const cells = line.split('\t');
      if (cells.length >= 3) {
        const named = cells
          .map((c, i) => ({ c: c.trim(), i }))
          .map((x) => ({ ...x, name: findTeams(x.c, names)[0]?.name ?? teamLike(x.c) ?? '' }))
          .filter((x) => x.name);
        if (named.length >= 2) {
          const [a, b] = pickPair(named, isOwn);
          home = a.name;
          away = b.name;
          const pos = (i: number) => cells.slice(0, i).join('\t').length + (i ? 1 : 0);
          teamsStart = pos(a.i);
          teamsEnd = pos(b.i) + cells[b.i].length;
        }
      } else if (hits.length === 1) {
        const h = hits[0];
        const before = teamLike(line.slice(0, h.start).replace(/.*\b\d{3,}\b/, ''));
        const afterRaw = line.slice(h.end);
        const sm = afterRaw.match(SCORE_RE);
        const after = teamLike(sm ? afterRaw.slice(0, sm.index) : afterRaw);
        if (after) {
          home = h.name;
          away = after;
          teamsStart = h.start;
          teamsEnd = h.end + (sm ? sm.index! : afterRaw.length);
        } else if (before) {
          home = before;
          away = h.name;
          teamsStart = line.slice(0, h.start).lastIndexOf(before);
          teamsEnd = h.end;
        }
      }
    }
    if (!home || !away || !lastDate) continue;
    const ownHome = isOwn(home);
    const ownAway = isOwn(away);
    if (ownHome === ownAway) continue; // eigene Mannschaft nicht (eindeutig) beteiligt

    const pre = line.slice(0, Math.max(0, teamsStart));
    const post = line.slice(Math.max(0, teamsEnd));
    const tm = pre.replace(DATE_RE, ' ').match(TIME_RE);
    const time = tm ? `${pad(+tm[1])}:${tm[2]}` : null;
    const nums = pre.replace(DATE_RE, ' ').replace(TIME_RE, ' ').match(/(?<![\d:.])\d{3,7}(?![\d:.])/g);
    const number = nums ? nums[nums.length - 1] : null;
    const sm = post.match(SCORE_RE);
    const result = sm && !/^\s*\d{1,2}:\d{2}\s*Uhr/i.test(post) ? { home: +sm[1], away: +sm[2] } : null;

    const key = number ?? `${lastDate}|${normTeam(home)}|${normTeam(away)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date: lastDate, time, number, home, away, ownHome, opponent: ownHome ? away : home, result, line: line.trim() });
  }
  return out;
}

function pickPair<T extends { name: string; i: number }>(named: T[], isOwn: (n: string) => boolean): [T, T] {
  const o = named.find((x) => isOwn(x.name));
  if (!o) return [named[0], named[1]];
  // Heim und Gast stehen in benachbarten Zellen
  const next = named.find((x) => x.i === o.i + 1);
  if (next) return [o, next];
  const prev = named.find((x) => x.i === o.i - 1);
  if (prev) return [prev, o];
  const other = named.find((x) => x !== o)!;
  return other.i < o.i ? [other, o] : [o, other];
}
