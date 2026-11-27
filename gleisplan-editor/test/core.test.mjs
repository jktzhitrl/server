import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPlan } from '../src/demo.js';
import { validate } from '../src/validator.js';
import { normalizePlan, newPlan, buildIndex, computeKm, fmtKm } from '../src/model.js';
import { addNode, addEdge, placeSwitchOnEdge, deleteIds, placeObject, convertToBuffer } from '../src/ops.js';

test('Demo: erwartete Regelverstöße', () => {
  const rules = validate(demoPlan()).issues.map((i) => i.rule).sort();
  assert.deepEqual(rules, ['R01', 'R04', 'R05']);
});
test('JSON-Roundtrip bleibt gültig', () => {
  const p = demoPlan(), q = normalizePlan(JSON.parse(JSON.stringify(p)));
  assert.equal(validate(q).issues.length, validate(p).issues.length);
});
test('Weiche in Kante einfügen teilt die Kante und hängt Signale um', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0, { props: { anschluss: true } }), b = addNode(p, 'point', 400, 0, { props: { anschluss: true } });
  const e = addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' });
  const s = placeObject(p, 'signal', e.id, 0.9, 1, { kind: 'Hp', dir: 1, props: {} });
  const sw = placeSwitchOnEdge(p, e.id, [200, 3], {});
  assert.ok(sw);
  assert.equal(Object.keys(p.edges).length, 2);
  assert.notEqual(p.objects[s.id].edge, e.id);            // Signal liegt hinter der Weiche
  assert.ok(p.objects[s.id].t >= 0 && p.objects[s.id].t <= 1);
  assert.equal(placeSwitchOnEdge(p, e.id, [10, 0], {}) !== null, true);   // passt noch (wird verschoben)
});
test('Löschen räumt verwaiste Punkte und Objekte auf', () => {
  const p = demoPlan(); const before = Object.keys(p.nodes).length;
  const e = Object.values(p.edges)[0];
  deleteIds(p, [e.id]);
  assert.ok(!Object.values(p.objects).some((o) => o.edge === e.id));
  assert.ok(Object.keys(p.nodes).length < before);
});
test('Kilometrierung wird vom Anker propagiert', () => {
  const p = demoPlan(), idx = buildIndex(p), km = computeKm(p, idx);
  const P1 = Object.values(p.nodes).find((n) => n.kind === 'point' && n.x === 600);
  assert.equal(fmtKm(km.get(P1.id + ':a')), '12,900');
});
test('Prellbock-Umwandlung', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0), b = addNode(p, 'point', 100, 0);
  addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' });
  assert.ok(convertToBuffer(p, b.id)); assert.equal(p.nodes[b.id].kind, 'buffer');
});

import { autoLabel } from '../src/autolabel.js';
test('Auto-Beschriftung nach Ril 819.9001', () => {
  const p = demoPlan();
  for (const n of Object.values(p.nodes)) delete n.props.name;
  for (const o of Object.values(p.objects)) o.props.name = '';
  for (const e of Object.values(p.edges)) e.props.name = '';
  assert.ok(autoLabel(p) > 0);
  // Weichen: nur Ziffern, fortlaufend in km-Richtung (nach x)
  const sw = Object.values(p.nodes).filter((n) => n.kind === 'switch').sort((a, b) => a.x - b.x).map((n) => n.props.name);
  assert.deepEqual(sw, ['1', '2', '3']);
  // Gleise: unten (größtes y) = 1
  const gl = Object.values(p.edges).find((e) => p.nodes[e.a.n].y === 0 && p.nodes[e.b.n].y !== undefined && e.props.trackClass === 'haupt');
  assert.equal(gl.props.name, '1');
  assert.deepEqual([...new Set(Object.values(p.edges).map((e) => e.props.name))].sort(), ['1', '2', '3']);
  // Signale: Einfahrsignal A, Ausfahrsignal N1, Vorsignal Va, Ls gegen km auf Gleis 2 = 2Y
  const by = (k) => Object.values(p.objects).filter((o) => o.kind === k).map((o) => o.props.name).sort();
  assert.deepEqual(by('Hp'), ['A', 'N1']); assert.deepEqual(by('Vr'), ['Va']); assert.deepEqual(by('Ls'), ['2Y']);
  assert.equal(autoLabel(p), 0);                    // idempotent ohne overwrite
  assert.deepEqual(validate(p).issues.map((i) => i.rule).sort(), ['R01', 'R04', 'R05']);   // keine R09-Verstöße
});
test('R09: Bezeichnungsregeln', () => {
  const p = demoPlan(); Object.values(p.nodes).find((n) => n.kind === 'switch').props.name = 'W01';
  assert.ok(validate(p).issues.some((i) => i.rule === 'R09'));
});

import { linksOf, PORT_DEFS } from '../src/model.js';
test('EKW/DKW: Fahrwege und Validierung', () => {
  assert.deepEqual(linksOf({ kind: 'crossing' }, 'w1'), ['e2']);
  assert.deepEqual(linksOf({ kind: 'dkw' }, 'w1').sort(), ['e1', 'e2']);
  assert.deepEqual(linksOf({ kind: 'dkw' }, 'e2').sort(), ['w1', 'w2']);
  const p = newPlan(); addNode(p, 'dkw', 200, 0, { props: { name: '5' } });
  assert.ok(validate(p).issues.some((i) => i.rule === 'R02' && /Doppelte Kreuzungsweiche/.test(i.msg)));
  assert.equal(Object.keys(PORT_DEFS.dkw).length, 4);
});
