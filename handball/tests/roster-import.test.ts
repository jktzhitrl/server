import { describe, expect, it } from 'vitest';
import { joinPdfItems, nameKey, parseLine, parseRosterText } from '../shared/roster-import.ts';

const pick = (r: ReturnType<typeof parseLine>) => r && { j: r.jersey, f: r.first_name, l: r.last_name, p: r.position };

describe('Kaderimport: einzelne Zeilen', () => {
  it('erkennt gängige Schreibweisen', () => {
    expect(pick(parseLine('7 Mustermann, Max'))).toEqual({ j: 7, f: 'Max', l: 'Mustermann', p: null });
    expect(pick(parseLine('12  MUSTERMANN Max  TW'))).toEqual({ j: 12, f: 'Max', l: 'Mustermann', p: 'TW' });
    expect(pick(parseLine('#9 Max Mustermann (RL)'))).toEqual({ j: 9, f: 'Max', l: 'Mustermann', p: 'RL' });
    expect(pick(parseLine('Nr. 23 Jan-Erik Müller-Lüdenscheidt'))).toEqual({ j: 23, f: 'Jan-Erik', l: 'Müller-Lüdenscheidt', p: null });
    expect(pick(parseLine('3. Schröder Fabian 1998'))).toEqual({ j: 3, f: 'Schröder', l: 'Fabian', p: null });
    expect(pick(parseLine('Max Mustermann'))).toEqual({ j: null, f: 'Max', l: 'Mustermann', p: null });
    expect(pick(parseLine('14 Lukas van der Berg'))).toEqual({ j: 14, f: 'Lukas', l: 'van der Berg', p: null });
    expect(pick(parseLine('5 Tim KRÜGER'))).toEqual({ j: 5, f: 'Tim', l: 'Krüger', p: null });
    expect(pick(parseLine('1 Becker, Jonas (C) Torwart'))).toEqual({ j: 1, f: 'Jonas', l: 'Becker', p: 'TW' });
  });

  it('übernimmt Excel-/CSV-Zeilen', () => {
    expect(pick(parseLine('7;Max;Mustermann;RL'))).toEqual({ j: 7, f: 'Max', l: 'Mustermann', p: 'RL' });
    expect(pick(parseLine('10\tMUSTERMANN\tMax\t1999'))).toEqual({ j: 10, f: 'Max', l: 'Mustermann', p: null });
  });

  it('ignoriert Überschriften und Nicht-Namen', () => {
    for (const l of ['Heim', 'Spielbericht', 'Nr. Name Vorname', 'Tore 7m 2min', '12:30', '', '---', 'Halbzeit 14:12', 'Schiedsrichter Meier']) expect(parseLine(l)).toBeNull();
  });
});

describe('Kaderimport: ganze Listen', () => {
  it('filtert Offizielle ohne Nummer heraus und trennt Heim/Gast', () => {
    const text = `Spielbericht Spiel 4711
Heim: HSG Teststadt
1 Becker, Jonas TW
7 Schulz, Felix
10 Braun, Niklas
A Trainer Karl Klug
B Betreuer Hans Hilfe

Gast: TV Musterstadt
1 Weber, Paul TW
5 Wolf, Simon
9 Klein, Ben`;
    const r = parseRosterText(text);
    expect(r.map((p) => `${p.block}:${p.jersey} ${p.first_name} ${p.last_name}`)).toEqual([
      '0:1 Jonas Becker',
      '0:7 Felix Schulz',
      '0:10 Niklas Braun',
      '1:1 Paul Weber',
      '1:5 Simon Wolf',
      '1:9 Ben Klein',
    ]);
  });

  it('teilt nebeneinander stehende Mannschaften (PDF-Tabellen) auf', () => {
    const text = ['1\tBecker, Jonas\t\t1\tWeber, Paul', '7\tSchulz, Felix\t2\t5\tWolf, Simon', '10\tBraun, Niklas\t\t9\tKlein, Ben'].join('\n');
    const r = parseRosterText(text);
    expect(r.filter((p) => p.block === 0).map((p) => p.last_name)).toEqual(['Becker', 'Schulz', 'Braun']);
    expect(r.filter((p) => p.block === 1).map((p) => p.last_name)).toEqual(['Weber', 'Wolf', 'Klein']);
  });

  it('trennt nebeneinander stehende Mannschaften auch ohne eigene Nummernspalte', () => {
    const text = [
      'Heim: HSG Teststadt\tGast: TV Musterstadt',
      '1 Becker, Jonas\tTW 1998\t1 Weber, Paul TW 1998',
      '7 Schulz, Felix\t1998\t5 Wolf, Simon\t1998',
      '10 Braun, Niklas\t1998\t9 Klein, Ben\t1998',
      '23 Wagner, Max\t1998',
    ].join('\n');
    const r = parseRosterText(text);
    expect(r.filter((p) => p.block === 0).map((p) => `${p.jersey} ${p.first_name} ${p.last_name}`)).toEqual(['1 Jonas Becker', '7 Felix Schulz', '10 Niklas Braun', '23 Max Wagner']);
    expect(r.filter((p) => p.block === 1).map((p) => `${p.jersey} ${p.first_name} ${p.last_name}`)).toEqual(['1 Paul Weber', '5 Simon Wolf', '9 Ben Klein']);
  });

  it('verwirft Zeilen mit zwei Spielern statt Namen zu vermischen', () => {
    expect(parseLine('1 Becker, Jonas TW 1998 1 Weber, Paul TW 1998')).toBeNull();
    expect(parseLine('7 Schulz Felix 12 Wolf Simon')).toBeNull();
  });

  it('akzeptiert reine Namenslisten und entfernt Duplikate', () => {
    const r = parseRosterText('Max Mustermann\nErika Musterfrau\nMax Mustermann');
    expect(r.map((p) => p.last_name)).toEqual(['Mustermann', 'Musterfrau']);
  });

  it('vergleicht Namen unabhängig von Schreibweise', () => {
    expect(nameKey('Jörg', 'Müller')).toBe(nameKey('JOERG', 'mueller'));
    expect(nameKey('René', 'Lévy')).toBe(nameKey('Rene', 'Levy'));
  });

  it('setzt PDF-Textfragmente zeilenweise zusammen', () => {
    const t = joinPdfItems([
      { str: 'Schulz, Felix', x: 40, y: 700, w: 60 },
      { str: '7', x: 20, y: 700.8, w: 6 },
      { str: '1', x: 20, y: 712, w: 5 },
      { str: 'Becker, Jonas', x: 40, y: 712, w: 60 },
    ]);
    expect(t.split('\n')).toEqual(['1\tBecker, Jonas', '7\tSchulz, Felix']);
    expect(parseRosterText(t).map((p) => p.jersey)).toEqual([1, 7]);
  });
});

it('nuLiga-Spielbericht: Spielverlauf wird ignoriert, Offizielle (A/B/C) nicht übernommen', () => {
  const text = [
    'Heimmannschaft', 'TV Musterstadt',
    'Trikot Name, Vorname\tGeburtsdatum\tPass-Nr\tTore\t7M',
    '3\tMuster, Paul\t-\t-\t8\t2/2\t24:34',
    '9\tBeispiel, Jan Erik\t-\t-\t3\t1/2',
    '12\tTest, Finn\t-\t-\t1',
    'A\tTrainer, Anna\t-\t-',
    '7-Meter\t5\tTimeout 1\t19:15',
    'Gastmannschaft', 'SV Anders',
    '8\tFremd, Tim\t-\t-',
    '19\tGerber, Chris\t-\t-\t9',
    'Spielverlauf',
    'Team Zeit Stand Ereignis\tPerson',
    'Heim 00:37\t1:0 Tor\t3 Muster, Paul\tHeim 36:13 14:21 7m mit Tor\t9 Beispiel, Jan Erik',
    'Gast\t01:43\t1:1 Tor\t19 Gerber, Chris',
    'Andreas',
  ].join('\n');
  const r = parseRosterText(text);
  expect(r.map((p) => `${p.block}:${p.jersey}:${p.last_name}, ${p.first_name}`)).toEqual([
    '0:3:Muster, Paul', '0:9:Beispiel, Jan Erik', '0:12:Test, Finn', '1:8:Fremd, Tim', '1:19:Gerber, Chris',
  ]);
});

it('aufsteigend sortierte Kaderliste mit doppelter Nummer bleibt eine Liste', () => {
  const r = parseRosterText('3\tMuster, Paul\n5\tBeispiel, Leon\n5\tTest, Eric\n7\tProbe, Max');
  expect(new Set(r.map((p) => p.block)).size).toBe(1);
  expect(r).toHaveLength(4);
});
