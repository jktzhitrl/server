// Liga: Mannschaften einer Spielklasse (je Saison) und Bilanz gegen jeden Gegner. Reine Funktionen.

export const OWN = 'own'; // Platzhalter für die eigene Mannschaft in der Teamliste

export interface LeagueSeason {
  name: string;
  teams: string[]; // Gegner-IDs in der eingetragenen Reihenfolge, eigene Mannschaft = OWN
}

export interface LeagueSetting {
  bySeason: Record<string, LeagueSeason>;
}

export const DEFAULT_LEAGUE: LeagueSetting = { bySeason: {} };

export const normTeam = (s: string) =>
  s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Mannschaftsnamen aus eingefügtem Text (Liga-Tabelle, Liste, Kopie von der Verbandsseite).
 * Platzierung vorn ("1.", "1") und Tabellenwerte hinten (Spiele, Tore "20:5", Punkte) werden entfernt.
 */
export function parseTeamList(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    let s = raw.split('\t').map((c) => c.trim()).filter(Boolean).find((c) => /\p{L}{2,}/u.test(c) && !/^(mannschaft|platz|rang|team|verein|spiele|punkte|tore|diff)$/i.test(c)) ?? '';
    s = s.replace(/^\s*\d{1,2}\s*[.)]?\s+/, ''); // Platzierung
    s = stripTableValues(s);
    if (s.length < 3 || !/\p{L}{2,}/u.test(s)) continue;
    if (/^(mannschaft|tabelle|platz|rang)\b/i.test(s)) continue;
    const k = normTeam(s);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s.slice(0, 80));
  }
  return out;
}

/**
 * Entfernt Tabellenwerte am Zeilenende (Spiele, S/U/N, "253:300", Punkte, Differenz).
 * Jahreszahlen wie in "HSG Wolfen 2000" oder "SV Eiche 05" gehören zum Namen und bleiben stehen,
 * sobald davor nichts als Name übrig bliebe bzw. es eine Jahreszahl ist.
 */
function stripTableValues(s: string): string {
  const tokens = s.trim().split(/\s+/);
  while (tokens.length > 1) {
    const t = tokens[tokens.length - 1];
    if (!/^[-+±]?\d+(:\d+)?$/.test(t)) break;
    if (/^(18|19|20)\d\d$/.test(t)) break; // Gründungsjahr im Vereinsnamen
    // eine einzelne Zahl direkt hinter dem Namen ohne weitere Werte (z. B. "Eiche 05") behalten
    const rest = tokens.slice(0, -1);
    if (/^\d{2}$/.test(t) && t.startsWith('0') && !/\d/.test(rest[rest.length - 1] ?? '')) break;
    tokens.pop();
  }
  return tokens.join(' ').trim();
}

/** Findet einen vorhandenen Gegner zu einem Namen (exakt oder als eindeutiger Teil, z. B. "Calbe" ↔ "TSG Calbe/Saale"). */
export function matchTeam<T extends { id: string; name: string }>(name: string, candidates: T[]): T | undefined {
  const n = normTeam(name);
  const exact = candidates.find((c) => normTeam(c.name) === n);
  if (exact) return exact;
  const partial = candidates.filter((c) => {
    const m = normTeam(c.name);
    return m.length > 3 && n.length > 3 && (m.includes(n) || n.includes(m));
  });
  return partial.length === 1 ? partial[0] : undefined;
}

const noYear = (s: string) => normTeam(s).replace(/ (18|19|20)\d\d$/, '');

/** Eigene Mannschaft erkennen – auch mit/ohne Gründungsjahr ("HSG Wolfen" ↔ "HSG Wolfen 2000"). */
export const isOwnTeam = (name: string, ownNames: (string | null | undefined)[]) =>
  ownNames.some((o) => !!o && o.trim().length > 2 && (normTeam(o) === normTeam(name) || noYear(o) === noYear(name)));
