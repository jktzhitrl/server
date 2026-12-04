import { describe, expect, it } from 'vitest';
import { applySheet, currentSheet, hasSheet, isReportGame, sheetNote } from '../shared/sheet-import.ts';
import { derive, lineFromEvents } from '../shared/stats.ts';
import type { GameEvent } from '../shared/types.ts';

let n = 0;
const ev = (player_id: string | null, type: GameEvent['type'], situation: GameEvent['situation'], detail: string | null, time_s = 60): GameEvent =>
  ({ id: `e${++n}`, game_id: 'g', player_id, type, situation, detail, period: time_s < 1800 ? 1 : 2, time_s, created_at: '2026-11-28T20:00:00Z', created_by: null, device_id: null, deleted: 0 }) as GameEvent;
const ctx = { newId: () => `n${++n}`, now: '2026-12-04T10:00:00Z', createdBy: null, deviceId: null };

// Spielbericht: A 6 Feldtore + 2/2 7m, B 2 Feldtore + 1/2 7m, C 0/1 7m, 5 Gegentore
const base = () => [
  ...Array.from({ length: 6 }, () => ev('A', 'goal', 'field', 'report')),
  ev('A', 'goal', '7m', 'report'),
  ev('A', 'goal', '7m', 'report'),
  ev('B', 'goal', 'field', 'report'),
  ev('B', 'goal', 'field', 'report'),
  ev('B', 'goal', '7m', 'report'),
  ev('B', 'miss', '7m', 'report'),
  ev('C', 'miss', '7m', 'report'),
  ...Array.from({ length: 5 }, (_, i) => ev(null, 'gk_conceded', 'field', null, 100 + i)),
];
const merge = (events: GameEvent[], rows: GameEvent[]) => {
  const m = new Map(events.map((e) => [e.id, e]));
  for (const r of rows) m.set(r.id, r);
  return [...m.values()];
};

describe('Statistikbogen nachtragen', () => {
  it('übernimmt Fehlwürfe (abzüglich vergebener 7m), Paraden und Gegentore', () => {
    const events = base();
    expect(isReportGame(events)).toBe(true);
    expect(derive(lineFromEvents(events)).shot_pct).toBeNull();
    // Bogen: A 8/9, B 3/7 (4 Fehlwürfe inkl. 1 vergebener 7m), C 0/1; Torhüter T 3/7, U 0/1
    const res = applySheet('g', events, { field: [{ player_id: 'A', misses: 1, steals: 2, turnovers: 1 }, { player_id: 'B', misses: 4, steals: 0, turnovers: 0 }, { player_id: 'C', misses: 1, steals: 0, turnovers: 3 }], gk: [{ player_id: 'T', saves: 3, faced: 7 }, { player_id: 'U', saves: 0, faced: 1 }] }, ctx);
    expect(res.errors).toEqual([]);
    const after = merge(events, res.rows);
    const a = derive(lineFromEvents(after.filter((e) => e.player_id === 'A')));
    expect([a.goals_shot, a.shots]).toEqual([8, 9]);
    const b = lineFromEvents(after.filter((e) => e.player_id === 'B'));
    expect(b.misses_field).toBe(3);
    expect(derive(b).shots).toBe(7);
    const c = lineFromEvents(after.filter((e) => e.player_id === 'C'));
    expect([c.misses_field, c.turnovers]).toEqual([0, 3]);
    const team = derive(lineFromEvents(after));
    expect([team.goals_shot, team.shots]).toEqual([11, 17]);
    const t = lineFromEvents(after.filter((e) => e.player_id === 'T'));
    expect([t.gk_saves, t.gk_conceded]).toEqual([3, 4]);
    const u = lineFromEvents(after.filter((e) => e.player_id === 'U'));
    expect([u.gk_saves, u.gk_conceded]).toEqual([0, 1]);
    expect(after.filter((e) => e.detail === 'sheet').every((e) => e.period === 0)).toBe(true);
    expect(hasSheet(after)).toBe(true);

    // erneutes Nachtragen ersetzt die Werte und belegt den Dialog vor
    const cur = currentSheet(after);
    expect(cur.field.find((f) => f.player_id === 'A')).toEqual({ player_id: 'A', misses: 1, steals: 2, turnovers: 1 });
    expect(cur.gk.find((g) => g.player_id === 'T')).toEqual({ player_id: 'T', saves: 3, faced: 7 });
    const res2 = applySheet('g', after, { field: [{ player_id: 'A', misses: 0, steals: 0, turnovers: 0 }], gk: [] }, ctx);
    const after2 = merge(after, res2.rows);
    expect(derive(lineFromEvents(after2.filter((e) => e.player_id === 'A'))).shots).toBe(8);
    expect(lineFromEvents(after2).gk_saves).toBe(0);
    expect(lineFromEvents(after2).conceded_unassigned).toBe(5);
  });

  it('meldet unmögliche Werte', () => {
    const res = applySheet('g', base(), { field: [{ player_id: 'B', misses: 0, steals: 0, turnovers: 0 }], gk: [{ player_id: 'T', saves: 5, faced: 3 }, { player_id: 'U', saves: 0, faced: 9 }] }, ctx, (id) => `Spieler ${id}`);
    expect(res.errors.length).toBe(3);
    expect(res.errors[0]).toContain('Spieler B');
  });

  it('passt die Notiz an', () => {
    const note = 'Aus dem Spielbericht übernommen (Spielnummer 1075). Erfasst sind Tore, 7m und Strafen – keine Fehlwürfe aus dem Feld, daher fließt das Spiel nicht in die Wurfquote ein.';
    expect(sheetNote(note)).toBe('Aus dem Spielbericht übernommen (Spielnummer 1075). Fehlwürfe und Paraden aus dem Statistikbogen nachgetragen – das Spiel zählt in der Wurfquote.');
    expect(sheetNote(sheetNote(note))).toBe(sheetNote(note));
  });
});

describe('Zeitausschnitte nach dem Nachtragen', () => {
  it('Halbzeit-Quoten bleiben leer, Gesamtquoten stimmen', async () => {
    const { forTimeSlice } = await import('../shared/stats.ts');
    const events = base();
    const res = applySheet('g', events, { field: [{ player_id: 'A', misses: 1, steals: 0, turnovers: 0 }], gk: [{ player_id: 'T', saves: 3, faced: 7 }] }, ctx);
    const after = merge(events, res.rows);
    const half1 = after.filter((e) => e.period === 1).map(forTimeSlice);
    const d = derive(lineFromEvents(half1));
    expect(d.shot_pct).toBeNull();
    expect(d.save_pct).toBeNull();
    expect(derive(lineFromEvents(after)).save_pct).toBeCloseTo(300 / 7, 5);
  });
});
