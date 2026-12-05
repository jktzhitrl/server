// Statistik-Engine. Reine Funktionen ohne Seiteneffekte – identisch im Client und in den Tests.
//
// Definitionen (siehe docs/STATISTIK.md):
//  - Wurfversuche = Tore + Fehlwürfe (alle Situationen: Feld, Tempogegenstoß, 7m)
//  - Feldwürfe = Feld + Tempogegenstoß (ohne 7m)
//  - Fehlwürfe = Feld/TG-Fehlwürfe (ohne vergebene 7m, die separat gezählt werden)
//  - Technische Fehler = Ballverluste der Art "technischer Fehler", Schritte, Stürmerfoul, Doppeldribbling
//  - Ballverluste = alle Ballverluste (technische Fehler + Fehlpass + Fangfehler + sonstige)
//  - Erfolgreiche Abwehraktionen gesamt = Ballgewinne (inkl. abgefangene Pässe) + Blocks + sonstige Abwehraktionen
//  - Strafminuten = 2 × Anzahl 2-Minuten-Strafen
//  - Paradequote = Paraden / (Paraden + zugeordnete Gegentore) × 100
//    (Gegentore ohne zugeordneten Torhüter fließen nicht in die Paradequote ein)
//  - Quoten werden immer aus Summen berechnet (nie als Durchschnitt von Einzelquoten).
//  - Ereignisse aus Spielberichten (detail 'report') zählen als Tore bzw. 7m, aber nicht in Wurf- und
//    Feldwurfquote: dort sind keine Fehlwürfe aus dem Feld erfasst. Die 7m-Quote ist vollständig.

import type { Game, GameEvent, RosterEntry, ClockState, Player } from './types.ts';

export interface StatLine {
  goals: number;
  goals_field: number;
  goals_7m: number;
  goals_fb: number;
  goals_noshot: number; // Feldtore aus Spielberichten (ohne erfasste Fehlwürfe) – nicht in Wurfquoten
  report_7m: number; // 7m-Versuche aus Spielberichten – nur in der 7m-Quote, nicht in der Wurfquote
  report_7m_goals: number;
  misses_field: number; // inkl. Detailarten
  misses_7m: number;
  misses_fb: number;
  miss_saved: number;
  miss_blocked: number;
  miss_post: number;
  miss_wide: number;
  assists: number;
  turnovers: number;
  tf_tech: number;
  tf_pass: number;
  tf_catch: number;
  tf_steps: number;
  tf_foul: number;
  tf_dribble: number;
  tf_other: number;
  drawn_7m: number;
  drawn_2min: number;
  steals: number;
  interceptions: number;
  blocks: number;
  def_actions: number;
  caused_7m: number;
  yellow: number;
  two_min: number;
  red: number;
  blue: number;
  gk_saves: number;
  gk_saves_field: number;
  gk_saves_7m: number;
  gk_saves_fb: number;
  gk_conceded: number; // einem Torhüter zugeordnet
  gk_conceded_field: number;
  gk_conceded_7m: number;
  gk_conceded_fb: number;
  conceded_unassigned: number; // Gegentore ohne Torhüter
}

export const emptyLine = (): StatLine => ({
  goals: 0,
  goals_field: 0,
  goals_7m: 0,
  goals_fb: 0,
  goals_noshot: 0,
  report_7m: 0,
  report_7m_goals: 0,
  misses_field: 0,
  misses_7m: 0,
  misses_fb: 0,
  miss_saved: 0,
  miss_blocked: 0,
  miss_post: 0,
  miss_wide: 0,
  assists: 0,
  turnovers: 0,
  tf_tech: 0,
  tf_pass: 0,
  tf_catch: 0,
  tf_steps: 0,
  tf_foul: 0,
  tf_dribble: 0,
  tf_other: 0,
  drawn_7m: 0,
  drawn_2min: 0,
  steals: 0,
  interceptions: 0,
  blocks: 0,
  def_actions: 0,
  caused_7m: 0,
  yellow: 0,
  two_min: 0,
  red: 0,
  blue: 0,
  gk_saves: 0,
  gk_saves_field: 0,
  gk_saves_7m: 0,
  gk_saves_fb: 0,
  gk_conceded: 0,
  gk_conceded_field: 0,
  gk_conceded_7m: 0,
  gk_conceded_fb: 0,
  conceded_unassigned: 0,
});

type EvLike = Pick<GameEvent, 'type' | 'situation' | 'detail' | 'player_id'> & { deleted?: 0 | 1 };

/** Fügt EIN Ereignis zu einer Zeile hinzu. Jedes Ereignis erhöht genau einen Basiszähler (+ ggf. Unterart). */
export function addEvent(l: StatLine, e: EvLike): StatLine {
  if (e.deleted) return l;
  const sit = e.situation ?? 'field';
  switch (e.type) {
    case 'goal':
      l.goals++;
      if (sit === '7m') l.goals_7m++;
      else if (sit === 'fb') l.goals_fb++;
      else l.goals_field++;
      if (e.detail === 'report') {
        if (sit === '7m') {
          l.report_7m++;
          l.report_7m_goals++;
        } else l.goals_noshot++;
      }
      break;
    case 'miss':
      if (sit === '7m') {
        l.misses_7m++;
        if (e.detail === 'report') l.report_7m++;
      } else if (sit === 'fb') l.misses_fb++;
      else l.misses_field++;
      if (e.detail === 'saved') l.miss_saved++;
      else if (e.detail === 'blocked') l.miss_blocked++;
      else if (e.detail === 'post') l.miss_post++;
      else if (e.detail === 'wide') l.miss_wide++;
      break;
    case 'assist':
      l.assists++;
      break;
    case 'turnover':
      l.turnovers++;
      switch (e.detail) {
        case 'pass': l.tf_pass++; break;
        case 'catch': l.tf_catch++; break;
        case 'steps': l.tf_steps++; break;
        case 'offensive_foul': l.tf_foul++; break;
        case 'double_dribble': l.tf_dribble++; break;
        case 'other': l.tf_other++; break;
        default: l.tf_tech++;
      }
      break;
    case 'drawn_7m': l.drawn_7m++; break;
    case 'drawn_2min': l.drawn_2min++; break;
    case 'steal':
      l.steals++;
      if (e.detail === 'interception') l.interceptions++;
      break;
    case 'block': l.blocks++; break;
    case 'def_action': l.def_actions++; break;
    case 'caused_7m': l.caused_7m++; break;
    case 'yellow': l.yellow++; break;
    case 'two_min': l.two_min++; break;
    case 'red': l.red++; break;
    case 'blue': l.blue++; break;
    case 'gk_save':
      l.gk_saves++;
      if (sit === '7m') l.gk_saves_7m++;
      else if (sit === 'fb') l.gk_saves_fb++;
      else l.gk_saves_field++;
      break;
    case 'gk_conceded':
      if (!e.player_id) {
        l.conceded_unassigned++;
        break;
      }
      l.gk_conceded++;
      if (sit === '7m') l.gk_conceded_7m++;
      else if (sit === 'fb') l.gk_conceded_fb++;
      else l.gk_conceded_field++;
      break;
  }
  return l;
}

export function lineFromEvents(events: EvLike[]): StatLine {
  const l = emptyLine();
  for (const e of events) addEvent(l, e);
  return l;
}

export function sumLines(lines: StatLine[]): StatLine {
  const out = emptyLine();
  for (const l of lines) for (const k of Object.keys(out) as (keyof StatLine)[]) out[k] += l[k];
  return out;
}

/** Prozentwert oder null, wenn keine Versuche vorliegen (Anzeige dann "–"). */
export const rate = (n: number, d: number): number | null => (d > 0 ? (n / d) * 100 : null);
export const perGame = (n: number, games: number): number | null => (games > 0 ? n / games : null);

export interface Derived {
  shots: number;
  shots_field: number; // Feld + TG
  shots_7m: number;
  shots_fb: number;
  misses: number; // Feld/TG-Fehlwürfe
  goals_field_all: number; // Feld + TG
  goals_field_shot: number; // Feldtore, die in die Feldwurfquote eingehen
  goals_shot: number; // Tore, die in die Wurfquote eingehen (ohne Feldtore aus Spielberichten)
  shot_pct: number | null;
  field_pct: number | null;
  sevenm_pct: number | null;
  fb_pct: number | null;
  tech_faults: number;
  goal_involvements: number;
  def_total: number;
  penalty_min: number;
  gk_faced: number;
  save_pct: number | null;
  save_pct_7m: number | null;
  save_pct_fb: number | null;
  gk_faced_7m: number;
  gk_faced_fb: number;
}

export function derive(l: StatLine): Derived {
  const shots_7m = l.goals_7m + l.misses_7m;
  const shots_fb = l.goals_fb + l.misses_fb;
  const goals_field_all = l.goals_field + l.goals_fb;
  // Feldtore aus Spielberichten zählen als Tore, aber nicht als Würfe (Fehlwürfe sind dort nicht erfasst)
  const shots_field = goals_field_all - l.goals_noshot + l.misses_field + l.misses_fb;
  // Wurfquote nur aus live erfassten Würfen: Spielberichte enthalten keine Fehlwürfe aus dem Feld
  const shots = shots_field + shots_7m - l.report_7m;
  const gk_faced = l.gk_saves + l.gk_conceded;
  const gk_faced_7m = l.gk_saves_7m + l.gk_conceded_7m;
  const gk_faced_fb = l.gk_saves_fb + l.gk_conceded_fb;
  return {
    shots,
    shots_field,
    shots_7m,
    shots_fb,
    misses: l.misses_field + l.misses_fb,
    goals_field_all,
    goals_field_shot: goals_field_all - l.goals_noshot,
    goals_shot: l.goals - l.goals_noshot - l.report_7m_goals,
    shot_pct: rate(l.goals - l.goals_noshot - l.report_7m_goals, shots),
    field_pct: rate(goals_field_all - l.goals_noshot, shots_field),
    sevenm_pct: rate(l.goals_7m, shots_7m),
    fb_pct: rate(l.goals_fb, shots_fb),
    tech_faults: l.tf_tech + l.tf_steps + l.tf_foul + l.tf_dribble,
    goal_involvements: l.goals + l.assists,
    def_total: l.steals + l.blocks + l.def_actions,
    penalty_min: l.two_min * 2,
    gk_faced,
    save_pct: rate(l.gk_saves, gk_faced),
    save_pct_7m: rate(l.gk_saves_7m, gk_faced_7m),
    save_pct_fb: rate(l.gk_saves_fb, gk_faced_fb),
    gk_faced_7m,
    gk_faced_fb,
  };
}

// ---------------------------------------------------------------------------
// Spiel, Uhr, Spielstand
// ---------------------------------------------------------------------------

export const active = <T extends { deleted?: 0 | 1 }>(rows: T[]): T[] => rows.filter((r) => !r.deleted);

export function periodLengthS(game: Pick<Game, 'periods' | 'period_minutes' | 'extra_minutes'>, period: number): number {
  return (period <= game.periods ? game.period_minutes : game.extra_minutes || 5) * 60;
}

/** Spielzeit (Sekunden) zu Beginn einer Halbzeit. */
export function periodStartS(game: Pick<Game, 'periods' | 'period_minutes' | 'extra_minutes'>, period: number): number {
  let s = 0;
  for (let p = 1; p < period; p++) s += periodLengthS(game, p);
  return s;
}

export const regularLengthS = (game: Pick<Game, 'periods' | 'period_minutes'>) => game.periods * game.period_minutes * 60;

export const defaultClock = (): ClockState => ({ period: 1, phase: 'pre', elapsed_ms: 0, running_since: null });

export function parseClock(game: Pick<Game, 'clock'>): ClockState {
  if (!game.clock) return defaultClock();
  try {
    const c = JSON.parse(game.clock) as ClockState;
    return { ...defaultClock(), ...c };
  } catch {
    return defaultClock();
  }
}

export function clockElapsedMs(c: ClockState, now = Date.now()): number {
  return c.elapsed_ms + (c.phase === 'running' && c.running_since ? Math.max(0, now - c.running_since) : 0);
}

/**
 * Ohne angehaltene Uhr läuft die Zeit einer Halbzeit von deren Start bis zum Halbzeit-/Schlusspfiff durch
 * (inkl. Auszeiten und Unterbrechungen). Beim Pfiff werden die Zeiten der in dieser Halbzeit live erfassten
 * Aktionen gleichmäßig auf die reguläre Halbzeitlänge umgerechnet, damit Spielabschnitte und Verlauf passen.
 * Nachträglich mit eigener Zeit erfasste Aktionen (außerhalb des Zeitraums) bleiben unverändert.
 */
export function rescalePeriodEvents<E extends GameEvent>(game: Game, c: ClockState, events: E[], now = Date.now()): E[] {
  if (!c.running_since) return [];
  const start = periodStartS(game, c.period);
  const plen = periodLengthS(game, c.period);
  const from = new Date(c.running_since - c.elapsed_ms - 1000).toISOString();
  const to = new Date(now + 1000).toISOString();
  const mine = events.filter((e) => !e.deleted && e.period === c.period && e.created_at >= from && e.created_at <= to);
  if (!mine.length) return [];
  const realS = Math.max(clockElapsedMs(c, now) / 1000, ...mine.map((e) => e.time_s - start), 1);
  const f = plen / realS;
  const out: E[] = [];
  for (const e of mine) {
    const t = start + Math.min(plen, Math.max(0, Math.round((e.time_s - start) * f)));
    if (t !== e.time_s) out.push({ ...e, time_s: t });
  }
  return out;
}

/** Aktuelle Spielzeit in Sekunden (absolut ab Anpfiff). */
export function currentGameTimeS(game: Game, now = Date.now()): { period: number; time_s: number; inPeriod_s: number } {
  const c = parseClock(game);
  const inPeriod_s = Math.floor(clockElapsedMs(c, now) / 1000);
  return { period: c.period, time_s: periodStartS(game, c.period) + inPeriod_s, inPeriod_s };
}

export function gameScore(game: Pick<Game, 'score_adj_own' | 'score_adj_opp'>, events: EvLike[]): { own: number; opp: number } {
  let own = game.score_adj_own || 0;
  let opp = game.score_adj_opp || 0;
  for (const e of events) {
    if (e.deleted) continue;
    if (e.type === 'goal') own++;
    else if (e.type === 'gk_conceded') opp++;
  }
  return { own, opp };
}

export type Result = 'S' | 'U' | 'N';
export const resultOf = (s: { own: number; opp: number }): Result => (s.own > s.opp ? 'S' : s.own < s.opp ? 'N' : 'U');

// ---------------------------------------------------------------------------
// Aggregation über mehrere Spiele
// ---------------------------------------------------------------------------

export interface Indexed {
  eventsByGame: Map<string, GameEvent[]>;
  rosterByGame: Map<string, RosterEntry[]>;
}

export function indexData(events: GameEvent[], roster: RosterEntry[]): Indexed {
  const eventsByGame = new Map<string, GameEvent[]>();
  for (const e of events) {
    if (e.deleted) continue;
    let arr = eventsByGame.get(e.game_id);
    if (!arr) eventsByGame.set(e.game_id, (arr = []));
    arr.push(e);
  }
  for (const arr of eventsByGame.values()) arr.sort((a, b) => a.time_s - b.time_s || a.created_at.localeCompare(b.created_at));
  const rosterByGame = new Map<string, RosterEntry[]>();
  for (const r of roster) {
    if (r.deleted) continue;
    let arr = rosterByGame.get(r.game_id);
    if (!arr) rosterByGame.set(r.game_id, (arr = []));
    arr.push(r);
  }
  return { eventsByGame, rosterByGame };
}

export interface TeamStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  win_pct: number | null;
  goals_for: number;
  goals_against: number;
  diff: number;
  avg_for: number | null;
  avg_against: number | null;
  line: StatLine;
  d: Derived;
  team_save_pct: number | null;
  form: { game: Game; own: number; opp: number; result: Result }[]; // chronologisch, letzte 5
  perGame: { game: Game; own: number; opp: number; result: Result; line: StatLine; d: Derived }[];
}

/** Spiele chronologisch sortieren (älteste zuerst). */
export const sortGames = <T extends Pick<Game, 'kickoff'>>(games: T[]): T[] => [...games].sort((a, b) => a.kickoff.localeCompare(b.kickoff));

/**
 * Mannschaftsstatistik. `eventFilter` erlaubt z. B. nur die 1. Halbzeit auszuwerten.
 * Spielstand-Korrekturen fließen nur bei ungefilterter Auswertung in das Ergebnis ein.
 */
export function computeTeamStats(games: Game[], idx: Indexed, eventFilter?: (e: GameEvent, g: Game) => boolean): TeamStats {
  const perGameRows: TeamStats['perGame'] = [];
  let wins = 0, draws = 0, losses = 0, gf = 0, ga = 0;
  for (const g of sortGames(games)) {
    let evs = idx.eventsByGame.get(g.id) ?? [];
    if (eventFilter) evs = evs.filter((e) => eventFilter(e, g));
    const score = gameScore(eventFilter ? { score_adj_own: 0, score_adj_opp: 0 } : g, evs);
    const r = resultOf(score);
    if (r === 'S') wins++;
    else if (r === 'U') draws++;
    else losses++;
    gf += score.own;
    ga += score.opp;
    const line = lineFromEvents(evs);
    perGameRows.push({ game: g, own: score.own, opp: score.opp, result: r, line, d: derive(line) });
  }
  const line = sumLines(perGameRows.map((p) => p.line));
  const d = derive(line);
  const n = perGameRows.length;
  return {
    games: n,
    wins,
    draws,
    losses,
    win_pct: rate(wins, n),
    goals_for: gf,
    goals_against: ga,
    diff: gf - ga,
    avg_for: perGame(gf, n),
    avg_against: perGame(ga, n),
    line,
    d,
    team_save_pct: d.save_pct,
    form: perGameRows.slice(-5).map(({ game, own, opp, result }) => ({ game, own, opp, result })),
    perGame: perGameRows,
  };
}

export interface PlayerStats {
  player_id: string;
  roster_games: number; // Spiele mit Kaderzugehörigkeit (kein Einsatznachweis!)
  line: StatLine;
  d: Derived;
  perGame: { game: Game; line: StatLine; d: Derived; inRoster: boolean }[];
}

/**
 * Spielerstatistiken über eine Menge von Spielen.
 * Kaderspiele = Spiele, in denen der Spieler im Spielkader stand (oder – falls versehentlich nicht im
 * Kader erfasst – mindestens eine Aktion hat). "Pro Spiel" bezieht sich auf Kaderspiele.
 */
export function computePlayerStats(games: Game[], idx: Indexed, eventFilter?: (e: GameEvent, g: Game) => boolean): Map<string, PlayerStats> {
  const map = new Map<string, PlayerStats>();
  const get = (pid: string) => {
    let s = map.get(pid);
    if (!s) map.set(pid, (s = { player_id: pid, roster_games: 0, line: emptyLine(), d: derive(emptyLine()), perGame: [] }));
    return s;
  };
  for (const g of sortGames(games)) {
    const roster = idx.rosterByGame.get(g.id) ?? [];
    const lines = new Map<string, StatLine>();
    for (const r of roster) lines.set(r.player_id, emptyLine());
    for (const e of idx.eventsByGame.get(g.id) ?? []) {
      if (!e.player_id) continue;
      if (eventFilter && !eventFilter(e, g)) continue;
      let l = lines.get(e.player_id);
      if (!l) lines.set(e.player_id, (l = emptyLine()));
      addEvent(l, e);
    }
    const rosterIds = new Set(roster.map((r) => r.player_id));
    for (const [pid, l] of lines) {
      const s = get(pid);
      s.roster_games++;
      s.perGame.push({ game: g, line: l, d: derive(l), inRoster: rosterIds.has(pid) });
    }
  }
  for (const s of map.values()) {
    s.line = sumLines(s.perGame.map((p) => p.line));
    s.d = derive(s.line);
  }
  return map;
}

/** Durchschnitt aller Spieler einer Position (Summen / Summe der Kaderspiele; Quoten aus Summen). */
export function positionAverage(stats: Map<string, PlayerStats>, players: Player[], position: string): { line: StatLine; d: Derived; roster_games: number; players: number } {
  const ids = new Set(players.filter((p) => p.position === position).map((p) => p.id));
  const rows = [...stats.values()].filter((s) => ids.has(s.player_id));
  const line = sumLines(rows.map((r) => r.line));
  return { line, d: derive(line), roster_games: rows.reduce((a, r) => a + r.roster_games, 0), players: rows.length };
}

export interface Bests {
  goals: { value: number; game?: Game };
  assists: { value: number; game?: Game };
  involvements: { value: number; game?: Game };
  steals: { value: number; game?: Game };
  saves: { value: number; game?: Game };
  shot_pct: { value: number | null; shots: number; game?: Game }; // min. 5 Würfe
  save_pct: { value: number | null; faced: number; game?: Game }; // min. 10 Würfe aufs Tor
}

export function personalBests(ps: PlayerStats): Bests {
  const b: Bests = {
    goals: { value: 0 },
    assists: { value: 0 },
    involvements: { value: 0 },
    steals: { value: 0 },
    saves: { value: 0 },
    shot_pct: { value: null, shots: 0 },
    save_pct: { value: null, faced: 0 },
  };
  for (const pg of ps.perGame) {
    const { line: l, d, game } = pg;
    if (l.goals > b.goals.value) b.goals = { value: l.goals, game };
    if (l.assists > b.assists.value) b.assists = { value: l.assists, game };
    if (d.goal_involvements > b.involvements.value) b.involvements = { value: d.goal_involvements, game };
    if (l.steals > b.steals.value) b.steals = { value: l.steals, game };
    if (l.gk_saves > b.saves.value) b.saves = { value: l.gk_saves, game };
    if (d.shots >= 5 && d.shot_pct !== null && (b.shot_pct.value === null || d.shot_pct > b.shot_pct.value)) b.shot_pct = { value: d.shot_pct, shots: d.shots, game };
    if (d.gk_faced >= 10 && d.save_pct !== null && (b.save_pct.value === null || d.save_pct > b.save_pct.value)) b.save_pct = { value: d.save_pct, faced: d.gk_faced, game };
  }
  return b;
}
