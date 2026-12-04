import { describe, expect, it } from 'vitest';
import { parseSchedule } from '../shared/schedule-import.ts';

const opts = {
  ownNames: ['HSG Muster 2000'],
  knownTeams: ['SG Beispiel', 'TSV Anders', 'SV Fremd', 'SV Fremd II', 'HV Rot-Weiß Stadt II'],
  yearFor: (m: number) => (m >= 7 ? 2026 : 2027),
};

describe('Spielplan-Import', () => {
  it('liest eine von nuLiga kopierte Tabelle (Tabulatoren, Datum nur in der ersten Zeile des Tages)', () => {
    const text = [
      'Tag\tDatum\tZeit\tHalle\tNr.\tHeimmannschaft\tGastmannschaft\tTore\t',
      'Sa.\t12.09.2026\t19:30\t140123\t1011\tHSG Muster 2000\tSG Beispiel\t30:25\t',
      '\t\t17:00\t140124\t1012\tTSV Anders\tSV Fremd\t\t',
      'So.\t04.10.2026\t16:00\t140200\t1030\tSV Fremd II\tHSG Muster 2000\t\t',
      '\t\t18:00\t140201\t1031\tHV Rot-Weiss Stadt II\tTSV Anders\t\t',
    ].join('\n');
    const r = parseSchedule(text, opts);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ date: '2026-09-12', time: '19:30', number: '1011', ownHome: true, opponent: 'SG Beispiel', result: { home: 30, away: 25 } });
    expect(r[1]).toMatchObject({ date: '2026-10-04', time: '16:00', number: '1030', ownHome: false, opponent: 'SV Fremd II', result: null });
  });

  it('liest Text aus einem PDF und einfache Listen, auch mit unbekanntem Gegner', () => {
    const text = [
      'Spielplan Männer Oberliga',
      'Sa. 19.09.2026 17:00 Uhr Sporthalle Nord 1015 SV Fremd HSG Muster 2000',
      '21.03.27 18:00 HSG Muster 2000 - TSV Anders',
      'So 22.03. 16:00 1100 HSG Muster 2000 TuS Unbekannt',
      'Sa 28.03.2027 HSG Muster 2000 spielfrei',
      'Sa 04.04.2027 19:00 1200 HV Rot-Weiß Stadt II HSG Muster 2000 27:31',
    ].join('\n');
    const r = parseSchedule(text, opts);
    expect(r.map((x) => [x.date, x.time, x.number, x.ownHome, x.opponent, x.result])).toEqual([
      ['2026-09-19', '17:00', '1015', false, 'SV Fremd', null],
      ['2027-03-21', '18:00', null, true, 'TSV Anders', null],
      ['2027-03-22', '16:00', '1100', true, 'TuS Unbekannt', null],
      ['2027-04-04', '19:00', '1200', false, 'HV Rot-Weiß Stadt II', { home: 27, away: 31 }],
    ]);
  });

  it('erkennt die eigene Mannschaft nicht in der zweiten Mannschaft und entfernt Doppelte', () => {
    const text = ['12.12.2026 15:00 1300 HSG Muster 2000 II SG Beispiel', '13.12.2026 15:00 1301 SG Beispiel HSG Muster 2000', '13.12.2026 15:00 1301 SG Beispiel HSG Muster 2000'].join('\n');
    const r = parseSchedule(text, { ...opts, knownTeams: [...opts.knownTeams, 'HSG Muster 2000 II'] });
    expect(r.map((x) => x.number)).toEqual(['1301']);
  });
});
