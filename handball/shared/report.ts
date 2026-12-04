// Spielbericht und regelbasierte Spielzusammenfassung (keine KI – jede Aussage folgt aus Zählungen).

import type { Game, GameEvent, Player, RosterEntry } from './types.ts';
import { derive, forTimeSlice, gameScore, lineFromEvents, periodLengthS, periodStartS, rate, regularLengthS, type Derived, type StatLine } from './stats.ts';
import { fmtPct, fmtTime, playerName } from './format.ts';

export interface ProgressPoint {
  time_s: number;
  period: number;
  own: number;
  opp: number;
  team: 'own' | 'opp';
  player_id: string | null;
  event_id: string;
}

export interface Segment {
  label: string;
  period: number;
  from_s: number;
  to_s: number;
  goals: number;
  conceded: number;
  line: StatLine;
  d: Derived;
}

export interface GameReport {
  score: { own: number; opp: number };
  halftime: { own: number; opp: number } | null;
  progression: ProgressPoint[];
  biggestLead: { diff: number; time_s: number } | null;
  biggestDeficit: { diff: number; time_s: number } | null;
  longestRunOwn: { count: number; from_s: number; to_s: number } | null;
  longestRunOpp: { count: number; from_s: number; to_s: number } | null;
  segments: Segment[];
  last5: { own: number; opp: number; from_s: number };
  line: StatLine;
  d: Derived;
  periods: { period: number; line: StatLine; d: Derived; own: number; opp: number }[];
  playerRows: { player: Player | undefined; player_id: string; jersey: number | null; position: string; line: StatLine; d: Derived; inRoster: boolean }[];
  summary: string[];
  maxPeriod: number;
}

export function buildSegments(game: Game, maxPeriod: number): { period: number; from_s: number; to_s: number; label: string }[] {
  const segs: { period: number; from_s: number; to_s: number; label: string }[] = [];
  for (let p = 1; p <= Math.max(game.periods, maxPeriod); p++) {
    const start = periodStartS(game, p);
    const len = periodLengthS(game, p);
    const parts = p <= game.periods ? 3 : 1;
    for (let i = 0; i < parts; i++) {
      const from = start + (len * i) / parts;
      const to = start + (len * (i + 1)) / parts;
      const m = (s: number) => {
        const v = s / 60;
        return Number.isInteger(v) ? String(v) : v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
      };
      segs.push({ period: p, from_s: from, to_s: to, label: `${m(from)}–${m(to)}${p > game.periods ? ' (Verl.)' : ''}` });
    }
  }
  return segs;
}

function segmentIndex(game: Game, segs: ReturnType<typeof buildSegments>, e: GameEvent): number {
  // Zuordnung über die gespeicherte Halbzeit; Nachspielzeit fällt in den letzten Abschnitt der Halbzeit.
  const inPeriod = segs.map((s, i) => ({ s, i })).filter((x) => x.s.period === e.period);
  if (inPeriod.length === 0) return segs.length - 1;
  for (const { s, i } of inPeriod) if (e.time_s < s.to_s) return i;
  return inPeriod[inPeriod.length - 1].i;
}

export interface ReportContext {
  seasonAvgTurnovers?: number | null; // Durchschnitt Ballverluste/Spiel der Saison zum Vergleich
}

export function buildGameReport(game: Game, eventsAll: GameEvent[], roster: RosterEntry[], players: Player[], ctx: ReportContext = {}): GameReport {
  const events = eventsAll.filter((e) => !e.deleted && e.game_id === game.id).sort((a, b) => a.time_s - b.time_s || a.created_at.localeCompare(b.created_at));
  const playerById = new Map(players.map((p) => [p.id, p]));
  const score = gameScore(game, events);
  const maxPeriod = events.reduce((m, e) => Math.max(m, e.period), game.periods);

  // Spielverlauf
  const progression: ProgressPoint[] = [];
  let own = 0, opp = 0;
  let biggestLead: GameReport['biggestLead'] = null;
  let biggestDeficit: GameReport['biggestDeficit'] = null;
  let runTeam: 'own' | 'opp' | null = null, runCount = 0, runFrom = 0;
  let longestRunOwn: GameReport['longestRunOwn'] = null;
  let longestRunOpp: GameReport['longestRunOpp'] = null;
  for (const e of events) {
    if (e.type !== 'goal' && e.type !== 'gk_conceded') continue;
    const team = e.type === 'goal' ? 'own' : 'opp';
    if (team === 'own') own++;
    else opp++;
    progression.push({ time_s: e.time_s, period: e.period, own, opp, team, player_id: e.player_id, event_id: e.id });
    const diff = own - opp;
    if (diff > 0 && (!biggestLead || diff > biggestLead.diff)) biggestLead = { diff, time_s: e.time_s };
    if (diff < 0 && (!biggestDeficit || -diff > biggestDeficit.diff)) biggestDeficit = { diff: -diff, time_s: e.time_s };
    if (team === runTeam) runCount++;
    else {
      runTeam = team;
      runCount = 1;
      runFrom = e.time_s;
    }
    const run = { count: runCount, from_s: runFrom, to_s: e.time_s };
    if (team === 'own' && (!longestRunOwn || runCount > longestRunOwn.count)) longestRunOwn = run;
    if (team === 'opp' && (!longestRunOpp || runCount > longestRunOpp.count)) longestRunOpp = run;
  }

  const halftime = game.periods >= 2 ? gameScore({ score_adj_own: 0, score_adj_opp: 0 }, events.filter((e) => e.period <= Math.floor(game.periods / 2))) : null;

  // Abschnitte
  const segDefs = buildSegments(game, maxPeriod);
  const segEvents: GameEvent[][] = segDefs.map(() => []);
  for (const e of events) if (e.period > 0) segEvents[segmentIndex(game, segDefs, e)].push(e); // period 0: Zeitpunkt unbekannt
  const segments: Segment[] = segDefs.map((s, i) => {
    const line = lineFromEvents(segEvents[i].map(forTimeSlice));
    return { ...s, goals: line.goals, conceded: line.gk_conceded + line.conceded_unassigned, line, d: derive(line) };
  });

  const regEnd = regularLengthS(game);
  const last5From = regEnd - 5 * 60;
  const last5Ev = events.filter((e) => e.period === game.periods && e.time_s >= last5From);
  const last5 = { ...gameScore({ score_adj_own: 0, score_adj_opp: 0 }, last5Ev), from_s: last5From };

  const line = lineFromEvents(events);
  const d = derive(line);
  const periods = Array.from({ length: maxPeriod }, (_, i) => {
    const pe = events.filter((e) => e.period === i + 1);
    const l = lineFromEvents(pe.map(forTimeSlice));
    const s = gameScore({ score_adj_own: 0, score_adj_opp: 0 }, pe);
    return { period: i + 1, line: l, d: derive(l), own: s.own, opp: s.opp };
  });

  // Spielertabelle
  const rosterMap = new Map(roster.filter((r) => !r.deleted && r.game_id === game.id).map((r) => [r.player_id, r]));
  const ids = new Set<string>([...rosterMap.keys(), ...events.filter((e) => e.player_id).map((e) => e.player_id!)]);
  const playerRows = [...ids].map((pid) => {
    const l = lineFromEvents(events.filter((e) => e.player_id === pid));
    const r = rosterMap.get(pid);
    const p = playerById.get(pid);
    return { player: p, player_id: pid, jersey: r?.jersey_number ?? p?.jersey_number ?? null, position: r?.position ?? p?.position ?? '', line: l, d: derive(l), inRoster: !!r };
  });
  playerRows.sort((a, b) => (a.position === 'TW' ? 0 : 1) - (b.position === 'TW' ? 0 : 1) || (a.jersey ?? 999) - (b.jersey ?? 999));

  const report: GameReport = {
    score,
    halftime,
    progression,
    biggestLead,
    biggestDeficit,
    longestRunOwn,
    longestRunOpp,
    segments,
    last5,
    line,
    d,
    periods,
    playerRows,
    summary: [],
    maxPeriod,
  };
  report.summary = buildSummary(game, report, ctx);
  return report;
}

export function buildSummary(game: Game, r: GameReport, ctx: ReportContext = {}): string[] {
  const out: string[] = [];
  const name = (pid: string) => playerName(r.playerRows.find((p) => p.player_id === pid)?.player);

  if (r.d.shots === 0 && r.line.gk_saves === 0 && r.progression.length === 0) return ['Für dieses Spiel wurden noch keine Aktionen erfasst.'];

  const res = r.score.own > r.score.opp ? 'Sieg' : r.score.own < r.score.opp ? 'Niederlage' : 'Unentschieden';
  const fromReport = r.line.goals_noshot > 0 && r.line.misses_field + r.line.misses_fb === 0;
  out.push(
    `${res} mit ${r.score.own}:${r.score.opp}${r.halftime ? ` (Halbzeit ${r.halftime.own}:${r.halftime.opp})` : ''}. ` +
      (fromReport
        ? 'Aus dem Spielbericht übernommen: Fehlwürfe aus dem Feld sind nicht erfasst, daher keine Wurfquote.'
        : `Mannschaftswurfquote ${fmtPct(r.d.shot_pct)} bei ${r.d.shots} Würfen.`),
  );

  // Beste / schwächste Wurfphase (mind. 3 Würfe im Abschnitt)
  const segs = r.segments.filter((s) => s.d.shots >= 3 && s.d.shot_pct !== null);
  if (segs.length >= 2) {
    const best = segs.reduce((a, b) => (b.d.shot_pct! > a.d.shot_pct! ? b : a));
    const worst = segs.reduce((a, b) => (b.d.shot_pct! < a.d.shot_pct! ? b : a));
    if (best !== worst) {
      out.push(`Beste Wurfphase: Minute ${best.label} mit ${fmtPct(best.d.shot_pct)} (${best.d.goals_shot}/${best.d.shots}).`);
      out.push(`Schwächste Wurfphase: Minute ${worst.label} mit ${fmtPct(worst.d.shot_pct)} (${worst.d.goals_shot}/${worst.d.shots}).`);
    }
  }

  // Meiste Torbeteiligungen
  const top = [...r.playerRows].filter((p) => p.d.goal_involvements > 0).sort((a, b) => b.d.goal_involvements - a.d.goal_involvements || b.line.goals - a.line.goals);
  if (top.length) {
    const t = top[0];
    const ties = top.filter((p) => p.d.goal_involvements === t.d.goal_involvements);
    if (ties.length === 1) out.push(`Meiste Torbeteiligungen: ${name(t.player_id)} mit ${t.d.goal_involvements} (${t.line.goals} Tore, ${t.line.assists} Assists).`);
    else out.push(`Meiste Torbeteiligungen (je ${t.d.goal_involvements}): ${ties.map((p) => name(p.player_id)).join(', ')}.`);
  }

  // Ballverluste
  const to = r.line.turnovers;
  const avg = ctx.seasonAvgTurnovers ?? null;
  if (avg !== null && avg > 0 && to >= 5 && to >= avg * 1.25) out.push(`Auffällig viele Ballverluste: ${to} (Saisondurchschnitt ${avg.toLocaleString('de-DE', { maximumFractionDigits: 1 })}).`);
  else if (avg !== null && avg > 0 && to <= avg * 0.75 && avg >= 4) out.push(`Wenige Ballverluste: ${to} (Saisondurchschnitt ${avg.toLocaleString('de-DE', { maximumFractionDigits: 1 })}).`);
  else if (avg === null && to >= 12) out.push(`Auffällig viele Ballverluste: ${to}.`);
  const tfPlayers = r.playerRows.filter((p) => p.line.turnovers >= 4).sort((a, b) => b.line.turnovers - a.line.turnovers);
  for (const p of tfPlayers.slice(0, 2)) out.push(`${name(p.player_id)} hatte ${p.line.turnovers} Ballverluste (davon ${p.d.tech_faults} ${p.d.tech_faults === 1 ? "technischer Fehler" : "technische Fehler"}).`);

  // Torhüter
  for (const gk of r.playerRows.filter((p) => p.d.gk_faced >= 8)) {
    if (gk.d.save_pct! >= 35) out.push(`Starke Torhüterleistung: ${name(gk.player_id)} mit ${gk.line.gk_saves} Paraden und ${fmtPct(gk.d.save_pct)} Paradequote (${gk.line.gk_saves}/${gk.d.gk_faced}).`);
    else if (gk.d.save_pct! < 20 && gk.d.gk_faced >= 12) out.push(`Schwache Paradequote bei ${name(gk.player_id)}: ${fmtPct(gk.d.save_pct)} (${gk.line.gk_saves}/${gk.d.gk_faced}).`);
  }

  // Halbzeitvergleich Wurfquote
  if (r.periods.length >= 2) {
    const [h1, h2] = r.periods;
    if (h1.d.shots >= 5 && h2.d.shots >= 5) {
      const delta = h2.d.shot_pct! - h1.d.shot_pct!;
      if (Math.abs(delta) >= 10)
        out.push(`Wurfquote ${delta > 0 ? 'gesteigert' : 'gesunken'}: 1. Halbzeit ${fmtPct(h1.d.shot_pct)} (${h1.d.goals_shot}/${h1.d.shots}), 2. Halbzeit ${fmtPct(h2.d.shot_pct)} (${h2.d.goals_shot}/${h2.d.shots}).`);
      else out.push(`Konstante Wurfquote: 1. Halbzeit ${fmtPct(h1.d.shot_pct)}, 2. Halbzeit ${fmtPct(h2.d.shot_pct)}.`);
    }
  }

  // Siebenmeter
  if (r.d.shots_7m >= 3) out.push(`Siebenmeter: ${r.line.goals_7m} von ${r.d.shots_7m} verwandelt (${fmtPct(r.d.sevenm_pct)}).`);

  // Führung / Rückstand / Serien
  if (r.biggestLead && r.biggestLead.diff >= 3) out.push(`Größte Führung: ${r.biggestLead.diff} Tore (${fmtTime(r.biggestLead.time_s)}).`);
  if (r.biggestDeficit && r.biggestDeficit.diff >= 3) out.push(`Größter Rückstand: ${r.biggestDeficit.diff} Tore (${fmtTime(r.biggestDeficit.time_s)}).`);
  if (r.longestRunOwn && r.longestRunOwn.count >= 4) out.push(`Längste eigene Torserie: ${r.longestRunOwn.count} Tore in Folge (${fmtTime(r.longestRunOwn.from_s)}–${fmtTime(r.longestRunOwn.to_s)}).`);
  if (r.longestRunOpp && r.longestRunOpp.count >= 4) out.push(`Längste gegnerische Serie: ${r.longestRunOpp.count} Tore in Folge (${fmtTime(r.longestRunOpp.from_s)}–${fmtTime(r.longestRunOpp.to_s)}).`);

  // Schlussphase
  const l5 = r.last5;
  if (l5.own + l5.opp > 0) out.push(`Letzte fünf Minuten: ${l5.own}:${l5.opp} Tore.`);

  // Disziplin
  if (r.line.two_min >= 4) out.push(`Viele Zeitstrafen: ${r.line.two_min} × 2 Minuten (${r.line.two_min * 2} Strafminuten).`);
  if (r.line.red > 0) out.push(`${r.line.red} Rote Karte${r.line.red > 1 ? 'n' : ''}.`);

  void rate;
  return out;
}
