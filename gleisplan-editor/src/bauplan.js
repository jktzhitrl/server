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
const GAP = 160, BF_LEN = 560, HP_LEN = 200, DU_LEN = 96;
const r8 = (v) => Math.round(v / 8) * 8;
/** Anzeigename der Anlage (Haltepunkt mit zwei Gleisen = zweigleisiger Haltepunkt). */
export const artName = (r) => (r.art === 'hp' && r.gleise >= 2 ? 'Haltepunkt (zweigleisig)' : r.art === 'durch' && r.gleise >= 2 ? 'Durchfahrt (zweigleisig)' : ART[r.art]);

/**
 * Betriebsstelle mit n Gleisen. bl/br = Streckengleise links/rechts (1 oder 2): bei 2 führen Gleis 0 und 1 gerade nach außen,
 * bei 1 laufen alle Gleise über Weichen im Hauptgleis zusammen (Gleisharfe). Liefert Anschlusspunkte (LE/RE je Streckengleis),
 * die Gleiskanten (long) und die Länge.
 */
function station(p, x0, y0, { n = 1, bl = 1, br = 1, laenge = BF_LEN, signale = true, kopf = null, art = null, cL = 0, cR = 0 } = {}) {
  n = Math.max(1, n, bl, br);
  const strecke = art === 'hp' || art === 'durch';   // Haltepunkt/Durchfahrt auf der Strecke: keine Ein-/Ausfahrsignale
  const XS = 96, offL = XS * cL, offR = XS * cR;   // Zusatzstrecken (Knotenbahnhof): je Abzweigweiche XS Platz vor dem Gleisharfenkopf
  const step = 2 * S + 16, len = (n >= 2 ? Math.max(r8(laenge), Math.ceil((160 + 2 * (n - 2) * step + 2 * S + 40) / 8) * 8) : Math.max(r8(laenge), 96)) + offL + offR;
  const { C, pt, sw, E, sg, R, protect } = ctx(p), yT = (i) => y0 - B * i, bL = bl >= 2 ? 1 : 0, bR = br >= 2 ? 1 : 0;
  const LE = [], RE = [], LS = [], RS = [], W = [], V = [], long = [];
  for (let i = 0; i <= bL; i++) LE[i] = pt(x0, yT(i));
  for (let i = 0; i <= bR; i++) RE[i] = pt(x0 + len, yT(i));
  for (let k = bL + 1; k <= n - 1; k++) W[k] = sw(x0 + offL + 80 + (k - bL - 1) * step, yT(k - 1), 0, false);
  for (let k = bR + 1; k <= n - 1; k++) V[k] = sw(x0 + len - offR - 80 - (k - bR - 1) * step, yT(k - 1), 180, true);
  let eL = null, eR = null;
  const frei = [], zweige = [];   // frei: Kanten der Zusatzstrecken (ohne Gleisnummer); zweige: Anschlusszweige für Signale
  // Zusatzstrecken: Abzweigweichen vor dem Kopf, jeder Zweig endet als Streckenanschluss (eine weitere Strecke des Knotenbahnhofs)
  let leftHead = R(LE[bL], 'a'), rightHead = R(RE[bR], 'a');
  if (cL) {
    const X = []; for (let j = 1; j <= cL; j++) X[j] = sw(x0 + offL - 48 - XS * (j - 1), yT(bL), 180, bL === 1 || j % 2 === 1);
    frei.push(E(R(LE[bL], 'a'), R(X[cL], 'straight'), 'haupt'));
    for (let j = cL; j >= 2; j--) frei.push(E(R(X[j], 'stem'), R(X[j - 1], 'straight'), 'haupt'));
    for (let j = 1; j <= cL; j++) { const up = bL === 1 || j % 2 === 1, e = E(R(X[j], 'branch'), R(pt(x0 + offL - 48 - XS * (j - 1) - S - 56, yT(bL) + (up ? -B : B)), 'a'), 'haupt'); frei.push(e); zweige.push(e); }
    leftHead = R(X[1], 'stem');
  }
  if (cR) {
    const Y = []; for (let j = 1; j <= cR; j++) Y[j] = sw(x0 + len - offR + 48 + XS * (j - 1), yT(bR), 0, !(bR === 1 || j % 2 === 1));
    for (let j = 1; j < cR; j++) frei.push(E(R(Y[j], 'straight'), R(Y[j + 1], 'stem'), 'haupt'));
    frei.push(E(R(Y[cR], 'straight'), R(RE[bR], 'a'), 'haupt'));
    for (let j = 1; j <= cR; j++) { const up = bR === 1 || j % 2 === 1, e = E(R(Y[j], 'branch'), R(pt(x0 + len - offR + 48 + XS * (j - 1) + S + 56, yT(bR) + (up ? -B : B)), 'a'), 'haupt'); frei.push(e); zweige.push(e); }
    rightHead = R(Y[1], 'stem');
  }
  // linker/rechter Kopf: Streckengleis b läuft in die Weichenkette, ein zweites Streckengleis (b = 1) läuft gerade durch
  if (bL === 1) LS[0] = R(LE[0], 'a');
  if (n - 1 >= bL + 1) { eL = E(leftHead, R(W[bL + 1], 'stem'), 'haupt'); LS[bL] = R(W[bL + 1], 'straight'); } else LS[bL] = leftHead;
  for (let k = bL + 1; k <= n - 1; k++) { if (k < n - 1) { E(R(W[k], 'branch'), R(W[k + 1], 'stem'), 'neben'); LS[k] = R(W[k + 1], 'straight'); } else LS[k] = R(W[k], 'branch'); }
  if (bR === 1) RS[0] = R(RE[0], 'a');
  if (n - 1 >= bR + 1) { eR = E(R(V[bR + 1], 'stem'), rightHead, 'haupt'); RS[bR] = R(V[bR + 1], 'straight'); } else RS[bR] = rightHead;   // eR: a = Weiche, b = außen (wie bei der Gleisharfe), damit dir −1 = nach links gilt
  for (let k = bR + 1; k <= n - 1; k++) { if (k < n - 1) { E(R(V[k], 'branch'), R(V[k + 1], 'stem'), 'neben'); RS[k] = R(V[k + 1], 'straight'); } else RS[k] = R(V[k], 'branch'); }
  for (let i = 0; i < n; i++) long[i] = E(LS[i], RS[i], i === 0 || (i === 1 && (bL || bR)) ? 'haupt' : 'neben');
  if (signale && n >= 2 && !strecke) {
    const side = (i) => (i === 0 ? 1 : -1), ein = (o) => { o.props.einfahr = true; return o; }, aus = (o) => { o.props.ausfahr = true; return o; };
    for (let i = 0; i <= bL; i++) { const o = i === bL && eL ? ein(sg(eL, 0.5, side(i), 'Hp', 1)) : ein(sg(long[i], 0.04, side(i), 'Hp', 1)); if (bL && i === 1) o.props.gegenrichtung = true; }       // Einfahrsignale links (außen, vor den Weichen)
    for (let i = 0; i <= bR; i++) { const o = i === bR && eR ? ein(sg(eR, 0.5, side(i), 'Hp', -1)) : ein(sg(long[i], 0.96, side(i), 'Hp', -1)); if (bR && i === 0) o.props.gegenrichtung = true; }   // Einfahrsignale rechts
    for (let i = 0; i < n; i++) { aus(sg(long[i], 0.24, side(i), 'Hp', -1)); aus(sg(long[i], 0.76, side(i), 'Hp', 1)); }   // Ausfahrsignale: jedes Gleis in beide Richtungen (auch auf zweigleisige Strecke)
    for (const e of zweige) { ein(sg(e, 0.75, 1, 'Hp', -1)); aus(sg(e, 0.3, -1, 'Hp', 1)); }   // Zusatzstrecken: Ein- und Ausfahrsignal am Anschlusszweig
    if (W[bL + 1]) protect(W[bL + 1]); if (V[bR + 1]) protect(V[bR + 1]);
    if (n >= 3) for (let i = 0; i < n; i++) { sg(long[i], 0.14, side(i), 'Hp', 1).props.zwischen = true; sg(long[i], 0.86, side(i), 'Hp', -1).props.zwischen = true; }   // Zwischensignale in großen Bahnhöfen
  } else if (signale && kopf) {   // Endbahnhof mit einem Gleis: Ein- und Ausfahrsignal zur Strecke hin
    const l = kopf === 'l';
    sg(long[0], l ? 0.94 : 0.06, 1, 'Hp', l ? -1 : 1).props.einfahr = true; sg(long[0], l ? 0.78 : 0.22, 1, 'Hp', l ? 1 : -1).props.ausfahr = true;
  }
  return { C, LE, RE, long, len, n, doppel: !!(bL || bR), frei };
}


/**
 * Abzweigstelle (z. B. Güterbahnhof, Industrieanschluss): eine Weiche im durchgehenden Hauptgleis, der Abzweig endet als Streckenanschluss.
 * Eingleisig zweigt er nach oben ab, zweigleisig vom unteren Gleis nach unten (weg vom Gegengleis). Schnittstelle wie station().
 */
function abzweigstelle(p, x0, y0, { n = 1, laenge = 240, signale = true } = {}) {
  n = n >= 2 ? 2 : 1;
  const len = Math.max(r8(laenge), 192), { C, pt, sw, E, sg, R, protect } = ctx(p), yT = (i) => y0 - B * i;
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

/** Haltepunkttafel (Ne 6) vor dem Haltepunkt, auf der freien Strecke in Fahrtrichtung rechts neben dem Gleis. Liefert die Anzahl. */
function haltepunktAnkuendigung(plan, e, g, doppel, links, rechts, abstand, reg) {
  let n = 0; const L = edgeGeom(plan, e).lenM, t = (v) => Math.min(0.9, Math.max(0.1, v));
  const set = (dir, tt) => { reg(placeObject(plan, 'signal', e.id, t(tt), doppel ? (g === 0 ? 1 : -1) : (dir > 0 ? 1 : -1), { kind: 'Ne6', dir, props: {} })); n++; };
  if (rechts && (!doppel || g === 0)) set(1, 1 - abstand / L);        // Fahrt nach rechts auf den Haltepunkt am Streckenende zu
  if (links && (!doppel || g === 1)) set(-1, abstand / L);            // Fahrt nach links auf den Haltepunkt am Streckenanfang zu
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
    const t = r.art === 'abzw' ? abzweigstelle(plan, x, y0, { n: bl, laenge: width(r), signale: sig }) : station(plan, x, y0, { n: r.gleise, bl, br, laenge: width(r), signale: sig, kopf: r.kopf ? (i === 0 ? 'l' : 'r') : null, art: r.art, cL: Math.ceil((r.extra || 0) / 2), cR: Math.floor((r.extra || 0) / 2) }); t.C.forEach((id) => ids.add(id));
    const kz = String(i + 1).padStart(2, '0');   // Kennzahl der Betriebsstelle (Ril 819.9001 Abschn. 1 (6)); Signalnamen sind je Kennzahl eindeutig
    for (const id of t.C) { const q = plan.nodes[id] || plan.edges[id] || plan.objects[id]; if (q && q.props) q.props.kz = kz; }
    const b = { r, x, w: t.len, t, bl, br, kz }, nT = t.n;
    const bstg = () => nextName(plan, 'Bstg ', (q) => q.type === 'platform');
    if (r.halte) {   // an jedem Gleis ein Bahnsteigkante: Hausbahnsteig unten am Gleis 1, danach Inselbahnsteige je zwei Gleise (Gleis 2/3, 4/5 …), ein übrig bleibendes Gleis oben außen
      for (let i = 0; i < nT; i++) reg(placeObject(plan, 'platform', t.long[i].id, null, i === 0 ? 1 : i % 2 ? -1 : 1, { t0: nT >= 2 ? 0.3 : 0.2, t1: nT >= 2 ? 0.7 : 0.8, props: { name: bstg() } }));
    }
    t.LE[0].props.km = Math.round(r.km * 1000) / 1000;   // Kilometer-Anker: die Strecke dazwischen wird daraus berechnet
    reg(addNode(plan, 'label', x + b.w / 2, y0 - 16 * (nT - 1) - 66, { props: { text: `${r.name}\n${r.art === 'abzw' ? 'Abzw → ' + r.abzw : artName(r)}\nKz ${kz}`, size: 10, km: Math.round(r.km * 1000) / 1000 } }));
    const next = rows[i + 1];
    x += b.w + (next ? Math.max(GAP, Math.round(((next.km - r.km) * 1000) / m) - b.w) : 0);
    return b;
  });
  const vmax = fp.settings.streckeVmax > 0 ? String(fp.settings.streckeVmax) : null;
  for (let i = 0; i + 1 < stat.length; i++) {
    const sec = fp.sections[sectionKey(stat[i].r.id, stat[i + 1].r.id)], v = sec?.vmax > 0 ? String(sec.vmax) : vmax;
    for (let g = 0; g < (stat[i].br >= 2 ? 2 : 1); g++) {
      const e = reg(addEdge(plan, { n: stat[i].t.RE[g].id, p: 'a' }, { n: stat[i + 1].t.LE[g].id, p: 'a' }, { trackClass: 'haupt' })); if (v) e.props.vmax = v;
      if (sig) haltepunktAnkuendigung(plan, e, g, stat[i].br >= 2, stat[i].r.art === 'hp', stat[i + 1].r.art === 'hp', HP_ANKUENDIGUNG_M, reg);
      if (sig && opts.block !== false) blocksignale(plan, e, g, stat[i].br >= 2, opts.blockabstand > 0 ? opts.blockabstand : BLOCK_M, reg);
    }
  }
  stat.forEach((b, i) => { if (!b.r.kopf) return; const end = i === 0 ? b.t.LE[0] : b.t.RE[0]; if (convertToBuffer(plan, end.id)) end.props.art = 'fest'; });   // Streckenanfang/-ende: Gleisende mit Prellbock
  const vor = sig && opts.vorsignale !== false ? ergaenzeVorsignale(plan, { only: ids, onPlace: reg, dist: plan.settings.rules.bremsweg > 0 ? plan.settings.rules.bremsweg : 1000 }) : 0;   // Vorsignale vor den Einfahrsignalen (ggf. als Blocksignal)
  const gruppen = new Map();   // Gleiskanten je Betriebsstelle: Gleisnummern nur dort, die freie Strecke bleibt unbeschriftet
  stat.forEach((b) => { const fr = new Set((b.t.frei || []).map((e) => e.id)); for (const id of b.t.C) if (plan.edges[id] && !fr.has(id)) gruppen.set(id, b.r.id); });
  autoLabel(plan, { only: ids, gruppen });
  const zs = sig && opts.zusatz !== false ? ergaenzeZusatz(plan, { only: ids }) : 0;   // Zs 3 an Hauptsignalen mit abzweigendem Fahrweg
  const f = stat[0];   // Blickfeld: erste Betriebsstelle samt Streckenanfang (alles zeigt „Einpassen“)
  const fokus = { x0: f.x - 60, x1: f.x + f.w + 240, y0: y0 - 16 * f.r.gleise - 90, y1: y0 + 90 };
  return { gebaut: stat.length, ids, mPerUnit: m, fokus, zusatz: zs, vorsignale: vor };
}
