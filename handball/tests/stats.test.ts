import { describe, expect, it } from 'vitest';
import { addEvent, computePlayerStats, computeTeamStats, derive, emptyLine, gameScore, indexData, lineFromEvents, rate, personalBests, positionAverage } from '../shared/stats.ts';
import { buildGameReport } from '../shared/report.ts';
import { generateDemoData, simulateGame } from '../shared/demo.ts';
import { fmtPct, fmtPctOf, fmtTime, gameMinute } from '../shared/format.ts';
import { ACTIONS, actionForEvent } from '../shared/actions.ts';
import type { Game, GameEvent } from '../shared/types.ts';

let n = 0;
const ev = (type: GameEvent['type'], player: string | null = 'p1', situation: GameEvent['situation'] = null, detail: string | null = null, time_s = 60, period = 1, game_id = 'g1'): GameEvent => ({
  id: `e${++n}`,
  game_id,
  player_id: player,
  type,
  situation,
  detail,
  period,
  time_s,
  created_at: new Date(1700000000000 + time_s * 1000).toISOString(),
  created_by: null,
  device_id: null,
  deleted: 0,
});

const game = (id = 'g1', kickoff = '2026-09-01T18:00', extra: Partial<Game> = {}): Game => ({
  id,
  season_id: 's1',
  opponent_id: 'o1',
  kickoff,
  home: 1,
  competition: 'liga',
  venue: null,
  notes: null,
  notes_public: 0,
  periods: 2,
  period_minutes: 30,
  extra_minutes: 5,
  status: 'finished',
  released: 1,
  clock: null,
  score_adj_own: 0,
  score_adj_opp: 0,
  ...extra,
});

describe('Zählregeln ohne Doppelzählung', () => {
  it('7m-Tor zählt einmal als Tor und einmal als 7m-Tor', () => {
    const l = lineFromEvents([ev('goal', 'p1', '7m')]);
    const d = derive(l);
    expect(l.goals).toBe(1);
    expect(l.goals_7m).toBe(1);
    expect(l.goals_field).toBe(0);
    expect(d.shots).toBe(1);
    expect(d.shots_7m).toBe(1);
    expect(d.shots_field).toBe(0);
  });

  it('Tempogegenstoßtor ist Feldtor und TG-Tor, aber nur ein Tor', () => {
    const l = lineFromEvents([ev('goal', 'p1', 'fb'), ev('miss', 'p1', 'fb')]);
    const d = derive(l);
    expect(l.goals).toBe(1);
    expect(d.goals_field_all).toBe(1);
    expect(d.shots_fb).toBe(2);
    expect(d.shots_field).toBe(2);
    expect(d.fb_pct).toBe(50);
    expect(d.field_pct).toBe(50);
  });

  it('Fehlwurf-Unterarten zählen nur einmal als Fehlwurf', () => {
    const l = lineFromEvents([ev('miss', 'p1', 'field', 'saved'), ev('miss', 'p1', 'field', 'post'), ev('miss', 'p1', 'field', null)]);
    const d = derive(l);
    expect(d.misses).toBe(3);
    expect(d.shots).toBe(3);
    expect(l.miss_saved).toBe(1);
    expect(l.miss_post).toBe(1);
  });

  it('Fehlerunterkategorien: Ballverluste vs. technische Fehler', () => {
    const l = lineFromEvents([ev('turnover', 'p1', null, 'tech'), ev('turnover', 'p1', null, 'steps'), ev('turnover', 'p1', null, 'pass'), ev('turnover', 'p1', null, 'catch'), ev('turnover', 'p1', null, 'offensive_foul')]);
    const d = derive(l);
    expect(l.turnovers).toBe(5);
    expect(d.tech_faults).toBe(3);
  });

  it('Spezielle Torhüterparaden zählen einmal als Parade', () => {
    const l = lineFromEvents([ev('gk_save', 'gk', '7m'), ev('gk_save', 'gk', 'fb'), ev('gk_save', 'gk', 'field'), ev('gk_conceded', 'gk', 'field')]);
    const d = derive(l);
    expect(l.gk_saves).toBe(3);
    expect(d.gk_faced).toBe(4);
    expect(d.save_pct).toBe(75);
    expect(d.save_pct_7m).toBe(100);
  });

  it('Gegentore ohne Torhüter erhöhen den Spielstand, aber nicht die Paradequote', () => {
    const evs = [ev('gk_save', 'gk'), ev('gk_conceded', null), ev('gk_conceded', 'gk')];
    const l = lineFromEvents(evs);
    expect(l.gk_conceded).toBe(1);
    expect(l.conceded_unassigned).toBe(1);
    expect(derive(l).save_pct).toBe(50);
    expect(gameScore(game(), evs)).toEqual({ own: 0, opp: 2 });
  });

  it('Abwehraktionen gesamt und Strafminuten', () => {
    const l = lineFromEvents([ev('steal'), ev('steal', 'p1', null, 'interception'), ev('block'), ev('def_action'), ev('two_min'), ev('two_min'), ev('yellow')]);
    const d = derive(l);
    expect(l.steals).toBe(2);
    expect(l.interceptions).toBe(1);
    expect(d.def_total).toBe(4);
    expect(d.penalty_min).toBe(4);
  });

  it('gelöschte Aktionen werden ignoriert', () => {
    const e = ev('goal');
    e.deleted = 1;
    expect(lineFromEvents([e]).goals).toBe(0);
    expect(gameScore(game(), [e]).own).toBe(0);
  });
});

describe('Quoten und fehlende Werte', () => {
  it('Division durch null liefert null und wird als Strich angezeigt', () => {
    expect(rate(0, 0)).toBeNull();
    expect(fmtPct(null)).toBe('–');
    expect(derive(emptyLine()).shot_pct).toBeNull();
    expect(derive(emptyLine()).save_pct).toBeNull();
    expect(fmtPctOf(0, 0)).toBe('– (0/0)');
  });

  it('Formatierung deutsch mit Versuchen', () => {
    expect(fmtPctOf(5, 8)).toBe('62,5 % (5/8)');
    expect(fmtTime(1805)).toBe('30:05');
    expect(gameMinute(0)).toBe(1);
    expect(gameMinute(59)).toBe(1);
    expect(gameMinute(60)).toBe(2);
  });

  it('Saisonquote = Summe Tore / Summe Versuche (nicht Mittel der Spielquoten)', () => {
    // Spiel 1: 1/1 = 100 %, Spiel 2: 1/9 = 11,1 % → Saison 2/10 = 20 % (Mittelwert wäre 55,6 %)
    const g1 = game('g1', '2026-09-01T18:00');
    const g2 = game('g2', '2026-09-08T18:00');
    const events = [ev('goal', 'p1', 'field', null, 10, 1, 'g1'), ev('goal', 'p1', 'field', null, 10, 1, 'g2'), ...Array.from({ length: 8 }, () => ev('miss', 'p1', 'field', null, 20, 1, 'g2'))];
    const idx = indexData(events, []);
    const ps = computePlayerStats([g1, g2], idx).get('p1')!;
    expect(ps.d.shot_pct).toBe(20);
    expect(ps.roster_games).toBe(2);
    const ts = computeTeamStats([g1, g2], idx);
    expect(ts.d.shot_pct).toBe(20);
  });
});

describe('Mannschaftswerte', () => {
  it('Siege/Niederlagen/Unentschieden, Tordifferenz und Form', () => {
    const g1 = game('g1', '2026-09-01T18:00');
    const g2 = game('g2', '2026-09-08T18:00');
    const g3 = game('g3', '2026-09-15T18:00', { score_adj_own: 1 }); // manuelle Korrektur
    const events = [ev('goal', 'p1', 'field', null, 10, 1, 'g1'), ev('gk_conceded', 'gk', 'field', null, 10, 1, 'g2'), ev('gk_conceded', null, 'field', null, 10, 1, 'g3')];
    const ts = computeTeamStats([g3, g1, g2], indexData(events, []));
    expect(ts.games).toBe(3);
    expect(ts.wins).toBe(1);
    expect(ts.losses).toBe(1);
    expect(ts.draws).toBe(1);
    expect(ts.goals_for).toBe(2);
    expect(ts.goals_against).toBe(2);
    expect(ts.form.map((f) => f.result)).toEqual(['S', 'N', 'U']);
    expect(ts.win_pct).toBeCloseTo(33.333, 2);
  });

  it('Halbzeitfilter', () => {
    const events = [ev('goal', 'p1', 'field', null, 100, 1), ev('goal', 'p1', 'field', null, 2000, 2), ev('miss', 'p1', 'field', null, 2100, 2)];
    const idx = indexData(events, []);
    const h2 = computeTeamStats([game()], idx, (e) => e.period === 2);
    expect(h2.goals_for).toBe(1);
    expect(h2.d.shots).toBe(2);
  });
});

describe('Vollständiges 60-Minuten-Spiel', () => {
  const g = game('demo-test', '2026-10-01T18:00');
  const roster = generateDemoData().roster.filter((r) => r.game_id === 'demo-g01').map((r) => ({ ...r, game_id: g.id, id: `${g.id}:${r.player_id}` }));
  const events = simulateGame(g, roster, { seed: 7 });

  it('Spielstand = Summe der Spielertore bzw. Gegentore', () => {
    const score = gameScore(g, events);
    const ps = computePlayerStats([g], indexData(events, roster));
    const playerGoals = [...ps.values()].reduce((a, s) => a + s.line.goals, 0);
    expect(playerGoals).toBe(score.own);
    const team = lineFromEvents(events);
    expect(team.gk_conceded + team.conceded_unassigned).toBe(score.opp);
    expect(score.own).toBeGreaterThan(10);
    expect(score.opp).toBeGreaterThan(10);
    expect(events.every((e) => e.time_s < 3600)).toBe(true);
    expect(events.some((e) => e.period === 2)).toBe(true);
  });

  it('Spielbericht: Verlauf, Halbzeit, Abschnitte konsistent', () => {
    const r = buildGameReport(g, events, roster, []);
    expect(r.progression.length).toBe(r.score.own + r.score.opp);
    const last = r.progression[r.progression.length - 1];
    expect([last.own, last.opp]).toEqual([r.score.own, r.score.opp]);
    expect(r.segments).toHaveLength(6);
    expect(r.segments.map((s) => s.label)).toEqual(['0–10', '10–20', '20–30', '30–40', '40–50', '50–60']);
    expect(r.segments.reduce((a, s) => a + s.goals, 0)).toBe(r.score.own);
    expect(r.segments.reduce((a, s) => a + s.conceded, 0)).toBe(r.score.opp);
    expect(r.halftime!.own + r.periods[1].own).toBe(r.score.own);
    expect(r.summary.length).toBeGreaterThan(2);
    const pl = r.playerRows.reduce((a, p) => a + p.line.goals, 0);
    expect(pl).toBe(r.score.own);
  });

  it('Größte Führung, Torserie werden aus dem Verlauf berechnet', () => {
    const evs = [ev('goal', 'p1', 'field', null, 60), ev('goal', 'p1', 'field', null, 120), ev('goal', 'p1', 'field', null, 180), ev('gk_conceded', 'gk', 'field', null, 240), ev('gk_conceded', 'gk', 'field', null, 300), ev('gk_conceded', 'gk', 'field', null, 360), ev('gk_conceded', 'gk', 'field', null, 420), ev('gk_conceded', 'gk', 'field', null, 1900, 2)];
    const r = buildGameReport(game(), evs, [], []);
    expect(r.biggestLead).toEqual({ diff: 3, time_s: 180 });
    expect(r.biggestDeficit).toEqual({ diff: 2, time_s: 1900 });
    expect(r.longestRunOwn!.count).toBe(3);
    expect(r.longestRunOpp!.count).toBe(5);
    expect(r.halftime).toEqual({ own: 3, opp: 4 });
    expect(r.last5).toEqual({ own: 0, opp: 0, from_s: 3300 });
  });

  it('Abweichende Spielzeit (2×25) passt Abschnitte an, Nachspielzeit fällt in letzten Abschnitt', () => {
    const g25 = game('g1', '2026-09-01T18:00', { period_minutes: 25 });
    const evs = [ev('goal', 'p1', 'field', null, 1520, 1)]; // 25:20 noch in HZ 1 erfasst
    const r = buildGameReport(g25, evs, [], []);
    expect(r.segments.map((s) => s.label)).toEqual(['0–8,3', '8,3–16,7', '16,7–25', '25–33,3', '33,3–41,7', '41,7–50']);
    expect(r.segments[2].goals).toBe(1);
  });
});

describe('Spielerauswertungen', () => {
  const demo = generateDemoData(new Date('2026-10-01T00:00:00Z'));
  const idx = indexData(demo.event, demo.roster);
  const finished = demo.game.filter((g) => g.status === 'finished');
  const stats = computePlayerStats(finished, idx);

  it('Kaderspiele werden gezählt, Summe aller Spieler = Mannschaft', () => {
    const team = computeTeamStats(finished, idx);
    const sumGoals = [...stats.values()].reduce((a, s) => a + s.line.goals, 0);
    expect(sumGoals).toBe(team.line.goals);
    expect(stats.get('demo-p1')!.roster_games).toBe(10);
  });

  it('Bestleistungen und Positionsdurchschnitt', () => {
    const b = personalBests(stats.get('demo-p7')!);
    expect(b.goals.value).toBeGreaterThan(0);
    const avg = positionAverage(stats, demo.player, 'TW');
    expect(avg.players).toBe(2);
    expect(avg.d.save_pct).not.toBeNull();
  });
});

describe('Aktionskatalog', () => {
  it('jede Aktion ist eindeutig und wiederauffindbar', () => {
    const keys = new Set(ACTIONS.map((a) => a.key));
    expect(keys.size).toBe(ACTIONS.length);
    expect(actionForEvent({ type: 'goal', situation: '7m', detail: null })!.key).toBe('goal_7m');
    expect(actionForEvent({ type: 'gk_save', situation: 'fb', detail: null })!.key).toBe('gk_save_fb');
    expect(actionForEvent({ type: 'turnover', situation: null, detail: 'steps' })!.key).toBe('tf_steps');
  });
  it('addEvent ändert genau einen Basiszähler', () => {
    for (const a of ACTIONS) {
      const l = addEvent(emptyLine(), { type: a.type, situation: a.situation, detail: a.detail, player_id: 'x' });
      const base = l.goals + l.misses_field + l.misses_7m + l.misses_fb + l.assists + l.turnovers + l.drawn_7m + l.drawn_2min + l.steals + l.blocks + l.def_actions + l.caused_7m + l.yellow + l.two_min + l.red + l.blue + l.gk_saves + l.gk_conceded + l.conceded_unassigned;
      expect(base, a.key).toBe(1);
    }
  });
});

describe('rescalePeriodEvents (Live ohne angehaltene Uhr)', () => {
  it('verteilt die Zeiten einer 40 Minuten dauernden 2. Halbzeit auf 30 Minuten', async () => {
    const { rescalePeriodEvents } = await import('../shared/stats.ts');
    const g = game('g1', '2026-09-01T18:00', { status: 'live' });
    const t0 = 1700000000000;
    const at = (realS: number, extra: Partial<GameEvent> = {}): GameEvent => ({ ...ev('goal', 'p1', null, null, 1800 + realS, 2), created_at: new Date(t0 + realS * 1000).toISOString(), ...extra });
    const events = [at(0), at(1200), at(2400), at(600, { created_at: new Date(t0 - 3600_000).toISOString() }), at(300, { deleted: 1 }), { ...at(100), period: 1, time_s: 100 }];
    const clock = { period: 2, phase: 'running' as const, elapsed_ms: 0, running_since: t0 };
    const out = rescalePeriodEvents(g, clock, events, t0 + 2400_000);
    expect(out.map((e) => e.time_s)).toEqual([1800 + 900, 1800 + 1800]); // 0 bleibt 1800, 20 → 15 Min, 40 → 30 Min
  });
});
