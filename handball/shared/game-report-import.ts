// Liest einen Spielbericht (nuLiga-PDF, z. B. HVSA) aus dem extrahierten Text:
// Spielinformationen, beide Kader mit Toren/7m sowie den Spielverlauf (Tore, 7m, Strafen mit Spielzeit).
// Reine Funktionen ohne Seiteneffekte – das PDF wird im Browser gelesen, es gehen keine Daten an Dritte.

import { parseRosterText } from './roster-import.ts';

export type Side = 'home' | 'away';

export interface ReportPlayer {
  jersey: number | null;
  first_name: string;
  last_name: string;
  goals: number;
  goals_7m: number;
  attempts_7m: number;
}

export type ReportEventKind = 'goal' | 'goal_7m' | 'miss_7m' | 'two_min' | 'yellow' | 'red' | 'red_report';

export interface ReportEvent {
  side: Side;
  time_s: number; // Spielzeit ab Anpfiff
  kind: ReportEventKind;
  jersey: number | null; // null = Offizieller (A–E) bzw. nicht erkannt
}

export interface ParsedReport {
  number: string | null; // Spielnummer
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  group: string | null; // Spielklasse
  venue: string | null;
  home: string;
  away: string;
  result: { home: number; away: number } | null;
  players: Record<Side, ReportPlayer[]>;
  events: ReportEvent[];
}

const field = (text: string, label: string): string | null => {
  const m = text.match(new RegExp(`(?:^|\\t|\\n)${label}\\t([^\\t\\n]+)`));
  return m ? m[1].trim() : null;
};

/** Text zwischen zwei allein stehenden Überschriftszeilen. */
function section(lines: string[], start: RegExp, end: RegExp): string {
  const i = lines.findIndex((l) => start.test(l.trim()));
  if (i < 0) return '';
  let j = lines.findIndex((l, k) => k > i && end.test(l.trim()));
  if (j < 0) j = lines.length;
  return lines.slice(i + 1, j).join('\n');
}

function players(sectionText: string): ReportPlayer[] {
  return parseRosterText(sectionText).map((p) => {
    // Spalten nach dem Namen: Geburtsdatum, Pass-Nr (öffentlich "-"), Tore, 7m "Tore/Versuche", Strafzeiten
    const cells = p.raw.split('\t').slice(2).map((c) => c.trim());
    const rest = cells.slice(2);
    const goals = rest.find((c) => /^\d{1,2}$/.test(c));
    const seven = rest.find((c) => /^\d{1,2}\/\d{1,2}$/.test(c));
    const [g7, a7] = seven ? seven.split('/').map(Number) : [0, 0];
    return { jersey: p.jersey, first_name: p.first_name, last_name: p.last_name, goals: goals ? Number(goals) : 0, goals_7m: g7, attempts_7m: a7 };
  });
}

const EVENT_RE =
  /(Heim|Gast)\s+(\d{1,3}):(\d{2})\s+(?:\d{1,3}:\d{1,3}\s+)?(7m mit Tor|7m ohne Tor|Tor|2 Minuten|Verwarnung|(?:Disqualifikation\s+)?(?:ohne|mit) Bericht|Disqualifikation)\s+(\d{1,3}|[A-E])(?=\s)/g;

function kindOf(s: string): ReportEventKind {
  if (s === 'Tor') return 'goal';
  if (s === '7m mit Tor') return 'goal_7m';
  if (s === '7m ohne Tor') return 'miss_7m';
  if (s === '2 Minuten') return 'two_min';
  if (s === 'Verwarnung') return 'yellow';
  if (/mit Bericht/.test(s)) return 'red_report';
  return 'red';
}

/** Ereignisse aus dem Spielverlauf (zweispaltig, je Zeile bis zu zwei Einträge). */
export function parseEventLog(text: string): ReportEvent[] {
  const i = text.search(/(^|\n)Spielverlauf\s*(\n|$)/);
  if (i < 0) return [];
  const log = text.slice(i);
  const out: ReportEvent[] = [];
  for (const line of log.split('\n')) {
    for (const m of (line + ' ').matchAll(EVENT_RE)) {
      out.push({
        side: m[1] === 'Heim' ? 'home' : 'away',
        time_s: Number(m[2]) * 60 + Number(m[3]),
        kind: kindOf(m[4]),
        jersey: /^\d+$/.test(m[5]) ? Number(m[5]) : null,
      });
    }
  }
  return out.sort((a, b) => a.time_s - b.time_s);
}

/** Erkennt einen nuLiga-Spielbericht. Gibt null zurück, wenn der Text keiner ist. */
export function parseGameReport(text: string): ParsedReport | null {
  const home = field(text, 'Heimmannschaft');
  const away = field(text, 'Gastmannschaft');
  const dm = (field(text, 'Datum') ?? '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:.*?(\d{1,2}):(\d{2}))?/);
  if (!home || !away || !dm) return null;
  const date = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
  const time = dm[4] ? `${dm[4].padStart(2, '0')}:${dm[5]}` : '00:00';
  const rm = (field(text, 'Ergebnis') ?? '').match(/^(\d{1,3})\s*:\s*(\d{1,3})/);
  const lines = text.split(/\r?\n/);
  const stop = /^(Gastmannschaft|Personen|Spielverlauf|Schiedsrichterbericht)$/;
  return {
    number: field(text, 'Spielnummer'),
    date,
    time,
    group: field(text, 'Gruppe'),
    venue: field(text, 'Spielort'),
    home,
    away,
    result: rm ? { home: Number(rm[1]), away: Number(rm[2]) } : null,
    players: {
      home: players(section(lines, /^Heimmannschaft$/, stop)),
      away: players(section(lines, /^Gastmannschaft$/, /^(Personen|Spielverlauf|Schiedsrichterbericht|Heimmannschaft)$/)),
    },
    events: parseEventLog(text),
  };
}

/** Tore laut Spielverlauf je Mannschaft. */
export function eventGoals(r: ParsedReport, side: Side): number {
  return r.events.filter((e) => e.side === side && (e.kind === 'goal' || e.kind === 'goal_7m')).length;
}

/**
 * Prüft, ob der Spielverlauf zum Kader passt: Tore und 7m je Rückennummer müssen übereinstimmen.
 * Nur dann werden die Ereignisse mit Spielzeit übernommen, sonst die Summen aus der Kadertabelle.
 */
export function eventsConsistent(r: ParsedReport, side: Side): boolean {
  for (const p of r.players[side]) {
    const evs = r.events.filter((e) => e.side === side && e.jersey === p.jersey);
    const goals = evs.filter((e) => e.kind === 'goal' || e.kind === 'goal_7m').length;
    const g7 = evs.filter((e) => e.kind === 'goal_7m').length;
    const a7 = g7 + evs.filter((e) => e.kind === 'miss_7m').length;
    if (goals !== p.goals || g7 !== p.goals_7m || (p.attempts_7m && a7 !== p.attempts_7m)) return false;
  }
  const known = new Set(r.players[side].map((p) => p.jersey));
  return r.events.every((e) => e.side !== side || e.jersey === null || known.has(e.jersey));
}

/** Halbzeit zu einer Spielzeit (2 × 30 Minuten, danach Verlängerungen à 5 Minuten). */
export const periodOf = (time_s: number): number => (time_s <= 1800 ? 1 : time_s <= 3600 ? 2 : 3 + Math.floor((time_s - 3601) / 300));

/** Kennzeichen (event.detail) für Tore/7m aus einem Spielbericht: ohne Feld-Fehlwürfe, daher nicht in der Wurfquote. */
export const REPORT_DETAIL = 'report';

export interface ImportContext {
  gameId: string;
  seasonId: string;
  opponentId: string;
  playerId: (p: ReportPlayer) => string;
  position: (p: ReportPlayer) => string;
  released: 0 | 1;
  newId: () => string;
  now: string;
  createdBy: string | null;
  deviceId: string | null;
}

/**
 * Wandelt einen Spielbericht in Datensätze der App um (Spiel, Spielkader, Ereignisse).
 * Eigene Tore/7m/Strafen werden Spielern zugeordnet, Gegentore als nicht zugeordnete Gegentore erfasst.
 * Passt der Spielverlauf nicht zum Kader, werden die Summen aus der Kadertabelle ohne Spielzeit übernommen.
 * Eine Abweichung zum offiziellen Ergebnis wird über die Spielstandkorrektur ausgeglichen.
 */
export function reportToRows(r: ParsedReport, side: Side, ctx: ImportContext) {
  const opp: Side = side === 'home' ? 'away' : 'home';
  const own = r.players[side];
  const byJersey = new Map(own.filter((p) => p.jersey !== null).map((p) => [p.jersey!, p]));
  const timed = eventsConsistent(r, side) && eventsConsistent(r, opp) && r.events.length > 0;
  const events: Record<string, unknown>[] = [];
  const ev = (player_id: string | null, type: string, situation: string | null, detail: string | null, time_s: number) =>
    events.push({ id: ctx.newId(), game_id: ctx.gameId, player_id, type, situation, detail, period: periodOf(time_s), time_s, created_at: ctx.now, created_by: ctx.createdBy, device_id: ctx.deviceId, deleted: 0 });

  if (timed) {
    for (const e of r.events) {
      if (e.side === side) {
        const p = e.jersey !== null ? byJersey.get(e.jersey) : undefined;
        const pid = p ? ctx.playerId(p) : null;
        if (e.kind === 'goal') ev(pid, 'goal', 'field', REPORT_DETAIL, e.time_s);
        else if (e.kind === 'goal_7m') ev(pid, 'goal', '7m', REPORT_DETAIL, e.time_s);
        else if (!pid) continue; // Strafen gegen Offizielle werden keinem Spieler zugeordnet
        else if (e.kind === 'miss_7m') ev(pid, 'miss', '7m', REPORT_DETAIL, e.time_s);
        else if (e.kind === 'two_min') ev(pid, 'two_min', null, null, e.time_s);
        else if (e.kind === 'yellow') ev(pid, 'yellow', null, null, e.time_s);
        else {
          ev(pid, 'red', null, null, e.time_s);
          if (e.kind === 'red_report') ev(pid, 'blue', null, null, e.time_s);
        }
      } else if (e.kind === 'goal' || e.kind === 'goal_7m') {
        ev(null, 'gk_conceded', e.kind === 'goal_7m' ? '7m' : 'field', null, e.time_s);
      }
    }
  } else {
    for (const p of own) {
      const pid = ctx.playerId(p);
      for (let i = 0; i < p.goals - p.goals_7m; i++) ev(pid, 'goal', 'field', REPORT_DETAIL, 0);
      for (let i = 0; i < p.goals_7m; i++) ev(pid, 'goal', '7m', REPORT_DETAIL, 0);
      for (let i = 0; i < p.attempts_7m - p.goals_7m; i++) ev(pid, 'miss', '7m', REPORT_DETAIL, 0);
    }
    for (const p of r.players[opp]) for (let i = 0; i < p.goals; i++) ev(null, 'gk_conceded', i < p.goals_7m ? '7m' : 'field', null, 0);
  }

  const countOwn = events.filter((e) => e.type === 'goal').length;
  const countOpp = events.filter((e) => e.type === 'gk_conceded').length;
  const resOwn = r.result ? r.result[side] : countOwn;
  const resOpp = r.result ? r.result[opp] : countOpp;
  const lastTime = Math.max(3600, ...r.events.map((e) => e.time_s));
  const periods = periodOf(lastTime);
  const pool = /pokal/i.test(r.group ?? '') ? 'pokal' : /freundschaft|test/i.test(r.group ?? '') ? 'freundschaft' : 'liga';
  const game = {
    id: ctx.gameId,
    season_id: ctx.seasonId,
    opponent_id: ctx.opponentId,
    kickoff: `${r.date}T${r.time}`,
    home: side === 'home' ? 1 : 0,
    competition: pool,
    venue: r.venue ? r.venue.slice(0, 120) : null,
    notes: `Aus dem Spielbericht übernommen${r.number ? ` (Spielnummer ${r.number})` : ''}. Erfasst sind Tore, 7m und Strafen – keine Fehlwürfe aus dem Feld, daher fließt das Spiel nicht in die Wurfquote ein.`,
    notes_public: 0,
    periods: 2,
    period_minutes: 30,
    extra_minutes: 5,
    status: 'finished',
    released: ctx.released,
    clock: JSON.stringify({ period: Math.max(2, periods), phase: 'ended', elapsed_ms: (periods > 2 ? 300 : 1800) * 1000, running_since: null }),
    score_adj_own: Math.max(-99, Math.min(99, resOwn - countOwn)),
    score_adj_opp: Math.max(-99, Math.min(99, resOpp - countOpp)),
    deleted: 0,
  };
  const roster = own.map((p) => {
    const pid = ctx.playerId(p);
    return { id: `${ctx.gameId}:${pid}`, game_id: ctx.gameId, player_id: pid, jersey_number: p.jersey, position: ctx.position(p), deleted: 0 };
  });
  return { game, roster, events, timed };
}

/** Bezeichnet die eigene Seite anhand des Mannschaftsnamens (null, wenn nicht eindeutig). */
export function guessSide(r: ParsedReport, teamNames: (string | null | undefined)[]): Side | null {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const names = teamNames.filter((s): s is string => !!s && s.trim().length > 2).map(norm);
  const hit = (team: string) => names.some((n) => norm(team) === n || norm(team).includes(n) || n.includes(norm(team)));
  const h = hit(r.home), a = hit(r.away);
  return h && !a ? 'home' : a && !h ? 'away' : null;
}
