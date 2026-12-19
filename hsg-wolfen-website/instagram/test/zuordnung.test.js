import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamsErkennen, zuordnen } from '../src/zuordnung.js';

const faelle = [
  // Texte wie auf der alten Website / typische Instagram-Beschriftungen
  ['Unsere 1. Männermannschaft musste am Samstag in Gommern eine schwere Auswärtsaufgabe meistern.', ['1-maenner']],
  ['Knappe Heimniederlage gegen Burgenland 27:31 #hsgwolfen #handball #oberliga #1maenner', ['1-maenner']],
  ['Die HSG Wolfen musste eine weitere Niederlage in der Oberliga hinnehmen – unsere Männer kämpften bis zum Schluss.', ['1-maenner']],
  ['Sieg für unsere 2. Männer gegen Coswig II! 💪', ['2-maenner']],
  ['Frauenmannschaft mit Auftaktsieg in die neue Saison 22:20 gegen Holzdorf', ['frauen']],
  ['Derbysieg! Unsere Damen gewinnen 29:22 in Raguhn #frauen', ['frauen']],
  ['Am ersten Spieltag hatte unsere wJD die Mannschaft aus Gräfenhainichen zu Gast. Unsere jungen Damen setzten sich durch.', ['weibliche-d-jugend']],
  ['Souveräner Derbysieg der weiblichen E-Jugend!', ['weibliche-e-jugend']],
  ['Torfestival der E-Mädels 56:1 🎉', ['weibliche-e-jugend']],
  ['Am Samstag empfingen die D-Mädchen die Finken aus Raguhn.', ['weibliche-d-jugend']],
  ['Stark umkämpftes Spiel der Männlichen C-Jugend gegen Jessen', ['maennliche-c-jugend']],
  ['Unsere C-Jugend II gewinnt in Zahna! #mjc2', ['maennliche-c-jugend-2']],
  ['Die Jungs der C-Jugend holen ein Remis gegen Jessen', ['maennliche-c-jugend']],
  ['Die Mädels der C-Jugend gewinnen in Kühnau', ['weibliche-c-jugend']],
  ['Unsere MJB hat das erste Spiel in der Oberliga gegen Wacker Westeregeln gewonnen!', ['maennliche-b-jugend']],
  ['Gelungener Auftakt der A-Jugend in der Oberliga', ['maennliche-a-jugend']],
  ['Spielfest der F-Jugend in Bitterfeld 🤾', ['f-jugend']],
  ['Unsere Bambinis beim ersten Training nach den Ferien', ['bambinis']],
  ['Heimspieltag: männl. E-Jugend, männl. C-Jugend II, männl. C-Jugend, männl. A-Jugend und 1. Männer – kommt vorbei!',
    ['1-maenner', 'maennliche-a-jugend', 'maennliche-c-jugend', 'maennliche-c-jugend-2', 'maennliche-e-jugend']],
  ['Einladung zur Mitgliederversammlung 2025', []],
  ['Danke an unseren neuen Sponsor Allianz – Brian Leonhardt!', []],
];

for (const [text, erwartet] of faelle) {
  test(`erkennt: ${text.slice(0, 60)}`, () => assert.deepEqual(teamsErkennen(text), erwartet));
}

test('Gegner „zweite Mannschaft“ wird nicht als 2. Männer erkannt', () => {
  assert.deepEqual(teamsErkennen('Heimspiel gegen die zweite Mannschaft des HC Burgenland – 1. Männer verlieren knapp'), ['1-maenner']);
});

test('Handarbeit geht vor', () => {
  const manuell = { ABC: ['frauen'], AUS: 'ausblenden', NIX: [], FALSCH: ['gibt-es-nicht'] };
  assert.deepEqual(zuordnen('ABC', '1. Männer gewinnen', manuell), ['frauen']);
  assert.equal(zuordnen('AUS', 'egal', manuell), null);
  assert.deepEqual(zuordnen('NIX', 'Frauen gewinnen', manuell), []);
  assert.deepEqual(zuordnen('FALSCH', 'x', manuell), []);
  assert.deepEqual(zuordnen('ANDERS', 'Frauen gewinnen', manuell), ['frauen']);
});
