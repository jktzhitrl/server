// Bearbeitungsoperationen auf dem Plan (mutieren in place, kein DOM).
import { dist, projectOnSegment } from './geometry.js';
import { S, PORT_DEFS, buildIndex, edgeGeom, portPos, refPos, key, portsOf, SIGNAL_KINDS } from './model.js';

const PREFIX = { label: 't', building: 'g', schluessel: 'z', dep: 'd', line: 'i', point: 'n', buffer: 'b', switch: 'w', crossing: 'x', dkw: 'k', edge: 'e', signal: 's', platform: 'p' };
export const nid = (plan, what) => `${PREFIX[what]}${++plan.seq}`;

export function addNode(plan, kind, x, y, extra = {}) {
  const n = { id: nid(plan, kind), kind, x, y, rot: 0, mirror: false, props: {}, ...extra };
  plan.nodes[n.id] = n; return n;
}
export function addEdge(plan, a, b, props = {}) {
  const e = { id: nid(plan, 'edge'), a, b, props: { name: '', trackClass: 'neben', structure: 'none', ...props } };
  plan.edges[e.id] = e; return e;
}
export function freePort(plan, idx, nodeId) {
  return portsOf(plan.nodes[nodeId]).find((p) => !idx.portEdge.has(nodeId + ':' + p)) || null;
}
export function nextName(plan, prefix, pred) {
  let max = 0;
  const items = [...Object.values(plan.nodes), ...Object.values(plan.objects)].filter(pred);
  for (const it of items) { const m = new RegExp('^' + prefix + '(\\d+)$').exec(it.props.name || ''); if (m) max = Math.max(max, +m[1]); }
  return prefix + (max + 1);
}

/** Prüft/berechnet, ob eine Weiche mit Mitte nahe p in eine Kante eingefügt werden kann. */
export function switchFitOnEdge(plan, edgeId, p) {
  const e = plan.edges[edgeId]; const g = edgeGeom(plan, e);
  if (g.len < 2 * S + 1) return null;
  const pr = projectOnSegment(p, g.a, g.b);
  const s = Math.max(S, Math.min(g.len - S, pr.t * g.len));   // Weichenmitte so verschieben, dass sie passt
  const t = s / g.len;
  const center = [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t];
  const rot = Math.atan2(g.b[1] - g.a[1], g.b[0] - g.a[0]) * 180 / Math.PI;
  return { center, rot, s, len: g.len };
}

/** Fügt eine Weiche in eine bestehende Kante ein (Kante wird geteilt, Objekte werden umgehängt). */
export function placeSwitchOnEdge(plan, edgeId, p, { mirror = false } = {}) {
  const fit = switchFitOnEdge(plan, edgeId, p); if (!fit) return null;
  const e = plan.edges[edgeId];
  const sw = addNode(plan, 'switch', fit.center[0], fit.center[1], { rot: fit.rot, mirror });
  const oldB = e.b;
  e.b = { n: sw.id, p: 'stem' };
  const e2 = addEdge(plan, { n: sw.id, p: 'straight' }, oldB, { ...e.props, name: '' });
  const sStem = fit.s - S, sStr = fit.s + S;
  for (const o of Object.values(plan.objects)) {
    if (o.edge !== edgeId) continue;
    const pos = (o.t ?? 0) * fit.len;
    if (o.t == null) continue;               // Bahnsteige o.ä. bleiben auf dem ersten Abschnitt
    if (pos <= sStem) o.t = pos / sStem;
    else { o.edge = e2.id; o.t = Math.min(1, Math.max(0, (pos - sStr) / (fit.len - sStr))); }
  }
  return sw;
}

export function convertToBuffer(plan, nodeId) {
  const idx = buildIndex(plan), n = plan.nodes[nodeId];
  if (n.kind !== 'point') return false;
  const used = portsOf(n).filter((p) => idx.portEdge.has(nodeId + ':' + p));
  if (used.length > 1) return false;
  if (used.length === 1 && used[0] !== 'a') {
    const e = idx.portEdge.get(nodeId + ':' + used[0]);
    if (key(e.a) === nodeId + ':b') e.a = { n: nodeId, p: 'a' }; else e.b = { n: nodeId, p: 'a' };
  }
  n.kind = 'buffer'; return true;
}

export function placeObject(plan, type, edgeId, t, side, extra) {
  const o = { id: nid(plan, type), type, edge: edgeId, side, props: {}, ...extra };
  if (type === 'signal') o.t = t;
  plan.objects[o.id] = o; return o;
}

export function addLine(plan, x1, y1, x2, y2, style = 'stellbereich') {
  const o = { id: nid(plan, 'line'), type: 'line', x1, y1, x2, y2, style, props: {} }; plan.objects[o.id] = o; return o;
}
export function addDep(plan, from, to) {
  if (from === to) return null;
  if (Object.values(plan.objects).some((o) => o.type === 'dep' && ((o.from === from && o.to === to) || (o.from === to && o.to === from)))) return null;
  const o = { id: nid(plan, 'dep'), type: 'dep', from, to, props: {} }; plan.objects[o.id] = o; return o;
}
export function deleteIds(plan, ids) {
  const touched = new Set();
  const delEdge = (id) => {
    const e = plan.edges[id]; if (!e) return;
    for (const o of Object.values(plan.objects)) if (o.edge === id) delete plan.objects[o.id];
    touched.add(e.a.n); touched.add(e.b.n); delete plan.edges[id];
  };
  for (const id of ids) {
    if (plan.objects[id]) delete plan.objects[id];
    else if (plan.edges[id]) delEdge(id);
    else if (plan.nodes[id]) {
      for (const e of Object.values(plan.edges)) if (e.a.n === id || e.b.n === id) delEdge(e.id);
      delete plan.nodes[id];
    }
  }
  const alive = (id) => !!(plan.nodes[id] || plan.edges[id] || plan.objects[id]);
  for (const o of Object.values(plan.objects)) if (o.type === 'dep' && (!alive(o.from) || !alive(o.to))) delete plan.objects[o.id];
  const used = new Set(Object.values(plan.edges).flatMap((e) => [e.a.n, e.b.n]));
  for (const id of touched) if (plan.nodes[id]?.kind === 'point' && !used.has(id)) delete plan.nodes[id];
}

export { SIGNAL_KINDS, PORT_DEFS, refPos, portPos, dist };
