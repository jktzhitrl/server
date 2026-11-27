import { newPlan } from './model.js';
import { addNode, addEdge, placeObject } from './ops.js';

/** Kleiner Beispielbahnhof; enthält absichtlich Verstöße (R01, R04, R05). */
export function demoPlan() {
  const p = newPlan();
  p.meta.title = 'Beispielbahnhof Musterstadt'; p.meta.planNo = 'GP-001'; p.meta.author = 'J. Beispiel';
  const sw = (name, x, y, rot, mirror, type = 'EW 1:9-190') => addNode(p, 'switch', x, y, { rot, mirror, props: { name, type } });
  const P0 = addNode(p, 'point', 0, 0, { props: { name: '', anschluss: true, km: 12.3 } });
  const P1 = addNode(p, 'point', 600, 0);
  const W1 = sw('W1', 150, 0, 0, false), W2 = sw('W2', 450, 0, 180, true), W3 = sw('W3', 250, -16, 0, false);
  const buf = addNode(p, 'buffer', 400, -32, { props: { name: '' } });
  const r = (n, q) => ({ n: n.id, p: q });
  const e1 = addEdge(p, r(P0, 'a'), r(W1, 'stem'), { trackClass: 'haupt', name: 'Gl. 1' });
  addEdge(p, r(W1, 'straight'), r(W2, 'straight'), { trackClass: 'haupt', name: 'Gl. 1' });
  const e3 = addEdge(p, r(W2, 'stem'), r(P1, 'a'), { trackClass: 'haupt', name: 'Gl. 1' });
  const e4 = addEdge(p, r(W1, 'branch'), r(W3, 'stem'), { trackClass: 'neben', name: 'Gl. 2' });
  addEdge(p, r(W3, 'straight'), r(W2, 'branch'), { trackClass: 'neben', name: 'Gl. 2' });
  addEdge(p, r(W3, 'branch'), r(buf, 'a'), { trackClass: 'neben', name: 'Gl. 3' });
  const sig = (edge, t, dir, side, kind, name) => placeObject(p, 'signal', edge.id, t, side, { kind, dir, props: { name } });
  sig(e1, 0.6, 1, -1, 'Hp', 'A'); sig(e4, 0.2, -1, 1, 'Ls', 'N1'); sig(e3, 0.9, 1, -1, 'Hp', 'F');
  sig(e1, 0.3, 1, -1, 'Vr', 'Vr A');
  placeObject(p, 'platform', e1.id, null, 1, { t0: 0.1, t1: 0.9, props: { name: 'Bstg 1' } });
  return p;
}
