// Betriebsstellen aus dem Fahrplan ableiten und als Gleisplan aufbauen. Rein, ohne DOM.
// Schritt 1 (analyse): je Betriebsstelle ermitteln, was der Betrieb verlangt (Haltepunkt, Bahnhof mit n Gleisen, Endbahnhof).
// Schritt 2 (baue): die Betriebsstellen nach Kilometer anordnen, mit Streckengleisen verbinden, beschriften.
import { sortedStations, sectionKey, checkFahrplan, normalizeFahrplan } from './fahrplan.js';
import { addNode, addEdge, placeObject, nextName, convertToBuffer } from './ops.js';
import { ctx } from './bausteine.js';
import { S, B, edgeGeom } from './model.js';
import { autoLabel } from './autolabel.js';
import { ergaenzeZusatz, ergaenzeVorsignale } from './zusatz.js';
import { planBounds } from './export.js';

export const ART = { wechsel: 'Bahnhof (Übergang ein-/zweigleisig)', durch: 'Durchfahrt / Blockstelle', hp: 'Haltepunkt', bf: 'Bahnhof', kreuz: 'Kreuzungsbahnhof', ueber: 'Überholbahnhof', wende: 'Wendebahnhof', end: 'Endbahnhof', abzw: 'Abzweigstelle' };
const HP_ANKUENDIGUNG_M = 400;   // Abstand der Haltepunkttafel (Ne 6) vor dem Bahnsteig [m] (Platzhalter)
const BLOCK_M = 2000;   // Regelabstand der Blocksignale auf freier Strecke [m] (Platzhalter, einstellbar)
const GAP = 160, BF_LEN = 760, HP_LEN = 200, DU_LEN = 96;
const r8 = (v) => Math.round(v / 8) * 8;
/** Anzeigename der Anlage (Haltepunkt mit zwei Gleisen = zweigleisiger Haltepunkt). */
export const artName = (r) => (r.art === 'hp' && r.gleise >= 2 ? 'Haltepunkt (zweigleisig)' : r.art === 'durch' && r.gleise >= 2 ? 'Durchfahrt (zweigleisig)' : ART[r.art]);

/**
 * Betriebsstelle mit n Gleisen: immer zwei durchgehende Hauptgleise (Gleis in der Mitte, y0 und y0−B), die weiteren Gleise liegen
 * beidseitig davon (unten und oben) und zweigen über Weichenketten (Gleisharfe) von den Hauptgleisen ab. bl/br = Streckengleise
 * links/rechts (1 oder 2): bei 2 laufen beide Hauptgleise gerade nach außen, bei 1 werden sie über eine Weiche zusammengeführt.
 * Ein Gleis (n = 1): nur Hauptgleis. Liefert Anschlusspunkte (LE/RE je Streckengleis), die Gleiskanten (long, von unten nach oben) und die Länge.
 */
const HEAD = 150;   // Abstand erste Weiche – Streckenanschluss: Platz für Einfahrsignal samt Zusatzanzeigern
const GL = 32;   // Gleisabstand im Bahnhof (Platz für Signalnamen, Bahnsteigtexte und Gleisnummern zwischen den Gleisen)
function station(p, x0, y0, { n = 1, bl = 1, br = 1, laenge = BF_LEN, signale = true, kopf = null, art = null, cL = 0, cR = 0, gw = false } = {}) {
  n = Math.max(1, n, bl, br);
  const strecke = (art === 'hp' || art === 'durch') && n < 3;   // Haltepunkt/Durchfahrt auf der Strecke: keine Ein-/Ausfahrsignale
  const mains = n >= 2 ? 2 : 1, extra = Math.max(0, n - mains), nA = Math.ceil(extra / 2), nB = Math.floor(extra / 2);   // oben nA, unten nB Zusatzgleise
  const bL = bl >= 2 ? 1 : 0, bR = br >= 2 ? 1 : 0, s0L = mains === 2 && !bL ? 1 : 0, s0R = mains === 2 && !bR ? 1 : 0;   // s0: Zusammenführung der Hauptgleise zur eingleisigen Strecke
  const nSwL = s0L + Math.max(nA, nB), nSwR = s0R + Math.max(nA, nB);
  const XS = 96, offL = XS * cL, offR = XS * cR;   // Zusatzstrecken (Knotenbahnhof): je Abzweigweiche XS Platz vor dem Weichenbereich
  const gwL = gw && signale && !strecke && mains === 2 && bl >= 2 && !cL, gwR = gw && signale && !strecke && mains === 2 && br >= 2 && !cR;   // Gleiswechsel gleich hinter dem Einfahrsignal
  const HL = HEAD + (gwL ? GW_KOPF : 0), HR = HEAD + (gwR ? GW_KOPF : 0);
  const step = 2 * S + 24, len = (mains >= 2 ? Math.max(r8(laenge) + (HL - HEAD) + (HR - HEAD), Math.ceil((HL + HR + 0 + (Math.max(0, nSwL - 1) + Math.max(0, nSwR - 1)) * step + 2 * S + 140) / 8) * 8) : Math.max(r8(laenge), 96)) + offL + offR;
  const { C, pt, sw, E, sg, R, protect } = ctx(p), Y = (t) => y0 - GL * t;   // t = Gleislage: 0 = Hauptgleis unten, 1 = Hauptgleis oben, ≥2 oben, <0 unten
  const LE = [], RE = [];
  for (let i = 0; i <= bL; i++) LE[i] = pt(x0, Y(i));
  for (let i = 0; i <= bR; i++) RE[i] = pt(x0 + len, Y(i));
  const lift = (prt, x, t, dir, art) => { const q = pt(x + dir * 24, Y(t)); delete q.props.anschluss; q.props.gelenk = true; if (dir > 0) E(prt, R(q, 'a'), art); else E(R(q, 'a'), prt, art); return R(q, 'a'); };   // Zweigende auf die Gleislage t heben
  const frei = [], zweige = [];   // frei: Kanten der Zusatzstrecken (ohne Gleisnummer); zweige: Anschlusszweige für Signale
  // Zusatzstrecken (Knotenbahnhof): Abzweigweichen vor dem Kopf, jeder Zweig endet als Streckenanschluss (eine weitere Strecke)
  const headL = [R(LE[0], 'a')], headR = [R(RE[0], 'a')];
  if (bL) headL[1] = R(LE[1], 'a'); if (bR) headR[1] = R(RE[1], 'a');
  if (cL) {
    const X = []; for (let j = 1; j <= cL; j++) X[j] = sw(x0 + offL - 48 - XS * (j - 1), Y(bL), 180, bL === 1 || j % 2 === 1);
    frei.push(E(R(LE[bL], 'a'), R(X[cL], 'straight'), 'haupt'));
    for (let j = cL; j >= 2; j--) frei.push(E(R(X[j], 'stem'), R(X[j - 1], 'straight'), 'haupt'));
    for (let j = 1; j <= cL; j++) { const up = bL === 1 || j % 2 === 1, e = E(R(X[j], 'branch'), R(pt(x0 + offL - 48 - XS * (j - 1) - S - 130, Y(bL) + (up ? -B : B)), 'a'), 'haupt'); frei.push(e); zweige.push(e); }
    headL[bL] = R(X[1], 'stem');
  }
  if (cR) {
    const Z = []; for (let j = 1; j <= cR; j++) Z[j] = sw(x0 + len - offR + 48 + XS * (j - 1), Y(bR), 0, !(bR === 1 || j % 2 === 1));
    for (let j = 1; j < cR; j++) frei.push(E(R(Z[j], 'straight'), R(Z[j + 1], 'stem'), 'haupt'));
    frei.push(E(R(Z[cR], 'straight'), R(RE[bR], 'a'), 'haupt'));
    for (let j = 1; j <= cR; j++) { const up = bR === 1 || j % 2 === 1, e = E(R(Z[j], 'branch'), R(pt(x0 + len - offR + 48 + XS * (j - 1) + S + 130, Y(bR) + (up ? -B : B)), 'a'), 'haupt'); frei.push(e); zweige.push(e); }
    headR[bR] = R(Z[1], 'stem');
  }
  // Weichen des Gleisharfen-Kopfes: links 0°, rechts 180°; „oben“ = Zweig nach oben, „unten“ = Zweig nach unten
  const xL = (i) => x0 + offL + HL + i * step, xR = (i) => x0 + len - offR - HR - i * step;
  const JL = s0L ? sw(xL(0), Y(0), 0, false) : null, JR = s0R ? sw(xR(0), Y(0), 180, true) : null;       // Hauptgleis oben ↔ unten zusammenführen
  const AL = [], AR = [], BL = [], BR = [];
  for (let k = 1; k <= nA; k++) { AL[k] = sw(xL(s0L + k - 1), Y(k), 0, false); AR[k] = sw(xR(s0R + k - 1), Y(k), 180, true); }          // oben: Weiche k liegt auf Gleislage k
  for (let k = 1; k <= nB; k++) { BL[k] = sw(xL(s0L + k - 1), Y(-(k - 1)), 0, true); BR[k] = sw(xR(s0R + k - 1), Y(-(k - 1)), 180, false); }   // unten: Weiche k liegt auf Gleislage −(k−1)
  for (const w of [JL, JR, ...AL, ...AR, ...BL, ...BR]) if (w) w.props.schutzHinten = true;   // Flankenschutz durch das Signal hinter dem kurzen Zweig, nicht in der Weiche
  const zL = [], zR = [];   // erste Kante hinter dem Gleiswechsel (Zwischensignal)
  let gwLo = null, gwRo = null;
  const LS = {}, RS = {}, eIn = {}, eOut = {};   // Anfang/Ende des durchgehenden Teils je Gleislage; eIn/eOut: erste Kante am Streckenanschluss (Einfahrsignal)
  if (gwL) { gwLo = gleiswechselDkw(p, x0 + GW_RAND + 48, y0); gwLo.C.forEach((id) => C.add(id)); frei.push(...gwLo.edges); for (let m = 0; m <= 1; m++) { eIn[m] = E(headL[m], gwLo.links[m], 'haupt'); headL[m] = gwLo.rechts[m]; } }
  if (gwR) { gwRo = gleiswechselDkw(p, x0 + len - GW_RAND - 48, y0); gwRo.C.forEach((id) => C.add(id)); frei.push(...gwRo.edges); for (let m = 0; m <= 1; m++) { eOut[m] = E(gwRo.rechts[m], headR[m], 'haupt'); headR[m] = gwRo.links[m]; } }
  // --- links: Hauptgleis unten (Lage 0): Zusammenführung, dann Weiche nach unten
  { let prev = headL[0]; const chain = [JL, BL[1]].filter(Boolean);
    for (const w of chain) { const e = E(prev, R(w, 'stem'), 'haupt'); if (!eIn[0]) eIn[0] = e; if (gwL && !zL[0]) zL[0] = e; prev = R(w, 'straight'); }
    LS[0] = prev; }
  // --- links: Hauptgleis oben (Lage 1)
  if (mains === 2) {
    let prev = bL ? headL[1] : R(JL, 'branch'); const first = AL[1];
    if (first) { const e = E(prev, R(first, 'stem'), 'haupt'); if (bL && !eIn[1]) eIn[1] = e; if (gwL && !zL[1]) zL[1] = e; prev = R(first, 'straight'); }
    else if (!bL) prev = lift(prev, xL(0) + S, 1, 1, 'haupt');
    else if (!eIn[1]) eIn[1] = null;
    LS[1] = prev;
  }
  for (let k = 1; k <= nA; k++) { const prev = R(AL[k], 'branch'); if (k < nA) { E(prev, R(AL[k + 1], 'stem'), 'neben'); LS[1 + k] = R(AL[k + 1], 'straight'); } else LS[1 + k] = lift(prev, xL(s0L + k - 1) + S, 1 + k, 1, 'neben'); }
  for (let k = 1; k <= nB; k++) { const prev = R(BL[k], 'branch'); if (k < nB) { E(prev, R(BL[k + 1], 'stem'), 'neben'); LS[-k] = R(BL[k + 1], 'straight'); } else LS[-k] = lift(prev, xL(s0L + k - 1) + S, -k, 1, 'neben'); }
  // --- rechts (gespiegelt; a = Weiche, b = außen, damit dir −1 = nach links gilt)
  { let prev = headR[0]; const chain = [JR, BR[1]].filter(Boolean);
    for (const w of chain) { const e = E(R(w, 'stem'), prev, 'haupt'); if (!eOut[0]) eOut[0] = e; if (gwR && !zR[0]) zR[0] = e; prev = R(w, 'straight'); }
    RS[0] = prev; }
  if (mains === 2) {
    let prev = bR ? headR[1] : R(JR, 'branch'); const first = AR[1];
    if (first) { const e = E(R(first, 'stem'), prev, 'haupt'); if (bR && !eOut[1]) eOut[1] = e; if (gwR && !zR[1]) zR[1] = e; prev = R(first, 'straight'); }
    else if (!bR) prev = lift(prev, xR(0) - S, 1, -1, 'haupt');
    RS[1] = prev;
  }
  for (let k = 1; k <= nA; k++) { const prev = R(AR[k], 'branch'); if (k < nA) { E(R(AR[k + 1], 'stem'), prev, 'neben'); RS[1 + k] = R(AR[k + 1], 'straight'); } else RS[1 + k] = lift(prev, xR(s0R + k - 1) - S, 1 + k, -1, 'neben'); }
  for (let k = 1; k <= nB; k++) { const prev = R(BR[k], 'branch'); if (k < nB) { E(R(BR[k + 1], 'stem'), prev, 'neben'); RS[-k] = R(BR[k + 1], 'straight'); } else RS[-k] = lift(prev, xR(s0R + k - 1) - S, -k, -1, 'neben'); }
  // --- durchgehende Gleiskanten, von unten nach oben
  const lagen = []; for (let t = -nB; t <= mains - 1 + nA; t++) lagen.push(t);
  const long = lagen.map((t) => E(LS[t], RS[t], t === 0 || t === 1 ? 'haupt' : 'neben'));
  const lang = (t) => long[t + nB];
  const side = (t) => (t <= 0 ? 1 : -1);   // Signale stehen auf der freien Seite: unten am unteren, oben am oberen Gleis
  if (signale && n >= 2 && !strecke) {
    const ein = (o) => { o.props.einfahr = true; o.kind = 'Ms'; return o; }, aus = (o) => { o.props.ausfahr = true; return o; };
    // Einfahrsignale: eingleisige Strecke → ein Signal am Anschluss; zweigleisig → je Hauptgleis (das obere ist das Gleis für Fahrten entgegen der gewöhnlichen Richtung links)
    // Einfahrsignale: je Fahrtrichtung genau eins (Regelgleis: links Gleis 0 nach rechts, rechts Gleis 1 nach links)
    { const m = 0, e = eIn[m], o = e ? ein(sg(e, 0.3, side(m), 'Hp', 1)) : ein(sg(lang(m), 0.04, side(m), 'Hp', 1)); }
    { const m = bR ? 1 : 0, e = eOut[m], o = e ? ein(sg(e, 0.7, side(m), 'Hp', -1)) : ein(sg(lang(m), 0.96, side(m), 'Hp', -1)); }
    for (const t of lagen) { aus(sg(lang(t), 0.3, side(t), 'Hp', -1)); aus(sg(lang(t), 0.7, side(t), 'Hp', 1)); }   // Ausfahrsignale: jedes Gleis in beide Richtungen
    for (const e of zweige) { ein(sg(e, 0.75, 1, 'Hp', -1)); aus(sg(e, 0.3, -1, 'Hp', 1)); }   // Zusatzstrecken: Ein- und Ausfahrsignal am Anschlusszweig
    // Gleiswechsel hinter dem Einfahrsignal: danach je Gleis ein Zwischensignal in Fahrtrichtung zum Bahnhof (Gleis 1 nach rechts / Gleis 2 nach links = Gegenrichtung)
    const zw = (e, dir, m) => { const L = lenU0(p, e), o = sg(e, dir > 0 ? Math.min(0.45, 50 / L) : 1 - Math.min(0.45, 50 / L), side(m), 'Hp', dir); o.props.zwischen = true; o.props.gwb = true; if ((m === 0) !== (dir > 0)) o.props.gegenrichtung = true; };
    if (gwL) for (const m of [0, 1]) zw(zL[m] || lang(m), 1, m);
    if (gwR) for (const m of [0, 1]) zw(zR[m] || lang(m), -1, m);
  } else if (signale && kopf) {   // Endbahnhof mit einem Gleis: Ein- und Ausfahrsignal zur Strecke hin
    const l = kopf === 'l';
    sg(long[0], l ? 0.94 : 0.06, 1, 'Hp', l ? -1 : 1).props.einfahr = true; sg(long[0], l ? 0.78 : 0.22, 1, 'Hp', l ? 1 : -1).props.ausfahr = true;
  }
  if (gwL) frei.push(eIn[0], eIn[1], zL[0], zL[1]); if (gwR) frei.push(eOut[0], eOut[1], zR[0], zR[1]);   // Kanten rund um den Gleiswechsel gehören zu keiner Gleisnummer
  for (let i = frei.length - 1; i >= 0; i--) if (!frei[i]) frei.splice(i, 1);
  return { C, LE, RE, long, len, n, doppel: !!(bL || bR), frei, gwL, gwR };
}


/**
 * Abzweigstelle (z. B. Güterbahnhof, Industrieanschluss): eine Weiche im durchgehenden Hauptgleis, der Abzweig endet als Streckenanschluss.
 * Eingleisig zweigt er nach oben ab, zweigleisig vom unteren Gleis nach unten (weg vom Gegengleis). Schnittstelle wie station().
 */
function abzweigstelle(p, x0, y0, { n = 1, laenge = 240, signale = true } = {}) {
  n = n >= 2 ? 2 : 1;
  const len = Math.max(r8(laenge), 192), { C, pt, sw, E, sg, R, protect } = ctx(p), yT = (i) => y0 - GL * i;
  const LE = [], RE = [], long = [];
  for (let i = 0; i < n; i++) { LE[i] = pt(x0, yT(i)); RE[i] = pt(x0 + len, yT(i)); }
  const W = sw(x0 + 80, yT(0), 0, n >= 2);                                  // zweigleisig: gespiegelt, Abzweig nach unten
  const eL = E(R(LE[0], 'a'), R(W, 'stem'), 'haupt'); long[0] = E(R(W, 'straight'), R(RE[0], 'a'), 'haupt');
  if (n >= 2) long[1] = E(R(LE[1], 'a'), R(RE[1], 'a'), 'haupt');
  const az = pt(x0 + len - 24, yT(0) + (n >= 2 ? 1 : -1) * B);
  const eA = E(R(W, 'branch'), R(az, 'a'), 'neben');
  if (signale) { sg(eL, 0.5, 1, 'Hp', 1).props.einfahr = true; sg(eA, 0.5, -1, 'Hp', -1).props.ausfahr = true; protect(W); }   // Deckungssignal im Hauptgleis, Ausfahrsignal aus dem Anschlussgleis
  return { C, LE, RE, long, len, n, doppel: n >= 2, abzweig: az };
}

/**
 * Blocksignale (Selbstblock) auf freier Strecke im Regelabstand. Zweigleisig: Rechtsfahren (Gleis 0 unten fährt nach rechts, Gleis 1 oben nach links),
 * eingleisig: beide Richtungen. Liefert die Anzahl Blockstellen.
 */
function blocksignale(plan, e, g, doppel, abstand, reg) {
  const lenM = edgeGeom(plan, e).lenM, k = Math.round(lenM / abstand) - 1;
  if (k < 1) return 0;
  const dirs = doppel ? [g === 0 ? 1 : -1] : [1, -1];   // Regelgleis rechts: Gleis 0 (unten) nach rechts, Gleis 1 (oben) nach links
  for (let i = 1; i <= k; i++) for (const d of dirs) {
    const o = reg(placeObject(plan, 'signal', e.id, i / (k + 1) + (doppel || d > 0 ? 0 : 0.012), doppel ? (g === 0 ? 1 : -1) : (d > 0 ? 1 : -1), { kind: 'Hp', dir: d, props: { block: 'selbst' } }));
    o.props.block = 'selbst';
  }
  return k;
}


const GW_LEN = 288, GW_RAND = 100, GW_KOPF = 200;   // GW_KOPF: zusätzliche Länge des Bahnhofskopfs für einen Gleiswechsel hinter dem Einfahrsignal
const lenU0 = (p, e) => { const g = edgeGeom(p, e); return Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]); };   // Gleiswechsel: Länge der zwei gegenläufigen Überleitverbindungen (Weichenmitte zu Weichenmitte) und Abstand zur Betriebsstelle [Einheiten]
/**
 * Gleiswechsel im Bahnhofskopf als Doppelte Kreuzungsweiche: die beiden Hauptgleise nähern sich auf 16 Einheiten, die DKW verbindet sie
 * in beiden Richtungen (alle vier Fahrwege), danach laufen sie wieder auseinander. xd = Mitte der DKW. Gleiche Schnittstelle wie gleiswechsel().
 */
function gleiswechselDkw(p, xd, y0) {
  const { C, pt, E, R } = ctx(p), d = addNode(p, 'dkw', xd, y0 - GL / 2, { props: {} }); C.add(d.id);
  const gl = (x, y) => { const q = pt(x, y); delete q.props.anschluss; q.props.gelenk = true; return q; };   // Gelenk: Gleis läuft hier schräg in die DKW
  const J = [[gl(xd - 48, y0), gl(xd - 48, y0 - GL)], [gl(xd + 48, y0), gl(xd + 48, y0 - GL)]];
  const edges = [E(R(J[0][0], 'a'), R(d, 'w2'), 'haupt'), E(R(J[0][1], 'a'), R(d, 'w1'), 'haupt'), E(R(d, 'e2'), R(J[1][0], 'a'), 'haupt'), E(R(d, 'e1'), R(J[1][1], 'a'), 'haupt')];
  return { C, edges, W: [d], links: [R(J[0][0], 'a'), R(J[0][1], 'a')], rechts: [R(J[1][0], 'a'), R(J[1][1], 'a')] };
}

/**
 * Gleiswechsel zwischen den beiden Hauptgleisen (Lage 0 unten, Lage 1 oben): je eine Überleitverbindung für 0→1 und 1→0 in Fahrtrichtung rechts.
 * xa = Mitte der ersten Weiche. Liefert die Anschlussports links/rechts je Gleis; die Verbindungen innen sind fertig gebaut.
 */
function gleiswechsel(p, xa, y0) {
  const { C, sw, E, R } = ctx(p), Y1 = y0 - GL;
  const W1 = sw(xa, y0, 0, false), W2 = sw(xa + 96, Y1, 180, false), W3 = sw(xa + 168, Y1, 0, true), W4 = sw(xa + 264, y0, 180, true);
  const edges = [E(R(W1, 'branch'), R(W2, 'branch'), 'haupt'), E(R(W3, 'branch'), R(W4, 'branch'), 'haupt'), E(R(W1, 'straight'), R(W4, 'straight'), 'haupt'), E(R(W2, 'stem'), R(W3, 'stem'), 'haupt')];
  return { C, edges, W: [W1, W2, W3, W4], links: [R(W1, 'stem'), R(W2, 'straight')], rechts: [R(W4, 'stem'), R(W3, 'straight')] };
}

/** Haltepunkttafel (Ne 6) vor dem Haltepunkt, auf der freien Strecke in Fahrtrichtung rechts neben dem Gleis. Liefert die Anzahl. */
function haltepunktAnkuendigung(plan, e, g, doppel, links, rechts, abstand, reg, offR = 0, offL = 0) {
  let n = 0; const L = edgeGeom(plan, e).lenM, t = (v) => Math.min(0.9, Math.max(0.1, v));
  const set = (dir, tt) => { reg(placeObject(plan, 'signal', e.id, t(tt), doppel ? (g === 0 ? 1 : -1) : (dir > 0 ? 1 : -1), { kind: 'Ne6', dir, props: {} })); n++; };
  if (rechts && (!doppel || g === 0)) set(1, 1 - (abstand + offR) / L);        // Fahrt nach rechts auf den Haltepunkt am Streckenende zu
  if (links && (!doppel || g === 1)) set(-1, (abstand + offL) / L);            // Fahrt nach links auf den Haltepunkt am Streckenanfang zu
  return n;
}

/** Maximale Gleichzeitigkeit von Intervallen [a,b]. */
const maxOverlap = (iv) => { const ev = []; for (const [a, b] of iv) { ev.push([a, 1], [b, -1]); } ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]); let c = 0, m = 0; for (const [, d] of ev) { c += d; m = Math.max(m, c); } return m; };

/** Ergebnis: je Betriebsstelle { id, name, km, gleise, art, kopf, halte, durch, gruende[] }, aufsteigend nach km. */
export function analyse(fpIn, { mitEingabeGleise = false } = {}) {
  const fp = normalizeFahrplan(fpIn), st = sortedStations(fp);
  if (st.length < 1) return [];
  const confl = checkFahrplan(fp), last = st.length - 1, enden = new Set();
  for (const l of fp.lines) { const sel = l.halte.map((id) => st.findIndex((s) => s.id === id)).filter((i) => i >= 0); if (sel.length >= 2) { enden.add(st[Math.min(...sel)].id); enden.add(st[Math.max(...sel)].id); } }
  return st.map((s, i) => {
    const g = [], thru = [];
    for (const z of fp.trains) { const e = z.times.find((x) => x.st === s.id); if (e && !e.halt) thru.push(e); }
    const halting = fp.trains.map((z) => z.times.find((x) => x.st === s.id)).filter((e) => e && e.halt);
    const iv = halting.map((e) => [e.an, Math.max(e.ab, e.an + 1)]);
    const hold = maxOverlap(iv), passDuring = thru.some((e) => iv.some(([a, b]) => e.an > a && e.an < b));
    let need = 1;
    if (hold >= 2) { need = Math.max(need, hold); g.push(`${hold} Züge halten gleichzeitig`); }
    if (hold >= 1 && passDuring) { need = Math.max(need, hold + 1); g.push('Durchfahrt während ein Zug hält (Überholung)'); }
    const gl = (a, b) => (fp.sections[sectionKey(a.id, b.id)]?.gleise || 1) >= 2 ? 2 : 1;
    const bl = i > 0 ? gl(st[i - 1], s) : 1, br = i < last ? gl(s, st[i + 1]) : 1;   // Streckengleise links/rechts
    const mid = i > 0 && i < last, adjSingle = (i > 0 && bl < 2) || (i < last && br < 2);
    let art = null;
    if (bl >= 2 || br >= 2) { need = Math.max(need, 2); g.push('zweigleisige Strecke: beide Richtungsgleise führen durch'); }
    if (mid && adjSingle && halting.length) { need = Math.max(need, 2); art = 'kreuz'; g.push('eingleisige Strecke: Zugkreuzung möglich machen'); }
    if (mid && enden.has(s.id)) { need = Math.max(need, 2); art = art || 'wende'; g.push('Linie endet/wendet hier'); }
    if (mid && bl !== br) { need = Math.max(need, 2); art = art || 'wechsel'; g.push(`Übergang ${bl === 1 ? 'eingleisig → zweigleisig' : 'zweigleisig → eingleisig'}`); }
    const c = confl.filter((x) => x.st === s.id && /^(gegenzug|ueberholung)$/.test(x.kind));
    if (c.length) { need = Math.max(need, 2); art = art || (c.some((x) => x.kind === 'ueberholung') ? 'ueber' : 'kreuz'); g.push(`Fahrplan-Konflikt (${c.length}×) lösbar nur mit Ausweichgleis`); }
    if (mitEingabeGleise && s.gleise > need) { need = Math.min(8, s.gleise); g.push(`Gleiszahl aus Eingabe (${s.gleise})`); }
    const kopf = !!(enden.has(s.id) && (i === 0 || i === last));
    if (kopf) g.push(i === 0 ? 'Streckenanfang: Gleisende mit Prellbock' : 'Streckenende: Gleisende mit Prellbock');
    if (need >= 2 && !art) art = hold >= 2 ? 'bf' : passDuring ? 'ueber' : halting.length ? 'hp' : 'durch';
    if (kopf && need === 1 && halting.length) { need = 1; art = 'end'; } else if (kopf) art = 'end';
    if (!art) art = halting.length ? 'hp' : 'durch';
    if (!g.length) g.push(halting.length ? 'ein Gleis genügt (kein Konflikt)' : 'kein Halt: Durchfahrt');
    const abzw = (s.abzw || '').trim(), extra = Math.max(0, Math.min(6, Math.round(+s.strecken || 2) - 2));
    if (abzw && !halting.length && !kopf && bl === br) { need = bl; art = 'abzw'; g.length = 0; g.push(`Abzweigstelle nach ${abzw} (keine Halte, Weiche im Hauptgleis)`); }
    return { id: s.id, name: s.name, km: s.km, gleise: Math.min(8, need), bl, br, art, kopf, halte: halting.length, durch: thru.length, gruende: g, abzw: art === 'abzw' ? abzw : '', extra: need >= 2 && !['hp', 'durch', 'abzw', 'end'].includes(art) ? extra : 0 };
  });
}

const nice = (v) => { for (const n of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) if (n >= v) return n; return 1000; };

/**
 * Baut den Gleisplan. opts: { signale, ersetzen (Plan leeren) | sonst unterhalb anfügen, vorschlag (analyse-Ergebnis, ggf. editiert) }.
 * Liefert { gebaut, ids (Set), mPerUnit }.
 */
export function baue(plan, fpIn, opts = {}) {
  const fp = normalizeFahrplan(fpIn), sig = opts.signale !== false, rows = opts.vorschlag || analyse(fp);
  if (!rows.length) return { gebaut: 0, ids: new Set() };
  if (opts.ersetzen) { plan.nodes = {}; plan.edges = {}; plan.objects = {}; plan.seq = 0; }
  const ids = new Set(), reg = (o) => { ids.add(o.id); return o; };
  const bb = Object.keys(plan.nodes).length ? planBounds(plan) : null;
  const y0 = bb ? Math.ceil((bb.y1 + 240) / 8) * 8 : 0, x0 = bb ? Math.floor(bb.x0 / 8) * 8 : 0;
  const width = (r) => (r.art === 'abzw' ? 240 : r.gleise >= 2 ? Math.max(BF_LEN, 160 + 2 * (r.gleise - 2) * 64 + 2 * 24 + 40 + 80) : r.halte ? HP_LEN : DU_LEN);
  const totalKm = Math.max(0.001, rows[rows.length - 1].km - rows[0].km);
  const m = opts.mPerUnit || nice(Math.max(1, (totalKm * 1000) / 20000));   // Maßstab der Anordnung; die km-Anker an den Betriebsstellen halten die Kilometrierung richtig
  if (!bb) { plan.settings.mPerUnit = m; if (!(plan.settings.rules.bremsweg > 0)) plan.settings.rules.bremsweg = 1000; }       // nur bei leerem Plan (sonst ändern sich die km des vorhandenen Plans)
  const gl = (a, b2) => (fp.sections[sectionKey(a.id, b2.id)]?.gleise || 1) >= 2 ? 2 : 1;
  let x = x0;
  const stat = rows.map((r, i) => {
    const bl = i > 0 ? gl(rows[i - 1], r) : 1, br = i + 1 < rows.length ? gl(r, rows[i + 1]) : 1;
    const t = r.art === 'abzw' ? abzweigstelle(plan, x, y0, { n: bl, laenge: width(r), signale: sig }) : station(plan, x, y0, { n: r.gleise, bl, br, laenge: width(r), signale: sig, kopf: r.kopf ? (i === 0 ? 'l' : 'r') : null, art: r.art, gw: sig && opts.gleiswechsel !== false, cL: Math.ceil((r.extra || 0) / 2), cR: Math.floor((r.extra || 0) / 2) }); t.C.forEach((id) => ids.add(id));
    const kz = String(i + 1).padStart(2, '0');   // Kennzahl der Betriebsstelle (Ril 819.9001 Abschn. 1 (6)); Signalnamen sind je Kennzahl eindeutig
    for (const id of t.C) { const q = plan.nodes[id] || plan.edges[id] || plan.objects[id]; if (q && q.props) q.props.kz = kz; }
    const b = { r, x, w: t.len, t, bl, br, kz }, nT = t.n;
    if (r.art === 'abzw' && t.abzweig && r.abzw) { const az = plan.nodes[t.abzweig.id]; const l = reg(addNode(plan, 'label', az.x - 40, az.y + 16, { props: { text: `→ ${r.abzw}`, size: 8, kz } })); }   // Ziel des Anschlussgleises am Streckenanschluss
    const bstg = () => nextName(plan, 'Bstg ', (q) => q.type === 'platform');
    if (r.halte) {   // an jedem Gleis ein Bahnsteigkante: Hausbahnsteig unten am Gleis 1, danach Inselbahnsteige je zwei Gleise (Gleis 2/3, 4/5 …), ein übrig bleibendes Gleis oben außen
      for (let i = 0; i < nT; i++) reg(placeObject(plan, 'platform', t.long[i].id, null, i === 0 ? 1 : i % 2 ? -1 : 1, { t0: nT >= 2 ? 0.38 : 0.2, t1: nT >= 2 ? 0.62 : 0.8, props: { name: bstg() } }));
    }
    t.LE[0].props.km = Math.round(r.km * 1000) / 1000;   // Kilometer-Anker: die Strecke dazwischen wird daraus berechnet
    reg(addNode(plan, 'label', x + b.w / 2, y0 - GL * (nT - 1) - 66, { props: { text: `${r.name}\n${r.art === 'abzw' ? 'Abzw → ' + r.abzw : artName(r)}\nKz ${kz}`, size: 10, km: Math.round(r.km * 1000) / 1000 } }));
    const next = rows[i + 1];
    x += b.w + (next ? Math.max(GAP, Math.round(((next.km - r.km) * 1000) / m) - b.w) : 0);
    return b;
  });
  const vmax = fp.settings.streckeVmax > 0 ? String(fp.settings.streckeVmax) : null;
  const gwbOn = opts.gleiswechsel !== false, mu = plan.settings.mPerUnit || m, quali = (b) => b.r.halte > 0 || b.r.art === 'abzw' || (b.r.gleise >= 2 && b.r.art !== 'durch');
  const lenU = (e) => { const g = edgeGeom(plan, e); return Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]); };
  for (let i = 0; i + 1 < stat.length; i++) {
    const sec = fp.sections[sectionKey(stat[i].r.id, stat[i + 1].r.id)], v = sec?.vmax > 0 ? String(sec.vmax) : vmax;
    const doppel = stat[i].br >= 2, xa0 = plan.nodes[stat[i].t.RE[0].id].x, xb0 = plan.nodes[stat[i + 1].t.LE[0].id].x, yy = plan.nodes[stat[i].t.RE[0].id].y, platz = GW_RAND + GW_LEN + 24 + 160;
    let useL = gwbOn && doppel && quali(stat[i]) && !stat[i].t.gwR && xb0 - xa0 >= platz, useR = gwbOn && doppel && quali(stat[i + 1]) && !stat[i + 1].t.gwL && xb0 - xa0 >= platz;
    if (useL && useR && xb0 - xa0 < 2 * platz) useR = false;   // sonst zu eng: nur an der ersten Betriebsstelle
    const pairs = [];   // Gleiswechsel dieses Abschnitts, von links nach rechts
    if (useL) pairs.push({ gw: gleiswechsel(plan, xa0 + GW_RAND + 24, yy), b: stat[i] });
    if (useR) pairs.push({ gw: gleiswechsel(plan, xb0 - GW_RAND - GW_LEN, yy), b: stat[i + 1] });
    for (const q of pairs) q.gw.C.forEach((id) => { ids.add(id); const o = plan.nodes[id] || plan.edges[id]; if (o?.props) o.props.kz = q.b.kz; });
    for (let g = 0; g < (doppel ? 2 : 1); g++) {
      const pcs = []; let von = { n: stat[i].t.RE[g].id, p: 'a' };
      for (const q of pairs) { pcs.push(reg(addEdge(plan, von, q.gw.links[g], { trackClass: 'haupt' }))); von = q.gw.rechts[g]; }
      pcs.push(reg(addEdge(plan, von, { n: stat[i + 1].t.LE[g].id, p: 'a' }, { trackClass: 'haupt' })));
      if (v) for (const e of pcs) e.props.vmax = v;
      if (sig) pairs.forEach((q, k) => {   // Gleiswechselbetrieb: vor jeder Überleitung ein Signal je Fahrtrichtung (die Gegenrichtung ist Fahrt auf dem Gegengleis)
        const side = g === 0 ? 1 : -1;
        for (const dir of [1, -1]) {
          const e = dir > 0 ? pcs[k] : pcs[k + 1], L = lenU(e), t = dir > 0 ? 1 - 70 / L : 70 / L;
          const o = reg(placeObject(plan, 'signal', e.id, Math.min(0.9, Math.max(0.1, t)), side, { kind: 'Ms', dir, props: { zwischen: true, gwb: true, kz: q.b.kz } }));
          if ((g === 0) !== (dir > 0)) o.props.gegenrichtung = true;
        }
      });
      if (sig) { const li = pairs.length && useL ? 1 : 0, ri = pairs.length && useR ? pcs.length - 2 : pcs.length - 1;
        haltepunktAnkuendigung(plan, pcs[ri], g, doppel, false, stat[i + 1].r.art === 'hp' && stat[i + 1].r.gleise < 3, HP_ANKUENDIGUNG_M, reg, useR ? (GW_LEN + GW_RAND + 24) * mu : 0, 0);
        haltepunktAnkuendigung(plan, pcs[li], g, doppel, stat[i].r.art === 'hp' && stat[i].r.gleise < 3, false, HP_ANKUENDIGUNG_M, reg, 0, useL ? (GW_LEN + GW_RAND + 24) * mu : 0); }
      if (sig && opts.block !== false) for (const e of pcs) blocksignale(plan, e, g, doppel, opts.blockabstand > 0 ? opts.blockabstand : BLOCK_M, reg);
    }
  }
  stat.forEach((b, i) => { if (!b.r.kopf) return; const end = i === 0 ? b.t.LE[0] : b.t.RE[0]; if (convertToBuffer(plan, end.id)) end.props.art = 'fest'; });   // Streckenanfang/-ende: Gleisende mit Prellbock
  const vor = sig && opts.vorsignale !== false ? ergaenzeVorsignale(plan, { only: ids, onPlace: reg, dist: plan.settings.rules.bremsweg > 0 ? plan.settings.rules.bremsweg : 1000 }) : 0;   // Vorsignale vor den Einfahrsignalen (ggf. als Blocksignal)
  const gruppen = new Map();   // Gleiskanten je Betriebsstelle: Gleisnummern nur dort, die freie Strecke bleibt unbeschriftet
  stat.forEach((b) => { const fr = new Set((b.t.frei || []).map((e) => e.id)); for (const id of b.t.C) if (plan.edges[id] && !fr.has(id)) gruppen.set(id, b.r.id); });
  autoLabel(plan, { only: ids, gruppen });
  const zs = sig && opts.zusatz !== false ? ergaenzeZusatz(plan, { only: ids }) : 0;   // Zs 3 an Hauptsignalen mit abzweigendem Fahrweg
  const f = stat[0];   // Blickfeld: erste Betriebsstelle samt Streckenanfang (alles zeigt „Einpassen“)
  const fokus = { x0: f.x - 60, x1: f.x + f.w + 240, y0: y0 - GL * f.r.gleise - 90, y1: y0 + 90 };
  return { gebaut: stat.length, ids, mPerUnit: m, fokus, zusatz: zs, vorsignale: vor };
}
