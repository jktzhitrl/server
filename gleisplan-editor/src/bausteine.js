// Bausteine: fertige Anlagenteile per Klick einfügen (Gleisharfe, Ausweichstelle, Gleisverbindung, Abzweig). Rein, ohne DOM.
// Geometrie: Weichen-Zweig liegt B = 16 Einheiten neben dem Stammgleis, deshalb sind parallele Gleise 16 Einheiten auseinander.
import { S, B, newPlan, buildIndex, SIGNAL_KINDS } from './model.js';
import { addNode, addEdge, placeObject } from './ops.js';
import { autoLabel } from './autolabel.js';
import { ergaenzeZusatz } from './zusatz.js';
import { renderPlan } from './renderer.js';
import { planBounds } from './export.js';

const r8 = (v) => Math.round(v / 8) * 8;
const TYPE = 'EW 1:9-190';

export function ctx(p) {
  const C = new Set(), reg = (o) => { C.add(o.id); return o; };
  const pt = (x, y) => reg(addNode(p, 'point', x, y, { props: { anschluss: true } }));
  const sw = (x, y, rot, mirror) => reg(addNode(p, 'switch', x, y, { rot, mirror, props: { type: TYPE } }));
  const E = (a, b, cls) => reg(addEdge(p, a, b, { trackClass: cls }));
  const sg = (e, t, side, kind, dir) => reg(placeObject(p, 'signal', e.id, t, side, { kind, dir, props: {} }));
  const R = (n, q) => ({ n: n.id, p: q });
  /** Flankenschutz im Zweiggleis einer Weiche sicherstellen (Sperrsignal, wenn dort noch nichts schützt). */
  const protect = (swNode) => {
    const idx = buildIndex(p), e = idx.portEdge.get(swNode.id + ':branch'); if (!e) return;
    if ((idx.objs.get(e.id) || []).some((o) => SIGNAL_KINDS[o.kind]?.protects)) return;
    const first = e.a.n === swNode.id;
    sg(e, first ? 0.2 : 0.8, -1, 'Ls', first ? -1 : 1);
  };
  return { C, pt, sw, E, sg, R, protect };
}

/** Bahnhof mit n Gleisen: Hauptgleis unten, Nebengleise darüber, an beiden Köpfen Weichen in Gleisharfe. */
export function harfe(p, x0, y0, { gleise = 3, laenge = 640, signale = true } = {}) {
  const n = Math.max(2, Math.min(8, Math.round(gleise))), step = 2 * S + 16, minLen = 160 + 2 * (n - 2) * step + 2 * S + 40, len = Math.max(r8(laenge), Math.ceil(minLen / 8) * 8);
  const { C, pt, sw, E, sg, R, protect } = ctx(p), yT = (i) => y0 - B * i;
  const P0 = pt(x0, y0), P1 = pt(x0 + len, y0), W = [], V = [];
  for (let i = 1; i < n; i++) { W[i] = sw(x0 + 80 + (i - 1) * step, yT(i - 1), 0, false); V[i] = sw(x0 + len - 80 - (i - 1) * step, yT(i - 1), 180, true); }
  const eL = E(R(P0, 'a'), R(W[1], 'stem'), 'haupt'), long = [], eR = (long[0] = E(R(W[1], 'straight'), R(V[1], 'straight'), 'haupt'), E(R(V[1], 'stem'), R(P1, 'a'), 'haupt'));
  for (let i = 1; i <= n - 2; i++) { E(R(W[i], 'branch'), R(W[i + 1], 'stem'), 'neben'); long[i] = E(R(W[i + 1], 'straight'), R(V[i + 1], 'straight'), 'neben'); E(R(V[i + 1], 'stem'), R(V[i], 'branch'), 'neben'); }
  long[n - 1] = E(R(W[n - 1], 'branch'), R(V[n - 1], 'branch'), 'neben');
  if (signale) {
    sg(eL, 0.5, 1, 'Hp', 1); sg(eR, 0.5, 1, 'Hp', -1);                                   // Einfahrsignale
    for (let i = 0; i < n; i++) { const side = i === 0 ? 1 : -1; sg(long[i], 0.93, side, 'Hp', 1); sg(long[i], 0.07, side, 'Hp', -1); }   // Ausfahrsignale je Gleis
    protect(W[1]); protect(V[1]);
  }
  C.ends = [P0, P1]; C.long = long; C.len = len; C.n = n;   // für den Generator (bauplan.js)
  return C;
}

/** Gleisverbindung zwischen zwei parallelen Gleisen: zwei Weichen (Abstand 32) oder eine DKW (Abstand 16). */
function ueberleitung(p, x0, y0, { art = 'ew', laenge = 400, signale = true } = {}) {
  const len = Math.max(r8(laenge), 240), { C, pt, sw, E, sg, R, protect } = ctx(p);
  if (art === 'dkw') {
    const d = addNode(p, 'dkw', x0 + len / 2, y0, {}); C.add(d.id);
    const a1 = pt(x0, y0 - 8), a2 = pt(x0, y0 + 8), b1 = pt(x0 + len, y0 - 8), b2 = pt(x0 + len, y0 + 8);
    E(R(a1, 'a'), R(d, 'w1'), 'haupt'); E(R(a2, 'a'), R(d, 'w2'), 'haupt'); E(R(d, 'e1'), R(b1, 'a'), 'haupt'); E(R(d, 'e2'), R(b2, 'a'), 'haupt');
    return C;
  }
  const yl = y0 + 16, yu = y0 - 16, xa = x0 + r8(len * 0.3), xb = x0 + r8(len * 0.7);
  const L0 = pt(x0, yl), L1 = pt(x0 + len, yl), U0 = pt(x0, yu), U1 = pt(x0 + len, yu), A = sw(xa, yl, 0, false), Bw = sw(xb, yu, 180, false);
  E(R(L0, 'a'), R(A, 'stem'), 'haupt'); E(R(A, 'straight'), R(L1, 'a'), 'haupt'); E(R(U0, 'a'), R(Bw, 'straight'), 'haupt'); E(R(Bw, 'stem'), R(U1, 'a'), 'haupt');
  const con = E(R(A, 'branch'), R(Bw, 'branch'), 'neben');
  if (signale) { sg(con, 0.12, -1, 'Ls', -1); sg(con, 0.88, -1, 'Ls', 1); }
  return C;
}

/** Abzweig vom Hauptgleis: Stumpfgleis mit Prellbock oder Abzweig als Streckenanschluss. */
function abzweig(p, x0, y0, { ende = 'stumpf', laenge = 400, signale = true } = {}) {
  const len = Math.max(r8(laenge), 240), { C, pt, sw, E, sg, R } = ctx(p), xw = x0 + r8(len * 0.3);
  const P0 = pt(x0, y0), P1 = pt(x0 + len, y0), W = sw(xw, y0, 0, false);
  const eIn = E(R(P0, 'a'), R(W, 'stem'), 'haupt'); E(R(W, 'straight'), R(P1, 'a'), 'haupt');
  let end;
  if (ende === 'stumpf') { end = addNode(p, 'buffer', x0 + len - 40, y0 - B, { props: { art: 'fest' } }); C.add(end.id); } else end = pt(x0 + len, y0 - B);
  const eB = E(R(W, 'branch'), R(end, 'a'), 'neben');
  if (signale) { sg(eIn, 0.5, 1, 'Hp', 1); sg(eB, 0.15, -1, 'Ls', -1); }
  return C;
}

export const BAUSTEINE = [
  { id: 'harfe', label: 'Bahnhof (Gleisharfe)', desc: 'Hauptgleis mit mehreren Nebengleisen; Weichen an beiden Köpfen, auf Wunsch mit Ein- und Ausfahrsignalen und Flankenschutz.',
    params: [{ k: 'gleise', label: 'Anzahl Gleise', def: 3, min: 2, max: 8 }, { k: 'laenge', label: 'Länge [Einheiten]', def: 640, min: 240, max: 4000, step: 8 }, { k: 'signale', label: 'Mit Signalen', type: 'check', def: true }, { k: 'zusatz', label: 'Mit Zusatzanzeigern (Zs 3)', type: 'check', def: true }], build: harfe },
  { id: 'ausweich', label: 'Ausweichstelle', desc: 'Zwei Gleise (Hauptgleis und Überholgleis) mit Weichen an beiden Enden.',
    params: [{ k: 'laenge', label: 'Länge [Einheiten]', def: 480, min: 240, max: 4000, step: 8 }, { k: 'signale', label: 'Mit Signalen', type: 'check', def: true }, { k: 'zusatz', label: 'Mit Zusatzanzeigern (Zs 3)', type: 'check', def: true }], build: (p, x, y, o) => harfe(p, x, y, { ...o, gleise: 2 }) },
  { id: 'verbindung', label: 'Gleisverbindung', desc: 'Verbindung zwischen zwei parallelen Gleisen: mit zwei Weichen (Sperrsignale zum Flankenschutz) oder mit einer Doppelten Kreuzungsweiche.',
    params: [{ k: 'art', label: 'Bauart', type: 'select', def: 'ew', options: [['ew', 'zwei Weichen'], ['dkw', 'Doppelte Kreuzungsweiche']] }, { k: 'laenge', label: 'Länge [Einheiten]', def: 400, min: 240, max: 4000, step: 8 }, { k: 'signale', label: 'Mit Sperrsignalen (nur Weichen)', type: 'check', def: true }], build: ueberleitung },
  { id: 'abzweig', label: 'Abzweig', desc: 'Weiche im Hauptgleis mit Abzweig als Stumpfgleis (mit Prellbock) oder als offener Streckenanschluss.',
    params: [{ k: 'ende', label: 'Abzweig endet als', type: 'select', def: 'stumpf', options: [['stumpf', 'Stumpfgleis mit Prellbock'], ['strecke', 'Streckenanschluss']] }, { k: 'laenge', label: 'Länge [Einheiten]', def: 400, min: 240, max: 4000, step: 8 }, { k: 'signale', label: 'Mit Signalen', type: 'check', def: true }, { k: 'zusatz', label: 'Mit Zusatzanzeigern (Zs 3)', type: 'check', def: true }], build: abzweig },
];
export const defaults = (b) => Object.fromEntries(b.params.map((q) => [q.k, q.def]));

/** Fügt einen Baustein ein (linke Kante bei x, Hauptgleis auf Höhe y), benennt neue Elemente und liefert deren IDs. */
export function insertBaustein(plan, id, x, y, params = {}) {
  const b = BAUSTEINE.find((q) => q.id === id); if (!b) throw new Error('Unbekannter Baustein: ' + id);
  const ids = b.build(plan, x, y, { ...defaults(b), ...params });
  autoLabel(plan, { only: ids });
  if (params.zusatz !== false && (params.signale ?? true)) ergaenzeZusatz(plan, { only: ids });   // Zs 3 an Hauptsignalen mit abzweigendem Fahrweg
  return ids;
}
/** Miniatur für die Vorschau (SVG-Markup). */
export function previewSvg(id, params, w = 440, h = 170) {
  const p = newPlan(); insertBaustein(p, id, 0, 0, params);
  const bb = planBounds(p), vw = bb.x1 - bb.x0, vh = bb.y1 - bb.y0, px = Math.max(vw / w, vh / h);
  return `<svg viewBox="${bb.x0} ${bb.y0} ${vw} ${vh}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet">${renderPlan(p, { px, idx: buildIndex(p) })}</svg>`;
}
