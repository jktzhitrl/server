import { describe, expect, it } from 'vitest';
import { eventsConsistent, guessSide, parseGameReport, periodOf, reportToRows } from '../shared/game-report-import.ts';
import { derive, gameScore, lineFromEvents } from '../shared/stats.ts';

// Nachgebildeter nuLiga-Spielbericht (Text, wie ihn joinPdfItems aus dem PDF erzeugt) – fiktive Namen.
const REPORT = [
  'HVSA 26/27',
  'Spielbericht (genehmigt)',
  'Spielinformation',
  'Spielnummer\t1099\tGruppe\tMänner Oberliga',
  'Datum\t05.09.2026, Spielbeginn 16:30h\tHeimmannschaft\tSV Gastgeber',
  'Spielort\tSporthalle Musterstadt\tGastmannschaft\tHSG Muster 2000',
  'Heimmannschaft',
  'SV Gastgeber',
  '2-Minuten\tDisqualifikation',
  'Trikot Name, Vorname\tGeburtsdatum\tPass-Nr\tTore\t7M\tg. Karte 1.\t2.\t3.\to.B.\tm.B.',
  '4\tHeimer, Tim\t-\t-\t2\t1/1',
  '9\tHausmann, Ole\t-\t-\t1',
  'A\tTrainer, Uwe\t-\t-',
  '7-Meter\t1\tTimeout 1\t20:00',
  'gelbe Karten\t1\tDisqualifikationen',
  'nu.Dokument 011e, erstellt am 03.12.2026 22:31 | Seite 1',
  '',
  'Gastmannschaft',
  'HSG Muster 2000',
  'Trikot Name, Vorname\tGeburtsdatum\tPass-Nr\tTore\t7M\tg. Karte 1.\t2.\t3.\to.B.\tm.B.',
  '3\tMuster, Paul\t-\t-\t3\t1/2\t24:34',
  '12\tBeispiel, Jan Erik\t-\t-\t1',
  '31\tWächter, Ben\t-\t-',
  'A\tBetreuer, Anna\t-\t-',
  'Personen',
  'Rolle\tName, Vorname',
  'SR A\tPfeife, Klaus\t-\t-',
  'Ergebnis\t3:4 (2:2)',
  'Spielverlauf',
  'Team Zeit Stand Ereignis\tPerson\tTeam Zeit Stand Ereignis\tPerson',
  'Heim 01:10\t1:0 Tor\t4 Heimer, Tim\tGast\t31:05 2:3 Tor\t12 Beispiel, Jan Erik',
  'Gast\t03:20\t1:1 7m mit Tor\t3 Muster, Paul\tHeim 40:00 3:3 7m mit Tor\t4 Heimer, Tim',
  'Heim 05:00\t2:1 Tor\t9 Hausmann, Ole\tGast\t50:00\t3:3 7m ohne Tor\t3 Muster, Paul',
  'Gast\t10:00\t2:2 Tor\t3 Muster, Paul\tGast\t58:59 3:4 Tor\t3 Muster, Paul',
  'Heim 12:00\tVerwarnung\t9 Hausmann, Ole',
  'Gast\t24:34\t2 Minuten\t3 Muster, Paul\tHeim 59:00\tohne Bericht\tA Trainer, Uwe',
].join('\n');

describe('Spielbericht-Import', () => {
  const r = parseGameReport(REPORT)!;

  it('liest Spielinformationen und beide Kader', () => {
    expect(r).toMatchObject({ number: '1099', date: '2026-09-05', time: '16:30', home: 'SV Gastgeber', away: 'HSG Muster 2000', venue: 'Sporthalle Musterstadt', result: { home: 3, away: 4 } });
    expect(r.players.home.map((p) => p.last_name)).toEqual(['Heimer', 'Hausmann']);
    expect(r.players.away).toEqual([
      { jersey: 3, first_name: 'Paul', last_name: 'Muster', goals: 3, goals_7m: 1, attempts_7m: 2 },
      { jersey: 12, first_name: 'Jan Erik', last_name: 'Beispiel', goals: 1, goals_7m: 0, attempts_7m: 0 },
      { jersey: 31, first_name: 'Ben', last_name: 'Wächter', goals: 0, goals_7m: 0, attempts_7m: 0 },
    ]);
  });

  it('liest den zweispaltigen Spielverlauf chronologisch', () => {
    expect(r.events.map((e) => `${e.side}:${e.time_s}:${e.kind}:${e.jersey}`)).toEqual([
      'home:70:goal:4', 'away:200:goal_7m:3', 'home:300:goal:9', 'away:600:goal:3', 'home:720:yellow:9', 'away:1474:two_min:3',
      'away:1865:goal:12', 'home:2400:goal_7m:4', 'away:3000:miss_7m:3', 'away:3539:goal:3', 'home:3540:red:null',
    ]);
    expect(eventsConsistent(r, 'home')).toBe(true);
    expect(eventsConsistent(r, 'away')).toBe(true);
  });

  it('erkennt die eigene Mannschaft am Namen', () => {
    expect(guessSide(r, ['HSG Muster 2000', 'Muster'])).toBe('away');
    expect(guessSide(r, ['Ganz anders'])).toBeNull();
  });

  it('erzeugt Spiel, Kader und Ereignisse mit korrektem Ergebnis', () => {
    let n = 0;
    const res = reportToRows(r, 'away', {
      gameId: 'g1', seasonId: 's1', opponentId: 'o1', playerId: (p) => `p${p.jersey}`, position: () => 'RM', released: 1,
      newId: () => `e${++n}`, now: '2026-12-03T00:00:00Z', createdBy: null, deviceId: null,
    });
    expect(res.timed).toBe(true);
    expect(res.game).toMatchObject({ kickoff: '2026-09-05T16:30', home: 0, status: 'finished', competition: 'liga', score_adj_own: 0, score_adj_opp: 0 });
    expect(res.roster.map((x) => x.id)).toEqual(['g1:p3', 'g1:p12', 'g1:p31']);
    const evs = res.events as never[];
    expect(gameScore(res.game, evs)).toEqual({ own: 4, opp: 3 });
    const paul = lineFromEvents((res.events as { player_id: string }[]).filter((e) => e.player_id === 'p3') as never[]);
    expect(paul).toMatchObject({ goals: 3, goals_7m: 1, misses_7m: 1, two_min: 1, goals_noshot: 2, report_7m: 2, report_7m_goals: 1 });
    const d = derive(paul);
    expect(d.sevenm_pct).toBe(50); // 7m vollständig erfasst
    expect(d.field_pct).toBeNull(); // Feldtore ohne Fehlwürfe → keine Feldwurfquote
    expect(d.shots).toBe(0); // Spiele aus Spielberichten zählen nicht in die Wurfquote
    expect(d.shot_pct).toBeNull();
  });

  it('gleicht ohne lesbaren Spielverlauf über die Kadertabelle und die Spielstandkorrektur ab', () => {
    const noLog = parseGameReport(REPORT.split('Spielverlauf')[0])!;
    const res = reportToRows(noLog, 'away', {
      gameId: 'g1', seasonId: 's1', opponentId: 'o1', playerId: (p) => `p${p.jersey}`, position: () => 'RM', released: 0,
      newId: () => Math.random().toString(36), now: 'x', createdBy: null, deviceId: null,
    });
    expect(res.timed).toBe(false);
    expect(gameScore(res.game, res.events as never[])).toEqual({ own: 4, opp: 3 });
  });

  it('ordnet Spielzeiten Halbzeiten zu', () => {
    expect([periodOf(0), periodOf(1800), periodOf(1801), periodOf(3600), periodOf(3700)]).toEqual([1, 1, 2, 2, 3]);
  });

  it('erkennt fremde Texte nicht als Spielbericht', () => {
    expect(parseGameReport('7 Mustermann, Max\n8 Beispiel, Tom')).toBeNull();
  });
});
