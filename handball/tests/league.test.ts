import { describe, expect, it } from 'vitest';
import { isOwnTeam, matchTeam, parseTeamList } from '../shared/league.ts';

describe('Liga', () => {
  it('liest Mannschaften aus Liste und kopierter Tabelle', () => {
    expect(parseTeamList('Mannschaft\nSV Musterstadt\nTSV Beispiel II\n\nSV Musterstadt')).toEqual(['SV Musterstadt', 'TSV Beispiel II']);
    expect(parseTeamList('Rang\tMannschaft\tSpiele\tTore\tPunkte\n1\tSV Musterstadt\t9\t280:240\t16:2\n2.\tHG 85 Beispiel II\t9\t250:230\t12:6')).toEqual(['SV Musterstadt', 'HG 85 Beispiel II']);
    expect(parseTeamList('1. TSG Calbe/Saale 9 270:250 14:4')).toEqual(['TSG Calbe/Saale']);
    expect(parseTeamList('HSG Wolfen 2000\n13. HSG Wolfen 2000 9 253:300 5:13\n3 SV Eiche 05 Biederitz 9 280:250 12:6\nSV Eiche 05')).toEqual(['HSG Wolfen 2000', 'SV Eiche 05 Biederitz', 'SV Eiche 05']);
  });

  it('erkennt vorhandene Gegner und die eigene Mannschaft', () => {
    const opps = [{ id: 'a', name: 'TSG Calbe/Saale' }, { id: 'b', name: 'HV R-W Staßfurt II' }];
    expect(matchTeam('tsg calbe/saale', opps)?.id).toBe('a');
    expect(matchTeam('HV R-W Stassfurt II', opps)?.id).toBe('b');
    expect(matchTeam('Calbe', opps)?.id).toBe('a');
    expect(matchTeam('SV Gommern', opps)).toBeUndefined();
    expect(isOwnTeam('HSG Wolfen 2000', ['HSG Wolfen 2000'])).toBe(true);
    expect(isOwnTeam('HSG Wolfen 2000 II', ['HSG Wolfen 2000'])).toBe(false);
    expect(isOwnTeam('HSG Wolfen 2000', ['HSG Wolfen'])).toBe(true);
  });
});
