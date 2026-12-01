// Datenmodell: Graph aus Knoten (Gleispunkte, Weichen, Kreuzungen, Prellböcke),
// Kanten (Gleisabschnitte) und Objekten (Signale, Bahnsteige), die an Kanten hängen.
import { rotate, dist, lerp } from './geometry.js';
import { ZUSATZ as _ZUSATZ } from './symbols.js';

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
  // Elemente ohne Gleisanschluss (nur Planinhalt)
  schluessel: {}, building: {}, label: {}, sym: {},
};
/** Befahrbare Verbindungen innerhalb eines Knotens. */
const LINKS = {
  point: [['a', 'b']], buffer: [],
  switch: [['stem', 'straight'], ['stem', 'branch']],
  crossing: [['w1', 'e2'], ['w2', 'e1'], ['w2', 'e2']],                  // EKW: beide Kreuzungsfahrwege + Abzweig unten
  dkw: [['w1', 'e2'], ['w2', 'e1'], ['w1', 'e1'], ['w2', 'e2']],        // DKW: alle vier Fahrwege
  schluessel: [], building: [], label: [], sym: [],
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
  // Nebensignale, Orientierungszeichen, Langsamfahrsignale, Rangier-/Zugpersonalsignale (9002 Abschn. 6, 8–11, 9)
  Ne14:   { label: 'ETCS-Halt-Tafel (Ne 14)',      mast: true, blocks: true, protects: true },
  Bkz:    { label: 'Blockkennzeichen',             mast: true },
  Trapez: { label: 'Trapeztafel',                  mast: true },
  Vtafel: { label: 'Vorsignaltafel',               mast: true },
  Rht:    { label: 'Rangierhalttafel',             mast: true },
  Wz:     { label: 'Wartezeichen',                 mast: true },
  Abf:    { label: 'Abfahrsignal (Zp)',            mast: true },
  LfA:    { label: 'Anfangsscheibe (Lf)',          mast: true },
  LfE:    { label: 'Endscheibe (Lf)',              mast: true },
  LfB:    { label: 'Langsamfahrbeginnscheibe',     mast: true },
  Lfs:    { label: 'Langsamfahrscheibe',           mast: true },
  GAnk:   { label: 'Geschwindigkeits-Ankündesignal', mast: true },
  GTafel: { label: 'Geschwindigkeitstafel',        mast: true },
  LZB:    { label: 'LZB-Bereichskennzeichen',      mast: true },
  ZBS:    { label: 'ZBS-Bereichskennzeichen',      mast: true },
  PZBBU:  { label: 'PZB-BÜ',                       mast: true },
  OB:     { label: 'Ortsstellbereich',             mast: true },
  // Nebensignale (Ne/So), Zugpersonal, Schutz-/Rangiersignale, Weichensignale (A01 Abschn. 7–9)
  Ne3:    { label: 'Vorsignalbaken (Ne 3)',           mast: true },
  Ne4:    { label: 'Schachbretttafel (Ne 4)',         mast: true },
  Ne6:    { label: 'Haltepunkttafel (Ne 6)',          mast: true },
  Ne12:   { label: 'Ankündigungsbake Rückfallweiche (Ne 12)', mast: true },
  Ne13:   { label: 'Überwachungssignal Rückfallweiche (Ne 13)', mast: true },
  So1:    { label: 'Endtafel (So 1)',                 mast: true },
  So19:   { label: 'Hauptsignalbaken (So 19)',        mast: true },
  So106:  { label: 'Kreuztafel (So 106)',             mast: true },
  Bremsprobe: { label: 'Bremsprobesignal',            mast: true },
  Sigmelder:  { label: 'Signalhaltmelder',            mast: true },
  Fahrtanz:   { label: 'Fahrtanzeiger',               mast: true },
  Nachschieben: { label: 'Nachschieben einstellen',   mast: true },
  WzSh:   { label: 'Wartezeichen mit Sh 1/Ra 12',     mast: true },
  Sh1form:  { label: 'Sperrsignal Sh 0/Sh 1 (Formsignal)', mast: true, blocks: true, protects: true },
  Sh1licht: { label: 'Sperrsignal Sh 0/Sh 1 (Lichtsignal)', mast: true, blocks: true, protects: true },
  Wn12:   { label: 'Weichensignal Wn 1/2',            mast: true },
  Wn3456: { label: 'Weichensignal Wn 3/4/5/6',        mast: true },
  // Zusatzsignale alleinstehend (Zs)
  Zs2:    { label: 'Richtungsanzeiger (Zs 2)',        mast: true },
  Zs3:    { label: 'Geschwindigkeitsanzeiger (Zs 3)', mast: true },
  Zs3v:   { label: 'Geschwindigkeitsvoranzeiger (Zs 3v)', mast: true },
  Zs6:    { label: 'Gleiswechselanzeiger (Zs 6)',     mast: true },
  // Bahnübergang (BÜ-Sicherung)
  BueUeb: { label: 'Überwachungssignal Bü 0/1',       mast: true },
  Raute:  { label: 'Rautentafel (Bü 2)',              mast: true },
  Merktafel: { label: 'Merk-/Warntafel (Bü 3, So 15)', mast: true },
  Merkpfahl: { label: 'Merkpfahl (So 14)',            mast: true },
  BueK:   { label: 'Bü-Kennzeichentafel',             mast: true },
  BueA:   { label: 'Bü-Ankündetafel',                 mast: true },
  BueB:   { label: 'BüBü-Tafel',                      mast: true },
  BueAWh: { label: 'Bü-Ankündetafel-Wiederholer',     mast: true },
  // Ortung und Zugeinwirkung auf dem Gleis
  Schienenkontakt: { label: 'Schienenkontakt' },
  IsolSchiene:     { label: 'Isolierte Schiene' },
  GSK:             { label: 'Gleisstromkreis (NF/TF, Grenze)' },
  Schleife:        { label: 'Fahrzeugsensor / Schleife' },
};
// Zusatzsignale an Ks-Signalen (9002 Abschn. 5)
export const ZUSATZ = _ZUSATZ;   // vollständige Liste: siehe symbols.js
export const BUFFER_ARTEN = { fest: 'Festprellbock / Kopframpe', brems: 'Bremsprellbock', kreuz: 'Schwellenkreuz', beweglich: 'Beweglicher Prellbock', sonst: 'Sonstige (Drehscheibe, Schiebebühne)' };
export const LINIEN = { stellbereich: 'Stellbereichsgrenze', nahstell: 'Nahstellbereichsgrenze', grenze: 'Infrastruktur-/sonstige Grenze', kabel: 'LST-Kabeltrasse', fernmelde: 'Fernmeldekabeltrasse', gemeinschaft: 'Gemeinschaftskabeltrasse', wand: '(Schutz-)Wand', bereich: 'Sonstiger technischer Bereich' };

export const DEFAULT_SETTINGS = () => ({
  grid: 8, snap: true, mPerUnit: 1, kmUp: 1,
  // Platzhalter-Schwellen – konfigurierbar, nicht normativ geprüft:
  rules: { bremsweg: 0, zsRef: 100, dWeg: 50, minGap: 4, minZw: 10, minRadiusHaupt: 300, minRadiusNeben: 180 },
});

export function newPlan() {
  return {
    schema: SCHEMA,
    meta: { title: 'Neuer Gleisplan', planNo: '', author: '', date: new Date().toISOString().slice(0, 10), regelwerk: 'Ril 819 (schematisch)' },
    settings: DEFAULT_SETTINGS(), seq: 0, nodes: {}, edges: {}, objects: {}, fahrplan: null,
  };
}

export function normalizePlan(o) {
  if (!o || o.schema !== SCHEMA) throw new Error('Unbekanntes Dateiformat (erwartet: ' + SCHEMA + ')');
  const p = newPlan();
  p.meta = { ...p.meta, ...o.meta };
  p.settings = { ...p.settings, ...o.settings, rules: { ...p.settings.rules, ...(o.settings && o.settings.rules) } };
  p.nodes = o.nodes || {}; p.edges = o.edges || {}; p.objects = o.objects || {}; p.fahrplan = o.fahrplan || null;   // Fahrplan wird in fahrplan.js normalisiert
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
  const exists = (id) => !!(p.nodes[id] || p.edges[id] || p.objects[id]);
  for (const [id, ob] of Object.entries(p.objects)) {
    ob.props = ob.props || {};
    if (ob.type === 'line') continue;
    if (ob.type === 'dep') { if (!exists(ob.from) || !exists(ob.to)) delete p.objects[id]; continue; }
    if (!p.edges[ob.edge]) delete p.objects[id];
  }
  return p;
}

// ---------- Ports & Topologie ----------
export const key = (r) => r.n + ':' + r.p;
export const TURNOUT_KINDS = ['switch', 'crossing', 'dkw'];
export const isTurnout = (n) => TURNOUT_KINDS.includes(n.kind);
export const portsOf = (node) => Object.keys(PORT_DEFS[node.kind]);
export const linksOf = (node, p) => {
  let L = LINKS[node.kind];
  if (node.kind === 'crossing' && node.props?.flach) L = L.filter((l) => !(l.includes('w2') && l.includes('e2')));   // Flachkreuzung: nur Kreuzungsfahrwege
  return L.filter((l) => l.includes(p)).map((l) => (l[0] === p ? l[1] : l[0]));
};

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
  const o = plan.objects[id];
  if (o?.type === 'line') return [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
  if (o?.type === 'dep') { const a = elementPos(plan, o.from), b = elementPos(plan, o.to); return a && b ? [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 26] : null; }
  if (o) return objPose(plan, o, o.t ?? ((o.t0 + o.t1) / 2))?.pos;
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
