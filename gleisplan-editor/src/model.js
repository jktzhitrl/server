// Datenmodell: Graph aus Knoten (Gleispunkte, Weichen, Kreuzungen, Prellböcke),
// Kanten (Gleisabschnitte) und Objekten (Signale, Bahnsteige), die an Kanten hängen.
import { rotate, dist, lerp } from './geometry.js';

export const SCHEMA = 'gleisplan/1';
export const S = 24;  // halbe Weichenlänge (Planeinheiten; 1 Einheit = settings.mPerUnit m)
export const B = 16;  // seitlicher Versatz des Zweiggleises

/** Anschlusspunkte (Ports) je Knotenart, lokal (vor Drehung/Spiegelung). */
export const PORT_DEFS = {
  point:    { a: [0, 0], b: [0, 0] },
  buffer:   { a: [0, 0] },
  switch:   { stem: [-S, 0], straight: [S, 0], branch: [S, -B] },   // EW: Wurzel / Stamm / Zweig
  // Kreuzungsweichen: flaches X (w1→e2, w2→e1); w = Westseite, e = Ostseite, Index 1 = oben, 2 = unten
  crossing: { w1: [-S, -B / 2], e1: [S, -B / 2], w2: [-S, B / 2], e2: [S, B / 2] },  // EKW
  dkw:      { w1: [-S, -B / 2], e1: [S, -B / 2], w2: [-S, B / 2], e2: [S, B / 2] },  // DKW
};
/** Befahrbare Verbindungen innerhalb eines Knotens. */
const LINKS = {
  point: [['a', 'b']], buffer: [],
  switch: [['stem', 'straight'], ['stem', 'branch']],
  crossing: [['w1', 'e2'], ['w2', 'e1'], ['w2', 'e2']],                  // EKW: beide Kreuzungsfahrwege + Abzweig unten
  dkw: [['w1', 'e2'], ['w2', 'e1'], ['w1', 'e1'], ['w2', 'e2']],        // DKW: alle vier Fahrwege
};

// Richtwerte – vor fachlicher Verwendung gegen das aktuelle Regelwerk prüfen!
export const SWITCH_TYPES = {
  'EW 1:9-190':  { radius: 190, vBranch: 40 },
  'EW 1:12-500': { radius: 500, vBranch: 60 },
  'EW 1:14-760': { radius: 760, vBranch: 80 },
};

// Signalarten nach Ril 819.9002 (Abschnitte 4-8, 13, 18); blocks = begrenzt Durchrutschweg, protects = Flankenschutz-Einrichtung
export const SIGNAL_KINDS = {
  Hp:     { label: 'Hauptsignal (Ks)',              mast: true, blocks: true, protects: true, bedienung: true },
  Vr:     { label: 'Vorsignal (Ks)',                mast: true, bedienung: true },
  Ms:     { label: 'Mehrabschnittssignal (Ks)',     mast: true, blocks: true, protects: true, bedienung: true },
  Ls:     { label: 'Sperrsignal (Lichtsignal)',     mast: true, blocks: true, protects: true },
  Sh2:    { label: 'Schutzhalt',                    mast: true, protects: true },
  Zds:    { label: 'Zugdeckungssignal',             mast: true },
  Ne5:    { label: 'Haltetafel',                    mast: true },
  Gs:     { label: 'Gleissperre',                   protects: true },
  AZ:     { label: 'Radsensor (Achszählkontakt)' },
  PZB:    { label: 'Gleismagnet (PZB)' },
  Balise: { label: 'Datenpunkt (ETCS-Balise)' },
};

export const DEFAULT_SETTINGS = () => ({
  grid: 8, snap: true, mPerUnit: 1, kmUp: 1,
  // Platzhalter-Schwellen – konfigurierbar, nicht normativ geprüft:
  rules: { dWeg: 50, minGap: 4, minZw: 10, minRadiusHaupt: 300, minRadiusNeben: 180 },
});

export function newPlan() {
  return {
    schema: SCHEMA,
    meta: { title: 'Neuer Gleisplan', planNo: '', author: '', date: new Date().toISOString().slice(0, 10), regelwerk: 'Ril 819 (schematisch)' },
    settings: DEFAULT_SETTINGS(), seq: 0, nodes: {}, edges: {}, objects: {},
  };
}

export function normalizePlan(o) {
  if (!o || o.schema !== SCHEMA) throw new Error('Unbekanntes Dateiformat (erwartet: ' + SCHEMA + ')');
  const p = newPlan();
  p.meta = { ...p.meta, ...o.meta };
  p.settings = { ...p.settings, ...o.settings, rules: { ...p.settings.rules, ...(o.settings && o.settings.rules) } };
  p.nodes = o.nodes || {}; p.edges = o.edges || {}; p.objects = o.objects || {};
  let seq = o.seq || 0;
  for (const id of [...Object.keys(p.nodes), ...Object.keys(p.edges), ...Object.keys(p.objects)]) {
    const n = parseInt(id.replace(/\D/g, ''), 10); if (n > seq) seq = n;
  }
  p.seq = seq;
  for (const n of Object.values(p.nodes)) {
    if (!PORT_DEFS[n.kind]) throw new Error('Unbekannte Knotenart: ' + n.kind);
    n.props = n.props || {}; n.rot = n.rot || 0; n.mirror = !!n.mirror;
  }
  for (const [id, e] of Object.entries(p.edges)) {
    if (!p.nodes[e.a?.n] || !p.nodes[e.b?.n]) delete p.edges[id]; else e.props = e.props || {};
  }
  for (const [id, ob] of Object.entries(p.objects)) { if (!p.edges[ob.edge]) delete p.objects[id]; else ob.props = ob.props || {}; }
  return p;
}

// ---------- Ports & Topologie ----------
export const key = (r) => r.n + ':' + r.p;
export const TURNOUT_KINDS = ['switch', 'crossing', 'dkw'];
export const isTurnout = (n) => TURNOUT_KINDS.includes(n.kind);
export const portsOf = (node) => Object.keys(PORT_DEFS[node.kind]);
export const linksOf = (node, p) => LINKS[node.kind].filter((l) => l.includes(p)).map((l) => (l[0] === p ? l[1] : l[0]));

export function portPos(node, port) {
  let [x, y] = PORT_DEFS[node.kind][port];
  if (node.mirror) y = -y;
  [x, y] = rotate(x, y, node.rot || 0);
  return [node.x + x, node.y + y];
}
export const refPos = (plan, r) => portPos(plan.nodes[r.n], r.p);

/** Index: Port → Kante, Kante → Objekte. Nach jeder Änderung neu aufbauen (billig). */
export function buildIndex(plan) {
  const portEdge = new Map(), objs = new Map();
  for (const e of Object.values(plan.edges)) { portEdge.set(key(e.a), e); portEdge.set(key(e.b), e); objs.set(e.id, []); }
  for (const o of Object.values(plan.objects)) objs.get(o.edge)?.push(o);
  return { portEdge, objs };
}
export function edgeGeom(plan, e) {
  const a = refPos(plan, e.a), b = refPos(plan, e.b), len = dist(a, b);
  return { a, b, len, lenM: len * plan.settings.mPerUnit };
}
/** Lage eines Signals/Bahnsteigs auf seiner Kante. N = Normalenvektor zur gewählten Seite. */
export function objPose(plan, o, t = o.t) {
  const e = plan.edges[o.edge]; if (!e) return null;
  const g = edgeGeom(plan, e); const L = g.len || 1;
  const T = [(g.b[0] - g.a[0]) / L, (g.b[1] - g.a[1]) / L];
  const sd = o.side >= 0 ? 1 : -1;
  return { pos: lerp(g.a, g.b, t), T, N: [-T[1] * sd, T[0] * sd], g, e };
}
export function elementPos(plan, id) {
  if (plan.nodes[id]) return [plan.nodes[id].x, plan.nodes[id].y];
  if (plan.edges[id]) { const g = edgeGeom(plan, plan.edges[id]); return lerp(g.a, g.b, 0.5); }
  const o = plan.objects[id]; if (o) return objPose(plan, o, o.t ?? ((o.t0 + o.t1) / 2))?.pos;
  return null;
}

/** Kilometrierung: Anker (node.props.km) werden entlang des Graphen propagiert.
 *  Schematisch: Vorzeichen folgt der x-Richtung (settings.kmUp = +1 → km steigt nach rechts). */
export function computeKm(plan, idx) {
  const m = plan.settings.mPerUnit / 1000, up = plan.settings.kmUp || 1;
  const km = new Map(), q = [];
  for (const n of Object.values(plan.nodes)) {
    const k = parseFloat(n.props.km);
    if (!Number.isFinite(k)) continue;
    for (const p of portsOf(n)) if (!km.has(n.id + ':' + p)) { km.set(n.id + ':' + p, k); q.push({ n: n.id, p }); }
  }
  while (q.length) {
    const r = q.shift(), k0 = km.get(key(r)), pos = refPos(plan, r), next = [];
    for (const p2 of linksOf(plan.nodes[r.n], r.p)) next.push({ n: r.n, p: p2 });
    const e = idx.portEdge.get(key(r));
    if (e) next.push(key(e.a) === key(r) ? e.b : e.a);
    for (const t of next) {
      if (km.has(key(t))) continue;
      const p2 = refPos(plan, t), s = (p2[0] - pos[0] >= 0 ? 1 : -1) * up;
      km.set(key(t), k0 + s * dist(pos, p2) * m); q.push(t);
    }
  }
  return km;
}
export const nodeKm = (km, node) => km.get(node.id + ':' + portsOf(node)[0]);
export const fmtKm = (k) => (k == null ? '' : Math.floor(k + 1e-9) + ',' + String(Math.round((k - Math.floor(k + 1e-9)) * 1000)).padStart(3, '0'));
