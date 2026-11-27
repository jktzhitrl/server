// Automatische Beschriftung (Namensvergabe). Rein, ohne DOM.
// Weichen: nach x (dann y) durchnummeriert; Signale: Präfix je Art, nach x; Bahnsteige: nach y;
// Gleise: durchgehende Fahrwege (Stamm/Wurzel, Gleispunkte, Kreuzungen) bilden ein Gleis; Hauptgleise zuerst, längste zuerst.
import { buildIndex, edgeGeom, linksOf, key } from './model.js';

const PREFIX = { Hp: 'S', Vr: 'V', Ls: 'N', Sh2: 'Sh', Ne5: 'Ne', Gs: 'Gs', AZ: 'AZ', PZB: 'PZ', Balise: 'B' };

function trackChains(plan, idx) {
  const parent = {}; const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const e of Object.values(plan.edges)) parent[e.id] = e.id;
  for (const e of Object.values(plan.edges)) for (const r of [e.a, e.b]) {
    // zum Gleis gehört, was durch einen Knoten geradeaus (stem↔straight, a↔b, w↔e) weiterführt
    for (const p2 of linksOf(plan.nodes[r.n], r.p)) {
      if (plan.nodes[r.n].kind === 'switch' && (r.p === 'branch' || p2 === 'branch')) continue;
      const o = idx.portEdge.get(r.n + ':' + p2); if (o) parent[find(o.id)] = find(e.id);
    }
  }
  const groups = {};
  for (const e of Object.values(plan.edges)) (groups[find(e.id)] ||= []).push(e);
  return Object.values(groups);
}

/** @returns Anzahl geänderter Namen */
export function autoLabel(plan, { overwrite = false } = {}) {
  const idx = buildIndex(plan); let n = 0;
  const set = (o, name) => { if (overwrite || !o.props.name) { if (o.props.name !== name) n++; o.props.name = name; } };
  const taken = (pred, pat) => new Set([...Object.values(plan.nodes), ...Object.values(plan.objects)].filter(pred).map((o) => o.props.name).filter((s) => pat.test(s || '')));

  const sw = Object.values(plan.nodes).filter((x) => x.kind === 'switch' || x.kind === 'crossing').sort((a, b) => a.x - b.x || a.y - b.y);
  let i = 0, used = overwrite ? new Set() : taken((o) => o.kind === 'switch' || o.kind === 'crossing', /^W\d+$/);
  for (const s of sw) { if (!overwrite && s.props.name) continue; do i++; while (used.has('W' + i)); set(s, 'W' + i); if (s.kind === 'switch' && !s.props.type) s.props.type = 'EW 1:9-190'; }

  const counters = {};
  const sigs = Object.values(plan.objects).filter((o) => o.type === 'signal')
    .map((o) => ({ o, x: objX(plan, o) })).sort((a, b) => a.x - b.x);
  const usedSig = new Set(Object.values(plan.objects).filter((o) => o.type === 'signal' && o.props.name).map((o) => o.props.name));
  for (const { o } of sigs) {
    if (!overwrite && o.props.name) continue;
    const pre = PREFIX[o.kind] || o.kind; let c = counters[pre] || 0, nm;
    do nm = pre + ++c; while (!overwrite ? usedSig.has(nm) : false);
    counters[pre] = c; set(o, nm); usedSig.add(nm);
  }

  const pl = Object.values(plan.objects).filter((o) => o.type === 'platform').sort((a, b) => objY(plan, a) - objY(plan, b));
  pl.forEach((o, k) => set(o, 'Bstg ' + (k + 1)));

  const chains = trackChains(plan, idx).map((es) => ({ es, len: es.reduce((s, e) => s + edgeGeom(plan, e).lenM, 0), haupt: es.some((e) => e.props.trackClass === 'haupt') }))
    .sort((a, b) => b.haupt - a.haupt || b.len - a.len);
  chains.forEach((c, k) => { for (const e of c.es) set(e, 'Gl. ' + (k + 1)); });
  return n;
}
const objX = (plan, o) => { const g = edgeGeom(plan, plan.edges[o.edge]); const t = o.t ?? 0.5; return g.a[0] + (g.b[0] - g.a[0]) * t; };
const objY = (plan, o) => { const g = edgeGeom(plan, plan.edges[o.edge]); return (g.a[1] + g.b[1]) / 2; };
