// Renderer: Plan → SVG-Markup (Weltkoordinaten). Kein DOM-Zugriff, daher auch für Export nutzbar.
// Symbolik nach DB InfraGO Ril 819.9002 (Symbole) – schwarz/weiß; Bezeichnungen nach Ril 819.9001.
// px = Weltlängen pro Bildschirm-/Papier-Pixel (Strichstärken skalieren damit).
import { S, SIGNAL_KINDS, isTurnout, edgeGeom, portPos, objPose, elementPos, portsOf, key, fmtKm } from './model.js';
import { lerp, rotate } from './geometry.js';
import { GLYPHS, ONTRACK, SYMS, BUILDINGS, pfeilGlyph, zuordnung, zusatzGlyph, schluesselPrims } from './symbols.js';

export const LAYERS = { gleise: 'Gleise', weichen: 'Weichen', signale: 'Signale/LST', bahnsteige: 'Bahnsteige', beschriftung: 'Beschriftung', bemassung: 'Kilometrierung' };
const f = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const pts = (arr) => arr.map((q) => f(q[0]) + ',' + f(q[1])).join(' ');
const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const line = (a, b, w, extra = '') => `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="#000" stroke-width="${f(w)}" ${extra}/>`;
const bez = (a, c, b, t) => [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
const HATCH = (px) => `<defs><pattern id="gp-cross" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(45)"><path d="M0 0V4M0 0H4" stroke="#000" stroke-width="${f(0.6 * px)}" fill="none"/></pattern><pattern id="gp-hatch" patternUnits="userSpaceOnUse" width="2.6" height="2.6" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.6" stroke="#000" stroke-width="${f(0.9 * px)}"/></pattern></defs>`;

// Beschriftungen weichen bereits gesetzten Texten aus (Kandidaten-Offsets, erste freie Position gewinnt)
let placed = [];
const OFFS = [[0, 0], [0, -9], [0, 9], [14, 0], [-14, 0], [0, -18], [0, 18], [22, -9], [-22, -9], [22, 9], [-22, 9]];
const boxOf = (x, y, s, size) => { const w = String(s).length * size * 0.56; return [x - w / 2, y - size * 0.8, x + w / 2, y + size * 0.25]; };
const hits = (a, b) => a[0] < b[2] + 1 && a[2] > b[0] - 1 && a[1] < b[3] + 1 && a[3] > b[1] - 1;
const txt = (p, s, size, o = {}) => {
  if (s === '' || s == null) return '';
  let q = p;
  if (!o.fixed) q = OFFS.map((d) => [p[0] + d[0], p[1] + d[1]]).find((c) => !placed.some((b) => hits(boxOf(c[0], c[1], s, size), b))) || p;
  placed.push(boxOf(q[0], q[1], s, size));
  const rot = o.rotate ? ` transform="rotate(${o.rotate} ${f(q[0])} ${f(q[1])})"` : '';
  return `<text x="${f(q[0])}" y="${f(q[1])}" font-size="${size}" text-anchor="${o.anchor || 'middle'}" dominant-baseline="central" fill="${o.fill || '#000'}" ${o.italic ? 'font-style="italic"' : ''} ${o.weight ? `font-weight="${o.weight}"` : ''}${rot}>${esc(s)}</text>`;
};

// ---------- Weichen & Kreuzungsweichen (9002 Abschn. 3) ----------
const FW = 0.62, GW = 0.8;   // Keilende / Grenzzeichen entlang des Zweigs
function wedge(c, ends, px, art, bp) {
  // ends = [[Stammseite, Zweigseite], ...]; Keil: schwarz = fern-/elektrisch ortsgestellt, schraffiert = mechanisch (Rückfall: + Pfeil), Kreuzschraffur = EOW, weiß = stillgelegt/sonstige
  const tri = art === 'mech' || art === 'rf' ? 'url(#gp-hatch)' : art === 'eow' ? 'url(#gp-cross)' : art === 'still' || art === 'sonst' ? '#fff' : '#000';
  let out = '';
  for (const [a, b] of ends) {
    const A1 = lerp(c, a, FW), A2 = lerp(c, a, GW), B1 = bp ? bp(FW) : lerp(c, b, FW), B2 = bp ? bp(GW) : lerp(c, b, GW);
    out += `<polygon points="${pts([A1, A2, B2, B1])}" fill="#fff" stroke="#000" stroke-width="${f(0.8 * px)}"/>`;
    out += `<polygon points="${pts([c, A1, B1])}" fill="${tri}" stroke="#000" stroke-width="${f(0.8 * px)}"/>`;
    out += line(A2, B2, 1 * px);
    if (art === 'rf') { const m = lerp(lerp(c, a, 0.74), lerp(c, b, 0.74), 0.5), av = unit(B1, A1), nr = [-av[1], av[0]]; out += `<polygon points="${pts([add(m, av, 3.2), add(add(m, av, -1), nr, 2.2), add(add(m, av, -1), nr, -2.2)])}" fill="#000"/>`; }
    if (art === 'still') for (const k of [0.7, 0.88]) { const q = bp ? bp(k) : lerp(c, b, k); out += line(add(q, [-1, -1], 2.3), add(q, [1, 1], 2.3), 1.4 * px) + line(add(q, [-1, 1], 2.3), add(q, [1, -1], 2.3), 1.4 * px); }
  }
  return out;
}
export function drawSwitchShape(n, px, { opacity = 1, w = [2, 2, 2] } = {}) {
  const c = [n.x, n.y], mech = n.props?.antrieb || 'fern';
  if (n.kind === 'switch') {
    const s = portPos(n, 'stem'), t = portPos(n, 'straight'), b = portPos(n, 'branch'), u = unit(s, t), bogen = n.props?.form === 'bogen';
    let v = [-u[1], u[0]]; if ((b[0] - c[0]) * v[0] + (b[1] - c[1]) * v[1] < 0) v = [-v[0], -v[1]];
    const ctrl = add(c, u, 0.6 * S), bp = bogen ? (k) => bez(c, ctrl, b, k) : null;
    const branch = bogen ? `<path d="M${f(c[0])} ${f(c[1])}Q${f(ctrl[0])} ${f(ctrl[1])} ${f(b[0])} ${f(b[1])}" fill="none" stroke="#000" stroke-width="${f(w[2] * px)}"/>` : line(c, b, w[2] * px);
    // WA: senkrechter Strich (gerade Weiche) bzw. Kreis (Bogenweiche); WM entfällt bei Bogenweichen (9002 S. 3)
    const wa = bogen ? `<circle cx="${f(s[0])}" cy="${f(s[1])}" r="2.8" fill="#fff" stroke="#000" stroke-width="${f(1.2 * px)}"/>` : line(add(s, v, 4.5), add(s, v, -4.5), 1.2 * px);
    return `<g opacity="${opacity}" stroke-linecap="butt">${line(s, c, w[0] * px)}${line(c, t, w[1] * px)}${branch}${wa}${bogen ? '' : line(add(c, v, 4.5), add(c, v, -4.5), 1.2 * px)}${wedge(c, [[t, b]], px, mech, bp)}</g>`;
  }
  // EKW/DKW: flaches X, Kreuzungsmitte (Strich), Keile + Grenzzeichen beidseitig, Abzweiglinie(n) unter (EKW) bzw. über und unter (DKW) der Mitte
  const [w1, e1, w2, e2] = ['w1', 'e1', 'w2', 'e2'].map((p) => portPos(n, p));
  const { u, dn, b } = xFrame(n), tk = add(c, u, 0);
  const abz = (k) => line(add(add(c, u, -0.42 * S), dn, k * 0.7 * b), add(add(c, u, 0.42 * S), dn, k * 0.7 * b), 0.9 * px);
  const showAbz = !(n.kind === 'crossing' && n.props?.flach);   // Flachkreuzung: ohne Abzweiglinie
  return `<g opacity="${opacity}" stroke-linecap="butt">${line(w1, e2, w[0] * px)}${line(w2, e1, w[1] * px)}${line(add(tk, dn, 4.5), add(tk, dn, -4.5), 1.2 * px)}${wedge(c, [[w1, w2], [e1, e2]], px, mech)}${showAbz ? abz(1) : ''}${n.kind === 'dkw' ? abz(-1) : ''}</g>`;
}
/** Bezugssystem einer Kreuzungsweiche: u = West→Ost, dn = oben→unten (lokal), b = halber Gleisabstand */
export function xFrame(n) {
  const w1 = portPos(n, 'w1'), w2 = portPos(n, 'w2'), e1 = portPos(n, 'e1'), e2 = portPos(n, 'e2');
  const mw = lerp(w1, w2, 0.5), me = lerp(e1, e2, 0.5);
  return { u: unit(mw, me), dn: unit(w1, w2), b: Math.hypot(w2[0] - w1[0], w2[1] - w1[1]) / 2 };
}

// ---------- Signale & LST-Elemente (9002 Abschn. 4-8, 13, 18) ----------
const arcPts = (cx, r, a0, a1, base, U, V, n = 8) => Array.from({ length: n + 1 }, (_, k) => { const a = (a0 + ((a1 - a0) * k) / n) * Math.PI / 180; return add(add(base, U, cx + r * Math.cos(a)), V, r * Math.sin(a)); });
function schirm(kind, bed, base, U, V, px) {
  const L = (u, v) => add(add(base, U, u), V, v), u0 = 8, sw = f(1 * px);
  const poly = (p, fill) => `<polygon points="${pts(p)}" fill="${fill}" stroke="#000" stroke-width="${sw}"/>`;
  const filled = (outline, half) => (bed === 'waerter' ? poly(outline, '#000') : bed === 'beide' ? poly(outline, '#fff') + `<polygon points="${pts(half)}" fill="#000"/>` + `<polygon points="${pts(outline)}" fill="none" stroke="#000" stroke-width="${sw}"/>` : poly(outline, '#fff'));
  if (kind === 'Hp') {   // Ks-Hauptsignal: D-Form
    const w = 9, h = 7, r = h / 2;
    return filled([L(u0, -r), L(u0 + w - r, -r), ...arcPts(u0 + w - r, r, -90, 90, base, U, V), L(u0, r)], [L(u0, -r), L(u0 + w - r, -r), ...arcPts(u0 + w - r, r, -90, 0, base, U, V), L(u0, 0)]);
  }
  if (kind === 'Vr') {   // Ks-Vorsignal: eine runde Ecke
    const w = 7, h = 6, r = h / 2;
    return filled([L(u0, -r), L(u0 + w, -r), L(u0 + w, 0), ...arcPts(u0 + w - r, r, 0, 90, base, U, V, 6), L(u0, r)], [L(u0, -r), L(u0 + w, -r), L(u0 + w, 0), L(u0, 0)]);
  }
  if (kind === 'Ms') {   // Ks-Mehrabschnittssignal: Langloch
    const w = 14, h = 6, r = h / 2;
    return filled([L(u0 + r, -r), L(u0 + w - r, -r), ...arcPts(u0 + w - r, r, -90, 90, base, U, V), L(u0 + r, r), ...arcPts(u0 + r, r, 90, 270, base, U, V)],
      [L(u0 + r, -r), L(u0 + w - r, -r), ...arcPts(u0 + w - r, r, -90, 0, base, U, V, 4), L(u0 + r, 0), ...arcPts(u0 + r, r, 180, 270, base, U, V, 4)]);
  }
  if (kind === 'Ls') return poly([L(u0, -2.5), L(u0 + 7, -2.5), L(u0 + 7, 2.5), L(u0, 2.5)], '#fff') + poly([L(u0 + 2.6, -2.5), L(u0 + 4.2, -2.5), L(u0 + 4.2, 2.5), L(u0 + 2.6, 2.5)], '#000');
  if (kind === 'Sh2') return poly([L(u0, -3), L(u0 + 7, -3), L(u0 + 7, 3), L(u0, 3)], '#fff') + poly([L(u0 + 1.5, -1.5), L(u0 + 5.5, -1.5), L(u0 + 5.5, 1.5), L(u0 + 1.5, 1.5)], '#fff');
  if (kind === 'Zds') return poly([L(u0, -3), L(u0 + 6, -3), L(u0 + 6, 3), L(u0, 3)], '#fff') + `<circle cx="${f(L(u0 + 3, 0)[0])}" cy="${f(L(u0 + 3, 0)[1])}" r="2" fill="#fff" stroke="#000" stroke-width="${sw}"/>`;
  // Ne5 Haltetafel: Rechteck mit I-Zeichen
  return poly([L(u0, -2.5), L(u0 + 9, -2.5), L(u0 + 9, 2.5), L(u0, 2.5)], '#fff') + line(L(u0 + 2.5, -1.4), L(u0 + 6.5, -1.4), 0.9 * px) + line(L(u0 + 2.5, 1.4), L(u0 + 6.5, 1.4), 0.9 * px) + line(L(u0 + 4.5, -1.4), L(u0 + 4.5, 1.4), 0.9 * px);
}
const SCHIRM_W = { Hp: 9, Vr: 7, Ms: 14, Ls: 7, Sh2: 7, Zds: 6, Ne5: 9 };   // Schirmbreite; Zusatzanzeiger folgen dahinter
const ltxt = (p, s2, size, anchor = 'middle') => (s2 === '' || s2 == null ? '' : `<text x="${f(p[0])}" y="${f(p[1])}" font-size="${size}" text-anchor="${anchor}" dominant-baseline="central" fill="#000">${esc(s2)}</text>`);
/** Zeichnet Glyph-Primitive (symbols.js) über eine Abbildung lokal → Welt. */
function drawPrims(list, map, px) {
  const fill = (v) => (v === 'hatch' ? 'url(#gp-hatch)' : v === 'cross' ? 'url(#gp-cross)' : v), st = `stroke="#000" stroke-width="${f(px)}"`;
  return list.map((q) => {
    switch (q.k) {
      case 'r': return `<polygon points="${pts([map(q.x, q.y), map(q.x + q.w, q.y), map(q.x + q.w, q.y + q.h), map(q.x, q.y + q.h)])}" fill="${fill(q.f)}" ${st}/>`;
      case 'c': { const c = map(q.cx, q.cy); return `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${q.r}" fill="${fill(q.f)}" ${st}/>`; }
      case 'p': return `<polygon points="${pts(q.pts.map((a) => map(a[0], a[1])))}" fill="${fill(q.f)}" ${st}/>`;
      case 'l': return line(map(q.x1, q.y1), map(q.x2, q.y2), (q.w || 1) * px);
      case 'pl': return `<polyline points="${pts(q.pts.map((a) => map(a[0], a[1])))}" fill="none" stroke="#000" stroke-width="${f((q.w || 1) * px)}" stroke-linejoin="round"/>`;
      case 't': return ltxt(map(q.x, q.y), q.s, q.size, q.anchor);
      default: return '';
    }
  }).join('');
}
function zusatz(o, base, U, V, px) {   // Zusatzanzeiger hinter dem Schirm (9002 Abschn. 5; A01 Abschn. 5); bis zu zwei nebeneinander (z. B. Zs 3 und Zs 2)
  const w = SCHIRM_W[o.kind]; if (!w) return '';
  const slots = [o], p = o.props;
  if (p.zs2) slots.push({ ...o, props: { ...p, zs: p.zs2, zszahl: p.zs2zahl, zszeichen: p.zs2zeichen, zslicht: p.zs2licht } });
  let u1 = 8 + w + 1.5, out = '';
  for (const q of slots) {
    if (!q.props.zs) continue;
    out += drawPrims(zusatzGlyph(q), (u, v) => add(add(base, U, u1 + u), V, v), px);
    u1 += ['geschw', 'geschwvor', 'richtung', 'richtungvor'].includes(q.props.zs) ? 24 : 9;
  }
  return out;
}
function tafelBase(o, base, U, V, px) {   // Nebensignale, Orientierungs-, Langsamfahr-, Rangier- und Zugpersonalzeichen
  const L = (u, v) => add(add(base, U, u), V, v), u0 = 8, sw = f(px), k = o.kind, z = o.props.zahl;
  const poly = (p, fill = '#fff') => `<polygon points="${pts(p)}" fill="${fill}" stroke="#000" stroke-width="${sw}"/>`;
  const box = (w, h, fill) => poly([L(u0, -h / 2), L(u0 + w, -h / 2), L(u0 + w, h / 2), L(u0, h / 2)], fill);
  const tri = () => poly([L(u0, -4), L(u0 + 8, 0), L(u0, 4)]);
  if (k === 'Trapez') return poly([L(u0, -2.5), L(u0 + 8, -4.5), L(u0 + 8, 4.5), L(u0, 2.5)]);
  if (k === 'Vtafel') return box(10, 6) + line(L(u0, -3), L(u0 + 10, 3), px) + line(L(u0, 3), L(u0 + 10, -3), px);
  if (k === 'Ne14') return box(7, 7, '#000') + poly([L(u0 + 3.5, 2.8), L(u0 + 1.2, -0.4), L(u0 + 2.6, -0.4), L(u0 + 2.6, -2.8), L(u0 + 4.4, -2.8), L(u0 + 4.4, -0.4), L(u0 + 5.8, -0.4)], '#fff');
  if (k === 'Rht') return `<polygon points="${pts([L(u0, -3.5), ...arcPts(u0, 3.5, -90, 90, base, U, V, 8)])}" fill="#fff" stroke="#000" stroke-width="${sw}"/>`;
  if (k === 'Wz') return `<polyline points="${pts([L(u0, 0), L(u0 + 8, -3), L(u0 + 3, 0), L(u0 + 8, 3)])}" fill="none" stroke="#000" stroke-width="${sw}"/>`;
  if (k === 'Abf') return box(8, 8) + `<circle cx="${f(L(u0 + 4, 0)[0])}" cy="${f(L(u0 + 4, 0)[1])}" r="2.4" fill="#000"/>`;
  if (k === 'LfA') return box(9, 6) + ltxt(L(u0 + 4.5, 0), 'A', 5.5);
  if (k === 'LfE') return box(9, 6) + ltxt(L(u0 + 4.5, 0), 'E', 5.5);
  if (k === 'LfB') return box(10, 6) + ltxt(L(u0 + 5, 0), z || '6', 5.5);
  if (k === 'Lfs' || k === 'GTafel') return tri() + ltxt(L(u0 + 3, 0), z || '6', 4.5);
  if (k === 'GAnk') return tri() + ltxt(L(u0 + 10.5, -5.5), z || '6', 5);
  if (['LZB', 'ZBS', 'PZBBU', 'OB'].includes(k)) return box(12, 6) + ltxt(L(u0 + 6, 0), { LZB: 'LZB', ZBS: 'ZBS', PZBBU: 'PZB-BÜ', OB: 'OB' }[k], 4.2);
  return box(9, 6);   // Bkz
}

function tafel(o, base, U, V, px) {   // Tafeln, Nebensignale, Orientierungs-, Langsamfahr-, Rangier-, Zugpersonal- und BÜ-Zeichen
  const map = (u, v) => add(add(base, U, 8 + u), V, v), k = o.kind;
  let out;
  if (k === 'Ne14') out = drawPrims(pfeilGlyph(o, true), map, px);
  else if (k === 'Bkz' && o.props.pfeil) out = drawPrims(pfeilGlyph(o, false), map, px);
  else if (GLYPHS[k]) out = drawPrims(GLYPHS[k](o), map, px);
  else out = tafelBase(o, base, U, V, px);
  if (k === 'Vtafel' && o.props.verkuerzt) out += drawPrims([{ k: 'p', pts: [[3.6, 7.8], [7.2, 7.8], [5.4, 5], ], f: '#fff' }], map, px);   // Ne 2 im verkürzten Regelvorsignalabstand
  if (k === 'Lfs') out += drawPrims([{ k: 'c', cx: 2.6, cy: 6, r: 1, f: '#fff' }, { k: 'c', cx: 5.6, cy: 6, r: 1, f: '#fff' }], map, px);   // Lf 1: Nachtzeichen
  if (o.props.zuordnung) out += drawPrims(zuordnung(o.props.zuordnung), (u, v) => map(u, v + 9), px);   // Zuordnungstafel mit Richtungspfeil
  return out;
}
/** Befestigung des Signals (A01 Abschn. 5): Fuß/Mast je Art; Ausleger und Brücke spannen über das Gleis (Gleis liegt bei v = −7). */
function befest(o, base, Tf, N, px) {
  const b = o.props.befestigung || 'mast', Lb = (u, v) => add(add(base, Tf, u), N, v), ln = (u1, v1, u2, v2, w = 1) => line(Lb(u1, v1), Lb(u2, v2), w * px);
  const mast = ln(0, 0, 8, 0), foot = ln(0, -3, 0, 3), poly = (u, v, w, h) => `<polygon points="${pts([Lb(u, v), Lb(u + w, v), Lb(u + w, v + h), Lb(u, v + h)])}" fill="#fff" stroke="#000" stroke-width="${f(px)}"/>`;
  switch (b) {
    case 'zwei': return ln(0, -2.4, 8, -2.4) + ln(0, 2.4, 8, 2.4) + ln(0, -3.8, 0, -1) + ln(0, 1, 0, 3.8);
    case 'pfosten': return mast + ln(0, -1.2, 0, 1.2);
    case 'niedrig': return ln(0, 0, 6, 0) + ln(0, -3, 0, 3) + ln(1.8, -3, 1.8, 3);
    case 'schiene': return mast + ln(-1.5, -2.6, 1.5, 2.6, 1.4);
    case 'gleisabschluss': return mast + foot + ln(-2.4, -3, -2.4, 3) + ln(0, -3, -2.4, -3) + ln(0, 0, -2.4, 0) + ln(0, 3, -2.4, 3);
    case 'decke': return mast + ln(0, -3.6, 0, 3.6, 1.9) + ln(-1.6, 0, 0, 0);
    case 'wand': return mast + ln(0, -3.6, 0, 3.6) + ln(-2.2, -3.6, -2.2, 3.6) + ln(-2.2, -3.6, 0, -3.6) + ln(-2.2, 3.6, 0, 3.6);
    case 'kettenwerk': { const c = Lb(0, 0); return mast + `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="1.8" fill="#000"/>`; }
    case 'ol': { const c = Lb(0, 0); return mast + `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="1.8" fill="#fff" stroke="#000" stroke-width="${f(px)}"/>`; }
    case 'ausleger_l': return mast + poly(-1.6, -19, 3.2, 21) + ln(-3.6, 2, 3.6, 2, 1.3);
    case 'ausleger_m': return mast + poly(-1.6, -19, 3.2, 21) + ln(-3.6, -8, 3.6, -8, 1.3);
    case 'bruecke': return mast + poly(-1.6, -25, 3.2, 37) + ln(-3.6, 12, 3.6, 12, 1.3) + ln(-3.6, -25, 3.6, -25, 1.3);
    default: return mast + foot;
  }
}
function drawSignal(plan, o, px, ui, km, showKm) {
  const P = objPose(plan, o); if (!P) return '';
  const { pos, T, N } = P, d = o.dir >= 0 ? 1 : -1, K = SIGNAL_KINDS[o.kind] || {}, Tf = [T[0] * d, T[1] * d];
  let out = '', hitAt = pos;
  const sw = 1 * px, tmap = (u, v) => add(add(pos, Tf, u), N, v);
  if (K.mast) {
    // Symbol neben dem Gleis, in Fahrtrichtung "abgeklappt": Befestigung – Mast – Schirm bzw. Tafel
    const base = add(pos, N, 7); hitAt = add(base, Tf, 8);
    const sym = SCHIRM_W[o.kind] ? schirm(o.kind, o.props.bedienung || 'zug', base, Tf, N, px) : tafel(o, base, Tf, N, px);
    out += befest(o, base, Tf, N, px) + sym + zusatz(o, base, Tf, N, px);
    if (o.props.kennlicht && SCHIRM_W[o.kind]) out += drawPrims([{ k: 'c', cx: 8 + SCHIRM_W[o.kind] - 0.4, cy: -4.4, r: 1.2, f: '#fff' }], (u, v) => add(add(base, Tf, u), N, v), px);   // Kennlicht/Zusatzlicht
    out += txt(add(base, Tf, -(4 + String(o.props.name || '').length * 2.4)), o.props.name, 7.5);
    if (showKm && km) {   // Kilometerangabe auf dünner Linie vom Symbolfuß weg, von rechts lesbar
      const e = P.e, a = km.get(key(e.a)), b = km.get(key(e.b));
      if (a != null && b != null) out += line(add(base, N, 3), add(base, N, 14), 0.6 * px) + txt(add(base, N, 15.5), fmtKm(a + (b - a) * o.t), 5.5, { rotate: -90, fixed: true, anchor: N[1] > 0 ? 'end' : 'start' });
    }
  } else if (o.kind === 'Gs') {   // Gleissperre: auf-/abliegend, Sperrschuh (schwarz = ferngestellt, schraffiert = ortsgestellt), Pfeil = Auswurfrichtung, optional Gleissperrensignal
    const ab = o.props.grund === 'ab', fill = o.props.antrieb === 'mech' ? 'url(#gp-hatch)' : '#000';
    const q = ab ? [tmap(-6, 1.4), tmap(6, 1.4), tmap(6, 5.4), tmap(-6, 5.4)] : [tmap(2, 6), tmap(-2, 6), tmap(-2, -6), tmap(2, -6)];
    out += `<polygon points="${pts(q)}" fill="${fill}" stroke="#000" stroke-width="${sw}"/>`;
    const a0 = ab ? tmap(-2, 5.4) : tmap(0, 6), tip = ab ? tmap(-6, 11) : tmap(-4, 13);
    out += line(a0, tip, sw) + `<polygon points="${pts([tip, add(add(tip, N, -3.5), Tf, 1.5), add(add(tip, N, -1), Tf, 3.5)])}" fill="#000"/>`;
    if (o.props.gssig) { const c = tmap(ab ? 8 : 6, ab ? 9 : 11); out += line(tmap(ab ? 6 : 2, ab ? 5.4 : 6), c, 0.9 * px) + `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="2.3" fill="#fff" stroke="#000" stroke-width="${f(px)}"/>` + line(add(c, N, 2.3), add(c, N, -2.3), px); }
    out += txt(add(pos, N, 18), (o.props.name || '') + (o.props.fest ? ' fest' : ''), 7.5); hitAt = pos;
  } else if (o.kind === 'AZ') {   // Radsensor (Achszählkontakt): Strich mit zwei Punkten
    const c = add(pos, N, 4);
    const art = o.props.art || 'az', dots = art === 'az' || art === 'bue2' ? [-2.2, 2.2] : [0], fill = art === 'az' || art === 'schalt' ? '#000' : '#fff';   // Achszähl-, Schalt-, BÜ-Schaltkontakt
    out += line(add(c, T, 5), add(c, T, -5), sw) + dots.map((k) => `<circle cx="${f(add(c, T, k)[0])}" cy="${f(add(c, T, k)[1])}" r="1.7" fill="${fill}" stroke="#000" stroke-width="${f(0.8 * px)}"/>`).join('') + txt(add(pos, N, 11), o.props.name, 6.5);
    hitAt = c;
  } else if (o.kind === 'PZB') {   // Gleismagnet: schaltbar = weiß, ständig wirksam = schwarz; 1/2 = Doppelmagnet; GSE/GSA (GÜ-Magnete); F = fahrstraßengesteuert
    const art = o.props.art || 'magnet', f2 = o.props.freq || '1', dbl = f2 === '1/2', black = o.props.wirksam === 'staendig' || art === 'gse' || art === 'gsa';
    const boxes = dbl ? [R_(-6.6, 1, 6, 4.4), R_(0.6, 1, 6, 4.4)] : [R_(-3, 1, 6, 4.4)];
    out += drawPrims([...boxes.map((r) => ({ ...r, f: black ? '#000' : '#fff' })), { k: 't', x: 0, y: 10, s: art === 'gse' ? 'GSE' : art === 'gsa' ? 'GSA' : f2 || o.props.name, size: 5.6 }, ...(o.props.fahrstrasse ? [{ k: 't', x: dbl ? 10 : 7.5, y: 3.4, s: 'F', size: 6 }] : [])], tmap, px);
    hitAt = tmap(0, 3);
  } else if (o.kind === 'Balise') {   // Datenpunkt (Balise): Rechteck mittig auf der Gleislinie, schwarz = gesteuert; Spitze bei mehreren Balisen; GNT-Rhombus; ETCS Class B
    const g = !!o.props.gesteuert, gnt = o.props.gnt, multi = +o.props.balisen > 1, cb = !!o.props.classb;
    const prims = [R_(-4.5, -2.4, 9, 4.8, gnt || cb ? '#fff' : g ? '#000' : '#fff')];
    if (multi || cb || gnt === 'beide') prims.push({ k: 'p', pts: [[4.5, -2.4], [8.4, 0], [4.5, 2.4]], f: gnt || cb ? '#fff' : g ? '#000' : '#fff' });
    if (gnt === 'beide') prims.push({ k: 'p', pts: [[-4.5, -2.4], [-8.4, 0], [-4.5, 2.4]], f: '#fff' });
    if (gnt) for (const sd of gnt === 'beide' ? [-1, 1] : [gnt === 'links' ? -1 : 1]) { const c = sd * 2.2; prims.push({ k: 'p', pts: [[c, -1.8], [c + 1.8, 0], [c, 1.8], [c - 1.8, 0]], f: g ? '#000' : '#fff' }); }   // Rhombus = Fahrtrichtung der Information
    if (cb) prims.push({ k: 'p', pts: [[-3.4, 1.6], [-1.8, -1.6], [-0.2, 1.6]], f: g ? '#000' : '#fff' }, { k: 'p', pts: [[0.4, 1.6], [2, -1.6], [3.6, 1.6]], f: g ? '#000' : '#fff' });
    prims.push({ k: 't', x: 0, y: 8, s: o.props.name || '', size: 6.5 });
    out += drawPrims(prims, tmap, px);
  } else if (ONTRACK[o.kind]) {   // Ortung/Zugeinwirkung: Schienenkontakt, isolierte Schiene, Gleisstromkreis, Schleife
    out += drawPrims(ONTRACK[o.kind](o), tmap, px); hitAt = tmap(0, 3);
  }
  if (ui) out += `<circle class="hit" data-id="${o.id}" data-t="obj" cx="${f(hitAt[0])}" cy="${f(hitAt[1])}" r="${9 * px}" fill="transparent"/>`;
  return out;
}
const R_ = (x, y, w, h, fl = '#fff') => ({ k: 'r', x, y, w, h, f: fl });

function drawPlatform(plan, o, px, ui) {
  const P0 = objPose(plan, o, o.t0), P1 = objPose(plan, o, o.t1); if (!P0) return '';
  const q = [add(P0.pos, P0.N, 5), add(P1.pos, P0.N, 5), add(P1.pos, P0.N, 15), add(P0.pos, P0.N, 15)];
  const nl = Math.abs(o.t1 - o.t0) * P0.g.lenM, mid = lerp(P0.pos, P1.pos, 0.5);
  return `<polygon points="${pts(q)}" fill="#e6e6e6" stroke="#000" stroke-width="${px}" ${ui ? `class="hit" data-id="${o.id}" data-t="obj"` : ''}/>` +
    txt(add(mid, P0.N, 10), `${o.props.name || ''}${o.props.name ? ' · ' : ''}Nl ${Math.round(nl)} m`, 6, { fixed: true }) +
    (o.props.zugang ? (() => { const c = add(add(P1.pos, P0.N, 9), unit(P0.pos, P1.pos), 5); return `<polygon points="${pts([[c[0], c[1] - 2.6], [c[0] + 2.6, c[1]], [c[0], c[1] + 2.6], [c[0] - 2.6, c[1]]])}" fill="${o.props.zugang === 'haupt' ? '#000' : '#fff'}" stroke="#000" stroke-width="${f(px)}"/>`; })() : '') +
    (o.props.dach ? line(add(P0.pos, P0.N, 16), add(P1.pos, P0.N, 16), px, 'stroke-dasharray="6 2"') + line(add(P0.pos, P0.N, 14), add(P0.pos, P0.N, 18), px) + line(add(P1.pos, P0.N, 14), add(P1.pos, P0.N, 18), px) : '');   // Bahnsteigdach
}

export function renderPlan(plan, o) {
  const { px, layers = {}, ui = false, sel = new Set(), issues = [], km, idx, extra = '' } = o;
  const L = (k) => layers[k] !== false;
  placed = [];
  let plat = '', edges = '', sws = '', nodes = '', sigs = '', labs = '', kms = '', ovl = '';
  const showKm = L('bemassung');
  const wOf = (e) => (e ? (e.props.trackClass === 'haupt' ? 2.8 : 1.2) : 1.6);   // Hauptgleis dick, Nebengleis dünn (9002 Abschn. 12)

  const LINE_STYLE = { stellbereich: ['9 3 1.5 3', 1.1], nahstell: ['9 3 1.5 3 1.5 3', 2], grenze: ['6 3 1.2 3', 1.2], kabel: ['9 2.5', 2], fernmelde: ['9 2.5 9 2.5', 1.2], gemeinschaft: ['9 2.5 1 2.5', 1.4], wand: ['', 3.2], bereich: ['', 1] };
  for (const ob of Object.values(plan.objects)) {
    if (ob.type === 'platform' && L('bahnsteige')) plat += drawPlatform(plan, ob, px, ui);
    else if (ob.type === 'signal' && L('signale')) sigs += drawSignal(plan, ob, px, ui, km, showKm);
    else if (ob.type === 'line' && L('beschriftung')) {   // Stellbereichs-/Nahstellbereichsgrenze, Kabeltrassen (9002 Abschn. 14–15)
      const [dash, w] = LINE_STYLE[ob.style] || LINE_STYLE.stellbereich, a = [ob.x1, ob.y1], b = [ob.x2, ob.y2];
      plat += line(a, b, w * px, dash ? `stroke-dasharray="${dash}"` : '') + txt(add(lerp(a, b, 0.5), [0, 1], -7), ob.props.text, 7);
      if (ob.style === 'bereich') { const u = unit(a, b), nr = [-u[1], u[0]]; plat += line(add(a, nr, 4), add(a, nr, -4), px) + line(add(b, nr, 4), add(b, nr, -4), px); }   // Sonstiger technischer Bereich: Endstriche
      if (ui) plat += `<line class="hit" data-id="${ob.id}" data-t="obj" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="transparent" stroke-width="${12 * px}"/>`;
    } else if (ob.type === 'dep' && L('signale')) {   // Folgeabhängigkeit: Verbindungslinie zwischen Schlosssymbolen (9002 S. 8)
      const a = elementPos(plan, ob.from), b = elementPos(plan, ob.to); if (!a || !b) continue;
      const top = Math.min(a[1], b[1]) - 26, d = `M${f(a[0])} ${f(a[1] - 6)}V${f(top)}H${f(b[0])}V${f(b[1] - 6)}`;
      sigs += txt([(a[0] + b[0]) / 2, top - 5], ob.props.text, 6.5, { fixed: true }) + `<path d="${d}" fill="none" stroke="#000" stroke-width="${f((ob.props.dick ? 3 : 1) * px)}"/>` + (ui ? `<path class="hit" data-id="${ob.id}" data-t="obj" d="${d}" fill="none" stroke="transparent" stroke-width="${10 * px}"/>` : '');
    }
  }
  if (L('gleise')) for (const e of Object.values(plan.edges)) {
    const g = edgeGeom(plan, e), w = wOf(e) * px, name = e.props.name ? (e.props.strecke ? `(${e.props.name})` : e.props.name) : '';   // Streckengleisnummer in Klammern
    const dashA = e.props.ueberdeckt ? `stroke-dasharray="${f(9 * px)} ${f(5 * px)}"` : '';   // überdecktes Gleis: gestrichelt
    const T = unit(g.a, g.b), mid = lerp(g.a, g.b, 0.5), gap = name && L('beschriftung') ? Math.max(5, name.length * 3.4 + 3) : 0;
    const ln = (a, b, extraAttr = '') => line(a, b, w, extraAttr + ' ' + (extraAttr.includes('dasharray') ? '' : dashA));
    if (e.props.structure === 'bruecke') edges += ln(g.a, g.b, `stroke-opacity=".28" style="stroke-width:${f(w * 3.4)}px"`);
    if (e.props.structure === 'tunnel') edges += ln(g.a, g.b, `stroke-dasharray="${6 * px} ${5 * px}" stroke-opacity=".35" style="stroke-width:${f(w * 4)}px"`);
    if (gap && g.len > gap * 2 + 24) {   // Gleisnummer in unterbrochener Gleislinie (9001 Abschn. 2)
      edges += ln(g.a, add(mid, T, -gap / 2)) + ln(add(mid, T, gap / 2), g.b);
      labs += txt(mid, name, 8.5, { fixed: true });
    } else edges += ln(g.a, g.b);
    if (e.props.bau) { const nz = unit(g.a, g.b); for (const k of [12, 21, 30]) { const q = add(g.a, nz, k); edges += line(add(q, [-1, -1], 3), add(q, [1, 1], 3), 1.7 * px) + line(add(q, [-1, 1], 3), add(q, [1, -1], 3), 1.7 * px); } labs += txt(add(add(g.a, nz, Math.min(g.len / 2, 56)), [0, 1], -9), e.props.bau, 7.5, { fixed: true }); }   // Gleisbaubereich (gesperrt, ausgebaut, Baugleis …)
    if (e.props.nichtElektr) edges += line(add(mid, T, 0), add(mid, [-T[1], T[0]], 5), px) + `<polygon points="${pts([add(mid, T, 0), add(add(mid, T, 5), [-T[1], T[0]], 5), add(mid, T, 10), add(add(mid, T, 5), [-T[1], T[0]], -5)])}" fill="#fff" stroke="#000" stroke-width="${f(px)}"/>`;   // nicht elektrifiziertes Gleis
    if (ui) edges += `<line class="hit" data-id="${e.id}" data-t="edge" x1="${f(g.a[0])}" y1="${f(g.a[1])}" x2="${f(g.b[0])}" y2="${f(g.b[1])}" stroke="transparent" stroke-width="${14 * px}"/>`;
  }
  for (const n of Object.values(plan.nodes)) {
    const c = [n.x, n.y];
    if (isTurnout(n)) {
      if (!L('weichen')) continue;
      const ed = (p) => idx && idx.portEdge.get(n.id + ':' + p);
      const wv = n.kind === 'switch' ? [wOf(ed('stem')), wOf(ed('straight')), wOf(ed('branch'))] : [wOf(ed('w1')), wOf(ed('w2')), 1];
      sws += drawSwitchShape(n, px, { w: wv });
      if (L('beschriftung') && n.kind !== 'switch') {   // Nummer oben mittig, Zungenpaare A/B bzw. A–D (9002 S. 6, 9001 Abschn. 3 (3))
        const { u, dn, b } = xFrame(n), up = [-dn[0], -dn[1]], at = (su, sv) => add(add(c, u, su * 0.5 * S), up, sv * (b + 10));
        labs += txt(at(0, 1), n.props.name, 9);
        if (n.kind === 'crossing') labs += txt(at(-1, 1), 'A', 6.5) + txt(at(1, 1), 'B', 6.5);
        else labs += txt(at(-1, 1), 'A', 6.5) + txt(at(1, 1), 'D', 6.5) + txt(at(-1, -1), 'B', 6.5) + txt(at(1, -1), 'C', 6.5);
      }
      if (L('beschriftung') && n.kind === 'switch') {
        // Weichennummer auf der Zweigseite an der Weichenmitte; Zusatz (Pr, RH, …) am Weichenanfang gegenüber
        const ref = portPos(n, 'branch'), sPort = portPos(n, 'stem'), u = unit(sPort, portPos(n, 'straight'));
        let v = [-u[1], u[0]]; if ((ref[0] - c[0]) * v[0] + (ref[1] - c[1]) * v[1] < 0) v = [-v[0], -v[1]];
        const bogen = n.props.form === 'bogen', nm0 = n.props.name || '', nm = n.props.lage ? (n.props.klammer ? `(${nm0} ${n.props.lage})` : `${nm0} (${n.props.lage})`) : n.props.klammer ? `(${nm0})` : nm0;   // Bogenweiche: Nummer am Weichenanfang, sonst an der Weichenmitte; Lage R/L, Klammer
        labs += txt(bogen ? add(add(sPort, v, 12), u, 4) : add(add(c, v, 13), u, -3), nm, 9);
        if (n.props.zprk) labs += txt(add(lerp(sPort, c, 0.5), v, -6), 'Zprk', 5.2, { italic: true });   // Zungenprüfkontakt zwischen WA und WM
        if (n.props.zusatz) labs += txt(add(sPort, v, -9), n.props.zusatz, 6.5, { italic: true });
      }
      if (ui) sws += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${S * 0.7}" fill="transparent"/>`;
    } else if (n.kind === 'buffer' && L('gleise')) {   // Festprellbock/Kopframpe: Klammer am Gleisende (9002 Abschn. 12)
      const e = idx && portsOf(n).map((p) => idx.portEdge.get(key({ n: n.id, p }))).find(Boolean);
      let u = [1, 0];
      if (e) { const g = edgeGeom(plan, e); u = e.a.n === n.id ? unit(g.b, g.a) : unit(g.a, g.b); }
      const nr = [-u[1], u[0]], a = add(c, nr, 5), b = add(c, nr, -5), w = 1.4 * px, art = n.props.art || 'fest', st = `fill="none" stroke="#000" stroke-width="${f(w)}"`;
      if (art === 'fest') nodes += `<polyline points="${pts([add(a, u, -3.5), a, b, add(b, u, -3.5)])}" ${st}/>`;                       // Festprellbock / Kopframpe
      else if (art === 'brems') nodes += `<polyline points="${pts([add(a, u, 3.5), a, b, add(b, u, 3.5)])}" ${st}/>` + line(c, add(c, u, 10), w);   // Bremsprellbock: Gleis läuft weiter
      else if (art === 'kreuz') nodes += line(add(add(c, u, 4), nr, 4), add(add(c, u, -4), nr, -4), w) + line(add(add(c, u, 4), nr, -4), add(add(c, u, -4), nr, 4), w);   // Schwellenkreuz
      else if (art === 'beweglich') nodes += `<polyline points="${pts([add(a, u, -3.5), a, b, add(b, u, -3.5)])}" ${st}/><path d="M${f(add(c, u, 0)[0])} ${f(add(c, u, 0)[1])}" ${st}/>` + `<polyline points="${pts(arcPts(0, 3.5, -90, 90, add(c, u, 3), u, nr, 8))}" ${st}/>`;
      else nodes += line(add(c, nr, 6), add(c, nr, -6), w) + txt(add(c, u, 9), n.props.text || 'Art', 6, { fixed: true });                // Sonstige (Drehscheibe, Schiebebühne)
      if (ui) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${9 * px}" fill="transparent"/>`;
    } else if (n.kind === 'label' && L('beschriftung')) {   // Textelement, z. B. Betriebsstelle mit Kennzahl (9001 Abschn. 1 (6), (9))
      const lines = (String(n.props.text || '') + (n.props.zeile2 ? '\n' + n.props.zeile2 : '')).split('\n'), sz = +n.props.size || 10;
      lines.forEach((t, i) => { labs += txt([c[0], c[1] + i * sz * 1.25], t, i ? sz * 0.8 : sz, { fixed: true, weight: i ? 400 : (n.props.fett ? 700 : 400) }); });
      if (ui) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${10 * px}" fill="transparent"/>`;
    } else if (n.kind === 'building' && L('beschriftung')) {   // Gebäude und Stellwerks-Standorte (A01 Abschn. 2), tabellengesteuert
      const B = BUILDINGS[n.props.art] || BUILDINGS.allgemein, bw = +n.props.w || B.w || 40, bh = +n.props.h || B.h || 24, x0 = c[0] - bw / 2, y0 = c[1] - bh / 2;
      const fl = B.fill === 'cross' ? 'url(#gp-cross)' : B.fill, sk = `stroke="#000" stroke-width="${f(px)}"`;
      if (!B.bare) nodes += B.shape === 'oct' ? `<polygon points="${pts([[x0 + bw * 0.3, y0], [x0 + bw * 0.7, y0], [x0 + bw, y0 + bh * 0.3], [x0 + bw, y0 + bh * 0.7], [x0 + bw * 0.7, y0 + bh], [x0 + bw * 0.3, y0 + bh], [x0, y0 + bh * 0.7], [x0, y0 + bh * 0.3]])}" fill="${fl}" ${sk}/>` : `<rect x="${f(x0)}" y="${f(y0)}" width="${bw}" height="${bh}" fill="${fl}" ${sk}/>`;
      if (B.bar) nodes += `<rect x="${f(c[0] - bw * 0.15)}" y="${f(c[1] - bh * 0.3)}" width="${f(bw * 0.3)}" height="${f(bh * 0.2)}" fill="#000"/>`;
      if (B.slot) nodes += `<rect x="${f(c[0] - bw * 0.15)}" y="${f(c[1] - bh * 0.3)}" width="${f(bw * 0.3)}" height="${f(bh * 0.2)}" fill="#fff" ${sk}/>`;
      if (B.dot) nodes += `<circle cx="${f(c[0])}" cy="${f(c[1] + bh * 0.1)}" r="${f(Math.min(bw, bh) * 0.13)}" fill="${B.dot}" ${sk}/>`;
      labs += txt([c[0], y0 - 7], n.props.name, 7.5, { fixed: true });
      if (ui) nodes += `<rect class="hit" data-id="${n.id}" data-t="node" x="${f(x0)}" y="${f(y0)}" width="${bw}" height="${bh}" fill="transparent"/>`;
    } else if (n.kind === 'schluessel' && L('signale')) {   // Schlüsselsperre außen/innen, Schloss, gekuppeltes Riegelschloss; verschlossen = schwarz, aufgeschlossen = Umriss
      const art = n.props.art || (n.props.lage === 'innen' ? 'ssp_innen' : 'ssp_aussen');
      nodes += drawPrims(schluesselPrims(art, n.props.zustand === 'aufgeschlossen'), (u, v) => [c[0] + u, c[1] + v], px);
      labs += txt([c[0], c[1] + 13], n.props.name, 6.5, { fixed: true });
      if (ui) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${9 * px}" fill="transparent"/>`;
    } else if (n.kind === 'sym' && L('signale')) {   // frei platzierbare Symbole (Kabel, Bedienung, BÜ, Ortung, LZB, Technik)
      const S_ = SYMS[n.props.art];
      if (S_) {
        const map = (u, v) => { const [x, y] = rotate(u, n.mirror ? -v : v, n.rot || 0); return [c[0] + x, c[1] + y]; };
        nodes += drawPrims(S_.g(n), map, px);
        if (S_.text) labs += ltxt(c, n.props.text || '1', 6.5); else labs += txt([c[0], c[1] + 14], n.props.text, 6.5, { fixed: true });
      }
      if (ui) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${10 * px}" fill="transparent"/>`;
    } else if (n.kind === 'point') {
      if (ui && L('gleise') && !n.props.gelenk) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${4 * px}" fill="#fff" stroke="#667" stroke-width="${px}"/>`;
      const kmv = parseFloat(n.props.km);
      if (showKm && Number.isFinite(kmv)) {   // Kilometer-/Hektometerangabe (Ring bzw. Doppelring) mit Wert darüber
        const whole = Math.abs(kmv * 10 - Math.round(kmv * 10)) < 1e-6 && Math.round(kmv * 10) % 10 === 0, cc = add(c, [0, 1], 15);
        kms += `<circle cx="${f(cc[0])}" cy="${f(cc[1])}" r="2.8" fill="#fff" stroke="#000" stroke-width="${f(px)}"/>` + (whole ? `<circle cx="${f(cc[0])}" cy="${f(cc[1])}" r="1.2" fill="none" stroke="#000" stroke-width="${f(px)}"/>` : '') +
          txt(add(cc, [0, 1], -7), kmv.toFixed(1).replace('.', ','), 6.5, { fixed: true });
      }
      if (L('beschriftung') && n.props.name) labs += txt([c[0], c[1] + 14], n.props.name, 8);
    }
  }
  if (ui) {
    for (const id of sel) {
      const p = elementPos(plan, id); if (!p) continue;
      if (plan.edges[id]) { const g = edgeGeom(plan, plan.edges[id]); ovl += `<line x1="${f(g.a[0])}" y1="${f(g.a[1])}" x2="${f(g.b[0])}" y2="${f(g.b[1])}" stroke="#1a73e8" stroke-opacity=".35" stroke-width="${9 * px}" stroke-linecap="round"/>`; }
      else ovl += `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${plan.nodes[id] && plan.nodes[id].kind !== 'point' && plan.nodes[id].kind !== 'buffer' ? S * 0.9 : 11 * px}" fill="#1a73e8" fill-opacity=".18" stroke="#1a73e8" stroke-width="${1.5 * px}"/>`;
    }
    for (const [k, i] of issues.entries()) {
      const p = elementPos(plan, i.targets[0]); if (!p) continue;
      const col = i.sev === 'error' ? '#d93025' : '#f29900';
      ovl += `<g class="mk" data-issue="${k}"><title>${esc(i.msg)}</title><circle cx="${f(p[0] + 10 * px)}" cy="${f(p[1] - 14 * px)}" r="${7.5 * px}" fill="${col}" stroke="#fff" stroke-width="${px}"/><text x="${f(p[0] + 10 * px)}" y="${f(p[1] - 14 * px + 3.2 * px)}" font-size="${10 * px}" font-weight="700" text-anchor="middle" fill="#fff">!</text></g>`;
    }
  }
  return `${HATCH(px)}<g font-family="Arial, Helvetica, sans-serif">${plat}${edges}${sws}${nodes}${sigs}${labs}${kms}</g><g class="ovl">${ovl}${extra}</g>`;
}
