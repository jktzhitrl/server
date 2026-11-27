// Renderer: Plan → SVG-Markup (Weltkoordinaten). Kein DOM-Zugriff, daher auch für Export nutzbar.
// px = Weltlängen pro Bildschirm-/Papier-Pixel (Strichstärken skalieren damit).
import { S, SIGNAL_KINDS, edgeGeom, portPos, objPose, elementPos, nodeKm, fmtKm, portsOf, key } from './model.js';
import { lerp } from './geometry.js';

export const LAYERS = { gleise: 'Gleise', weichen: 'Weichen', signale: 'Signale/LST', bahnsteige: 'Bahnsteige', beschriftung: 'Beschriftung', bemassung: 'Kilometrierung' };
const f = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
// Beschriftungen weichen bereits gesetzten Texten aus (Kandidaten-Offsets, erste freie Position gewinnt)
let placed = [];
const OFFS = [[0, 0], [0, -9], [0, 9], [14, 0], [-14, 0], [0, -18], [0, 18], [22, -9], [-22, -9], [22, 9], [-22, 9]];
const boxOf = (x, y, s, size) => { const w = String(s).length * size * 0.56; return [x - w / 2, y - size * 0.8, x + w / 2, y + size * 0.25]; };
const hits = (a, b) => a[0] < b[2] + 1 && a[2] > b[0] - 1 && a[1] < b[3] + 1 && a[3] > b[1] - 1;
const txt = (p, s, size, o = {}) => {
  if (!s) return '';
  let q = p;
  if (!o.fixed) q = OFFS.map((d) => [p[0] + d[0], p[1] + d[1]]).find((c) => !placed.some((b) => hits(boxOf(c[0], c[1], s, size), b))) || p;
  placed.push(boxOf(q[0], q[1], s, size));
  return `<text x="${f(q[0])}" y="${f(q[1])}" font-size="${size}" text-anchor="${o.anchor || 'middle'}" fill="${o.fill || '#222'}" ${o.weight ? `font-weight="${o.weight}"` : ''}>${esc(s)}</text>`;
};

export function drawSwitchShape(n, px, { color = '#111', opacity = 1 } = {}) {
  const c = [n.x, n.y];
  if (n.kind === 'switch') {
    const s = portPos(n, 'stem'), t = portPos(n, 'straight'), b = portPos(n, 'branch');
    const l = Math.hypot(t[0] - s[0], t[1] - s[1]) || 1, u = [(t[0] - s[0]) / l, (t[1] - s[1]) / l], nr = [-u[1], u[0]];
    const P = (q) => f(q[0]) + ',' + f(q[1]);
    const wa = [add(s, nr, 5), add(s, nr, -5)];                                   // Weichenanfang (Querstrich an der Wurzel)
    const herz = [add(c, u, 1), add(add(c, u, 6), nr, 2.2), add(add(c, u, 6), nr, -2.2)]; // Herzstück: Keil, Spitze zur Wurzel
    return `<g opacity="${opacity}" stroke="${color}" stroke-width="${2.4 * px}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M${f(s[0])} ${f(s[1])}L${f(c[0])} ${f(c[1])}L${f(t[0])} ${f(t[1])}M${f(c[0])} ${f(c[1])}L${f(b[0])} ${f(b[1])}"/><path d="M${f(wa[0][0])} ${f(wa[0][1])}L${f(wa[1][0])} ${f(wa[1][1])}" stroke-width="${1.6 * px}"/><polygon points="${herz.map(P).join(' ')}" fill="${color}" stroke-width="${0.6 * px}"/></g>`;
  }
  const [w1, e1, w2, e2] = ['w1', 'e1', 'w2', 'e2'].map((p) => portPos(n, p));
  return `<g opacity="${opacity}" stroke="${color}" stroke-width="${2.4 * px}" fill="none" stroke-linecap="round"><path d="M${f(w1[0])} ${f(w1[1])}L${f(e1[0])} ${f(e1[1])}M${f(w2[0])} ${f(w2[1])}L${f(e2[0])} ${f(e2[1])}"/><circle cx="${f(c[0])}" cy="${f(c[1])}" r="${3 * px}" fill="#fff"/></g>`;
}

function drawSignal(plan, o, px, ui) {
  const P = objPose(plan, o); if (!P) return '';
  const { pos, T, N } = P, d = o.dir >= 0 ? 1 : -1, K = SIGNAL_KINDS[o.kind] || {}, col = '#111';
  let out = '', hitAt = pos;
  if (K.mast) {
    const head = add(pos, N, 10); hitAt = head;
    out += `<line x1="${f(pos[0])}" y1="${f(pos[1])}" x2="${f(head[0])}" y2="${f(head[1])}" stroke="${col}" stroke-width="${1.4 * px}"/>`;
    const tri = [add(head, T, d * 9), add(add(head, T, d * 4), N, 3.5), add(add(head, T, d * 4), N, -3.5)].map((q) => f(q[0]) + ',' + f(q[1])).join(' ');
    const tp = (fill) => `<polygon points="${tri}" fill="${fill}" stroke="${col}" stroke-width="${0.8 * px}"/>`;
    if (o.kind === 'Hp') out += `<circle cx="${f(head[0])}" cy="${f(head[1])}" r="3.6" fill="#d32f2f" stroke="${col}" stroke-width="${0.8 * px}"/>` + tp('#d32f2f');
    else if (o.kind === 'Vr') out += `<circle cx="${f(head[0])}" cy="${f(head[1])}" r="3.6" fill="#ffd54f" stroke="${col}" stroke-width="${0.8 * px}"/>` + tp('#ffd54f');
    else if (o.kind === 'Ls') out += `<rect x="${f(head[0] - 3.2)}" y="${f(head[1] - 3.2)}" width="6.4" height="6.4" fill="#1565c0" stroke="${col}" stroke-width="${0.8 * px}"/>` + tp('#1565c0');
    else if (o.kind === 'Sh2') out += `<polygon points="${f(head[0])},${f(head[1] - 4.6)} ${f(head[0] + 4.6)},${f(head[1])} ${f(head[0])},${f(head[1] + 4.6)} ${f(head[0] - 4.6)},${f(head[1])}" fill="#fff" stroke="#d32f2f" stroke-width="${1.4 * px}"/>`;
    else out += `<rect x="${f(head[0] - 4)}" y="${f(head[1] - 2.6)}" width="8" height="5.2" fill="#fff" stroke="${col}" stroke-width="${1 * px}"/>`;
    out += txt(add(head, N, 9), o.props.name, 7, { fill: '#a00' });
  } else if (o.kind === 'Gs') {
    const a = add(pos, N, 7), b = add(pos, N, -7);
    out += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${col}" stroke-width="${3.2 * px}"/>` + txt(add(pos, N, 12), o.props.name, 7);
  } else if (o.kind === 'AZ') {
    out += `<circle cx="${f(pos[0])}" cy="${f(pos[1])}" r="3.4" fill="#fff" stroke="${col}" stroke-width="${1.2 * px}"/>` + txt(add(pos, N, 9), o.props.name, 6.5);
  } else if (o.kind === 'PZB') {
    const q = [add(add(pos, T, 2.6), N, 2.6), add(add(pos, T, -2.6), N, 2.6), add(add(pos, T, -2.6), N, -2.6), add(add(pos, T, 2.6), N, -2.6)].map((r) => f(r[0]) + ',' + f(r[1])).join(' ');
    out += `<polygon points="${q}" fill="#2e7d32" stroke="${col}" stroke-width="${0.8 * px}"/>` + txt(add(pos, N, 9), o.props.name, 6.5);
  } else {
    out += `<polygon points="${f(pos[0])},${f(pos[1] - 4)} ${f(pos[0] + 4)},${f(pos[1])} ${f(pos[0])},${f(pos[1] + 4)} ${f(pos[0] - 4)},${f(pos[1])}" fill="#f9a825" stroke="${col}" stroke-width="${0.8 * px}"/>` + txt(add(pos, N, 9), o.props.name, 6.5);
  }
  if (ui) out += `<circle class="hit" data-id="${o.id}" data-t="obj" cx="${f(hitAt[0])}" cy="${f(hitAt[1])}" r="${9 * px}" fill="transparent"/>`;
  return out;
}

function drawPlatform(plan, o, px, ui) {
  const P0 = objPose(plan, o, o.t0), P1 = objPose(plan, o, o.t1); if (!P0) return '';
  const q = [add(P0.pos, P0.N, 5), add(P1.pos, P0.N, 5), add(P1.pos, P0.N, 13), add(P0.pos, P0.N, 13)].map((r) => f(r[0]) + ',' + f(r[1])).join(' ');
  const nl = Math.abs(o.t1 - o.t0) * P0.g.lenM, mid = lerp(P0.pos, P1.pos, 0.5);
  return `<polygon points="${q}" fill="#dcdcdc" stroke="#444" stroke-width="${px}" ${ui ? `class="hit" data-id="${o.id}" data-t="obj"` : ''}/>` +
    txt(add(mid, P0.N, 22), `${o.props.name || ''}${o.props.name ? ' · ' : ''}Nl ${Math.round(nl)} m`, 7, { fill: '#444' });
}

export function renderPlan(plan, o) {
  const { px, layers = {}, ui = false, sel = new Set(), issues = [], km, idx, extra = '' } = o;
  const L = (k) => layers[k] !== false;
  placed = [];
  let plat = '', edges = '', sws = '', nodes = '', sigs = '', labs = '', kms = '', ovl = '';

  for (const ob of Object.values(plan.objects)) {
    if (ob.type === 'platform' && L('bahnsteige')) plat += drawPlatform(plan, ob, px, ui);
    else if (ob.type === 'signal' && L('signale')) sigs += drawSignal(plan, ob, px, ui);
  }
  if (L('gleise')) for (const e of Object.values(plan.edges)) {
    const g = edgeGeom(plan, e), w = (e.props.trackClass === 'haupt' ? 3 : 2) * px, P = (v) => `x${v}`;
    const ln = (extraAttr) => `<line x1="${f(g.a[0])}" y1="${f(g.a[1])}" x2="${f(g.b[0])}" y2="${f(g.b[1])}" ${extraAttr}/>`;
    if (e.props.structure === 'bruecke') edges += ln(`stroke="#9aa3ab" stroke-width="${w * 3.4}" stroke-linecap="butt"`);
    if (e.props.structure === 'tunnel') edges += ln(`stroke="#111" stroke-width="${w * 4}" stroke-dasharray="${6 * px} ${5 * px}" opacity=".35"`);
    edges += ln(`stroke="#111" stroke-width="${w}" stroke-linecap="round"`);
    if (ui) edges += ln(`class="hit" data-id="${e.id}" data-t="edge" stroke="transparent" stroke-width="${14 * px}"`);
    if (L('beschriftung') && e.props.name) labs += txt([(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2 - 6], e.props.name, 8, { fill: '#555' });
  }
  const nameOf = (n) => n.props.name;
  for (const n of Object.values(plan.nodes)) {
    const c = [n.x, n.y];
    if (n.kind === 'switch' || n.kind === 'crossing') {
      if (L('weichen')) {
        sws += drawSwitchShape(n, px);
        const br = n.kind === 'switch' ? portPos(n, 'branch') : portPos(n, 'e2');
        const anchorPt = n.kind === 'switch' ? [(portPos(n, 'stem')[0] + c[0]) / 2, (portPos(n, 'stem')[1] + c[1]) / 2] : c;   // Nummer am Weichenanfang
        if (L('beschriftung')) {
          labs += txt([anchorPt[0], anchorPt[1] + (br[1] < c[1] ? 15 : -9)], nameOf(n), 8.5, { weight: 700 });
          if (n.kind === 'switch' && n.props.type) labs += txt([anchorPt[0], anchorPt[1] + (br[1] < c[1] ? 23 : -17)], n.props.type.replace('EW ', ''), 5.5, { fill: '#666' });
        }
        if (ui) sws += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${S * 0.7}" fill="transparent"/>`;
      }
    } else if (n.kind === 'buffer' && L('gleise')) {
      const e = idx && portsOf(n).map((p) => idx.portEdge.get(key({ n: n.id, p }))).find(Boolean);
      let u = [1, 0];
      if (e) { const g = edgeGeom(plan, e), o2 = e.a.n === n.id ? g.b : g.a, l = Math.hypot(c[0] - o2[0], c[1] - o2[1]) || 1; u = [(c[0] - o2[0]) / l, (c[1] - o2[1]) / l]; }
      const nrm = [-u[1], u[0]], a = add(c, nrm, 7), b = add(c, nrm, -7), a2 = add(c, u, 3);
      nodes += `<path d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}M${f(c[0])} ${f(c[1])}L${f(a2[0])} ${f(a2[1])}" stroke="#111" stroke-width="${3 * px}" stroke-linecap="butt"/>`;
      if (ui) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${9 * px}" fill="transparent"/>`;
    } else if (n.kind === 'point') {
      if (ui && L('gleise')) nodes += `<circle class="hit" data-id="${n.id}" data-t="node" cx="${f(c[0])}" cy="${f(c[1])}" r="${4 * px}" fill="#fff" stroke="#667" stroke-width="${px}"/>`;
      if (L('beschriftung') && n.props.name) labs += txt([c[0], c[1] + 14], n.props.name, 8);
    }
    if (km && L('bemassung') && (n.kind === 'switch' || (n.kind === 'point' && Number.isFinite(parseFloat(n.props.km))))) {
      const k = nodeKm(km, n); if (k != null) kms += txt([c[0], c[1] + (n.kind === 'switch' ? 34 : 26)], 'km ' + fmtKm(k), 6.5, { fill: '#2a6' });
    }
  }
  if (ui) {
    for (const id of sel) {
      const p = elementPos(plan, id); if (!p) continue;
      if (plan.edges[id]) { const g = edgeGeom(plan, plan.edges[id]); ovl += `<line x1="${f(g.a[0])}" y1="${f(g.a[1])}" x2="${f(g.b[0])}" y2="${f(g.b[1])}" stroke="#1a73e8" stroke-opacity=".35" stroke-width="${9 * px}" stroke-linecap="round"/>`; }
      else ovl += `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${plan.nodes[id] && plan.nodes[id].kind !== 'point' && plan.nodes[id].kind !== 'buffer' ? S * 0.9 : 11 * px}" fill="#1a73e8" fill-opacity=".18" stroke="#1a73e8" stroke-width="${1.5 * px}"/>`;
    }
    for (const i of issues) {
      const p = elementPos(plan, i.targets[0]); if (!p) continue;
      const col = i.sev === 'error' ? '#d93025' : '#f29900';
      ovl += `<g><circle cx="${f(p[0] + 10 * px)}" cy="${f(p[1] - 14 * px)}" r="${7.5 * px}" fill="${col}" stroke="#fff" stroke-width="${px}"/><text x="${f(p[0] + 10 * px)}" y="${f(p[1] - 14 * px + 3.2 * px)}" font-size="${10 * px}" font-weight="700" text-anchor="middle" fill="#fff">!</text></g>`;
    }
  }
  return `<g font-family="Arial, Helvetica, sans-serif">${plat}${edges}${sws}${nodes}${sigs}${labs}${kms}</g><g class="ovl">${ovl}${extra}</g>`;
}
