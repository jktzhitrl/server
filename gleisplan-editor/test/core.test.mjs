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
