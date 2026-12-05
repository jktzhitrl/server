import { describe, expect, it } from 'vitest';
import { buildGameReport } from '../shared/report.ts';
import { halftimeNotes } from '../shared/halftime.ts';
import { generateDemoData, simulateGame } from '../shared/demo.ts';
import type { Game, GameEvent, Player } from '../shared/types.ts';

const demo = generateDemoData();
const g = { ...demo.game.find((x) => x.id === 'demo-g01')!, id: 'ht', score_adj_own: 0, score_adj_opp: 0 } as Game;
const roster = demo.roster.filter((r) => r.game_id === 'demo-g01').map((r) => ({ ...r, game_id: g.id, id: `${g.id}:${r.player_id}` }));
const players = demo.player as Player[];

let n = 0;
const ev = (type: GameEvent['type'], player_id: string | null, time_s: number, situation: GameEvent['situation'] = 'field', detail: string | null = null): GameEvent =>
  ({ id: `x${++n}`, game_id: g.id, player_id, type, situation, detail, period: time_s < 1800 ? 1 : 2, time_s, created_at: `2026-10-01T18:${String(n).padStart(2, '0')}:00Z`, created_by: null, device_id: null, deleted: 0 }) as GameEvent;

describe('Halbzeit-Auswertung', () => {
  it('nur Ereignisse der 1. Halbzeit, Stichpunkte aus Zählungen', () => {
    const events = simulateGame(g, roster, { seed: 3 });
    const first = events.filter((e) => e.period === 1);
    const r = buildGameReport(g, first, roster, players);
    const notes = halftimeNotes(r);
    expect(notes[0].text).toBe(`Stand ${r.score.own}:${r.score.opp}${r.score.own === r.score.opp ? ' (ausgeglichen)' : ` (${r.score.own > r.score.opp ? 'Führung' : 'Rückstand'} ${Math.abs(r.score.own - r.score.opp)})`}.`);
    expect(notes.some((x) => x.text.startsWith('Wurfquote'))).toBe(true);
    expect(r.periods.find((p) => p.period === 2)?.line.goals ?? 0).toBe(0);
  });

  it('warnt vor der dritten Zeitstrafe und nennt Ballverluste und gegnerische Serien', () => {
    const [a, b] = roster.filter((r) => r.position !== 'TW').map((r) => r.player_id);
    const events = [
      ev('goal', a, 60),
      ev('two_min', b, 300, null),
      ev('two_min', b, 900, null),
      ...[400, 500, 600, 700].map((t) => ev('turnover', a, t, null, 'tech')),
      ...[1000, 1100, 1200].map((t) => ev('gk_conceded', null, t)),
    ];
    const notes = halftimeNotes(buildGameReport(g, events, roster, players)).map((x) => x.text);
    expect(notes.some((t) => /schon 2 Zeitstrafen/.test(t))).toBe(true);
    expect(notes.some((t) => /^4 Ballverluste \(davon 4 technische Fehler\)/.test(t))).toBe(true);
    expect(notes.some((t) => /gegnerische Serie: 3 Tore/.test(t))).toBe(true);
  });

  it('ohne Aktionen ein Hinweis', () => {
    expect(halftimeNotes(buildGameReport(g, [], roster, players))).toEqual([{ tone: 'info', text: 'Bisher wurden keine Aktionen erfasst.' }]);
  });
});
