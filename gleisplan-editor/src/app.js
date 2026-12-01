// UI-Controller: Zustand, Werkzeuge, Eingabe, Inspector. Logik liegt in model/ops/validator.
import { elementPos, nodeKm, BUFFER_ARTEN, LINIEN, ZUSATZ, isTurnout, normalizePlan, newPlan, buildIndex, edgeGeom, refPos, portPos, objPose, SIGNAL_KINDS, SWITCH_TYPES, fmtKm, key, portsOf } from './model.js';
import { snap, projectOnSegment, dist } from './geometry.js';
import { addLine, addDep, addNode, addEdge, freePort, nextName, placeSwitchOnEdge, switchFitOnEdge, convertToBuffer, placeObject, deleteIds } from './ops.js';
import { validate } from './validator.js';
import { renderPlan, drawSwitchShape, LAYERS } from './renderer.js';
import { printHtml, planToSvg, printPdf, planToDxf, planBounds, tables, toCsv, download, host } from './export.js';
import { demoPlan } from './demo.js';
import { PALETTE, ITEMS, thumb } from './palette.js';
import { BEFESTIGUNG, SYMS, BUILDINGS, SCHLUESSEL_ARTEN } from './symbols.js';
import { initFahrplan } from './fahrplan-ui.js';
import { initBausteine } from './bausteine-ui.js';
import { initBauplan } from './bauplan-ui.js';
import { fixesFor, autoFixAll } from './fixes.js';
import { reportHtml } from './report.js';
import { autoLabel } from './autolabel.js';

const $ = (s) => document.querySelector(s);
const svg = $('#cv'), world = $('#world');
const AUTOSAVE = 'gleisplan.autosave.v1';
let fpui = null, fpVisible = false;   // Fahrplan-Ansicht (siehe setMode)

const st = {
  plan: null, view: { x: 60, y: 260, k: 1.4 }, tool: 'select', sel: new Set(), issues: [], km: new Map(), idx: null,
  layers: Object.fromEntries(Object.keys(LAYERS).map((k) => [k, true])),
  trackClass: 'haupt', signalKind: 'Hp', lineStyle: 'stellbereich', bArt: 'allgemein', bufferArt: 'fest', nodeProps: {}, active: 'select', hover: null, pending: null, mouse: [0, 0], ghostRot: 0, ghostMirror: false,
  space: false, drag: null, undo: [], redo: [], tab: 'props',
};

// ---------- Hilfsfunktionen ----------
const px = () => 1 / st.view.k;
const tol = () => (st.coarse ? 2 : 1) / st.view.k;   // Trefferradius: mit Finger doppelt so groß
const gridStep = () => (st.plan.settings.snap ? st.plan.settings.grid : 0.001);
const sn = (v) => (st.plan.settings.snap ? snap(v, st.plan.settings.grid) : v);
function toWorld(ev) {
  const r = svg.getBoundingClientRect();
  return [(ev.clientX - r.left - st.view.x) / st.view.k, (ev.clientY - r.top - st.view.y) / st.view.k];
}
function nearestEdge(w, tol) {
  let best = null;
  for (const e of Object.values(st.plan.edges)) {
    const g = edgeGeom(st.plan, e), p = projectOnSegment(w, g.a, g.b);
    if (p.d <= tol && (!best || p.d < best.d)) best = { e, ...p, g };
  }
  return best;
}
function nearestFreePort(w, tol) {
  let best = null;
  for (const n of Object.values(st.plan.nodes)) for (const p of portsOf(n)) {
    if (st.idx.portEdge.has(n.id + ':' + p)) continue;
    const d = dist(w, portPos(n, p));
    if (d <= tol && (!best || d < best.d)) best = { n: n.id, p, d };
  }
  return best;
}
const typeOf = (id) => (st.plan.edges[id] ? 'edge' : st.plan.nodes[id] ? st.plan.nodes[id].kind : st.plan.objects[id]?.type);

// ---------- Historie / Persistenz ----------
const snapshot = () => JSON.stringify(st.plan);
function commit() {
  const s = snapshot(); if (st.undo[st.undo.length - 1] === s) return;
  st.undo.push(s); if (st.undo.length > 200) st.undo.shift(); st.redo = [];
  try { localStorage.setItem(AUTOSAVE, s); } catch {}
  syncButtons();
}
function restore(s) { st.plan = normalizePlan(JSON.parse(s)); st.sel = new Set([...st.sel].filter((id) => typeOf(id))); st.pending = null; changed(); buildInspector(); }
function undo() { if (st.undo.length > 1) { st.redo.push(st.undo.pop()); restore(st.undo[st.undo.length - 1]); syncButtons(); } }
function redo() { if (st.redo.length) { const s = st.redo.pop(); st.undo.push(s); restore(s); syncButtons(); } }
function syncButtons() { $('#b-undo').disabled = st.undo.length < 2; $('#b-redo').disabled = !st.redo.length; }
function loadPlan(p, { fit = true } = {}) {
  st.plan = p; st.sel.clear(); st.pending = null; st.undo = []; st.redo = []; commit(); changed(); buildInspector(); if (fit) fitView();
}

// ---------- Rendering ----------
function changed() {
  if (fpVisible) queueMicrotask(() => fpui?.refresh());
  const v = validate(st.plan); st.issues = v.issues; st.km = v.km; st.idx = v.idx;
  render(); buildIssues(); buildTables();
  const b = $('#badge'); b.textContent = st.issues.length; b.className = 'badge' + (st.issues.some((i) => i.sev === 'error') ? ' err' : st.issues.length ? ' bad' : '');
}
function ghost() {
  const w = st.mouse, p = px();
  if (st.tool === 'select' && st.hover && !st.sel.has(st.hover) && !st.drag) return halo(st.hover, p);
  if (['switch', 'crossing', 'dkw'].includes(st.tool)) {
    let n = { id: 'ghost', kind: st.tool, x: sn(w[0]), y: sn(w[1]), rot: st.ghostRot, mirror: st.ghostMirror, props: {} };
    if (st.tool === 'switch') { const h = nearestEdge(w, 12 * p); const fit = h && switchFitOnEdge(st.plan, h.e.id, w); if (fit) n = { ...n, x: fit.center[0], y: fit.center[1], rot: fit.rot }; }
    return drawSwitchShape(n, p, { color: '#1a73e8', opacity: 0.55 });
  }
  if (st.tool === 'track') {
    let s = '';
    const fp = nearestFreePort(w, 12 * p), tgt = fp ? refPos(st.plan, fp) : [sn(w[0]), sn(w[1])];
    const col = fp ? '#188038' : '#1a73e8';
    s += `<circle cx="${tgt[0]}" cy="${tgt[1]}" r="${(fp ? 8 : 4) * p}" fill="${fp ? 'rgba(24,128,56,.15)' : 'none'}" stroke="${col}" stroke-width="${1.8 * p}"/>`;
    if (fp) s += `<text x="${tgt[0] + 11 * p}" y="${tgt[1] - 9 * p}" font-size="${11 * p}" fill="${col}" font-weight="600">verbinden</text>`;
    if (st.pending) {
      const a = st.pending.anchor, from = a.x != null ? [a.x, a.y] : refPos(st.plan, a.p ? a : { n: a.n, p: freePort(st.plan, st.idx, a.n) || 'a' });
      s += `<line x1="${from[0]}" y1="${from[1]}" x2="${tgt[0]}" y2="${tgt[1]}" stroke="#1a73e8" stroke-width="${2 * p}" stroke-dasharray="${5 * p} ${4 * p}"/>`;
      const len = Math.hypot(tgt[0] - from[0], tgt[1] - from[1]) * (st.plan.settings.mPerUnit || 1);
      if (len > 0.5) s += `<text x="${(from[0] + tgt[0]) / 2 + 8 * p}" y="${(from[1] + tgt[1]) / 2 - 8 * p}" font-size="${12 * p}" fill="#1a73e8" font-weight="600" paint-order="stroke" stroke="#fff" stroke-width="${3 * p}">${len.toFixed(len < 100 ? 1 : 0)} m</text>`;
    }
    return s;
  }
  if (st.tool === 'line' && st.pending?.line) return `<line x1="${st.pending.line[0]}" y1="${st.pending.line[1]}" x2="${sn(w[0])}" y2="${sn(w[1])}" stroke="#1a73e8" stroke-width="${2 * p}" stroke-dasharray="${5 * p} ${4 * p}"/>`;
  if (['signal', 'platform'].includes(st.tool)) {
    const h = nearestEdge(w, 14 * p);
    if (h) return halo(h.e.id, p) + `<circle cx="${h.q[0]}" cy="${h.q[1]}" r="${6 * p}" fill="rgba(26,115,232,.2)" stroke="#1a73e8" stroke-width="${1.5 * p}"/>`;
  }
  return '';
}
function halo(id, p) {
  const pl = st.plan, e = pl.edges[id];
  if (e) { const g = edgeGeom(pl, e); return `<line x1="${g.a[0]}" y1="${g.a[1]}" x2="${g.b[0]}" y2="${g.b[1]}" stroke="#1a73e8" stroke-opacity=".18" stroke-width="${10 * p}" stroke-linecap="round"/>`; }
  const q = elementPos(pl, id); if (!q) return '';
  const big = pl.nodes[id] && isTurnout(pl.nodes[id]);
  return `<circle cx="${q[0]}" cy="${q[1]}" r="${big ? 20 : 11 * p}" fill="#1a73e8" fill-opacity=".12" stroke="#1a73e8" stroke-opacity=".5" stroke-width="${p}"/>`;
}
function render() {
  const v = st.view;
  world.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`);
  world.innerHTML = renderPlan(st.plan, { px: px(), layers: st.layers, ui: true, sel: st.sel, issues: st.issues, km: st.km, idx: st.idx, extra: ghost() });
  const g = st.plan.settings.grid * v.k;
  for (const [id, pid, size] of [['gridMin', 'gMin', g], ['gridMaj', 'gMaj', g * 5]]) {
    const pat = $('#' + pid); pat.setAttribute('width', size); pat.setAttribute('height', size);
    pat.setAttribute('patternTransform', `translate(${v.x % size} ${v.y % size})`);
    pat.firstElementChild.setAttribute('d', `M${size} 0H0V${size}`);
  }
  $('#gridMin').style.display = g < 5 ? 'none' : '';
  $('#status').textContent = `x ${st.mouse[0].toFixed(0)}  y ${st.mouse[1].toFixed(0)}  ·  Zoom ${(v.k * 100).toFixed(0)} %  ·  Raster ${st.plan.settings.grid}${st.plan.settings.snap ? ' (Fang an)' : ' (Fang aus)'}  ·  ${Object.keys(st.plan.nodes).length} Knoten, ${Object.keys(st.plan.edges).length} Gleisabschnitte`;
  $('#hint').textContent = hintText();
  svg.className.baseVal = st.drag?.pan ? 'pan' : st.tool === 'select' ? '' : 'cross';
  placeQuick();
}
function hintText() {
  if (st.tool === 'track') return st.pending ? '② Endpunkt anklicken – das Gleis läuft weiter, bis du Esc/Rechtsklick drückst (oder ✕ tippst)' : '① Startpunkt anklicken – grün = an ein vorhandenes Gleisende anschließen';
  if (st.tool === 'line') return st.pending?.line ? '② Linienende anklicken · Esc bricht ab' : '① Linienanfang anklicken';
  if (st.tool === 'dep') return st.pending?.dep ? '② Zweites Element anklicken · Esc bricht ab' : '① Erstes Element anklicken';
  if (st.tool === 'select' && st.sel.size === 1) return 'Schnellaktionen über dem Element · Eigenschaften rechts · Entf = Löschen';
  return HINTS[st.tool];
}
const HINTS = {
  select: 'Auswählen/Verschieben · Leerraum ziehen = Schwenken · Entf = Löschen · Shift = Mehrfachauswahl',
  track: 'Klick = Start, Klick = Gleis; an freien Schenkeln wird eingerastet · Rechtsklick/Esc = Beenden',
  switch: 'Klick auf Gleis = Weiche einfügen, sonst frei setzen · R = drehen · F = spiegeln',
  crossing: 'Klick = einfache Kreuzungsweiche (EKW) setzen · R = drehen · F = spiegeln',
  dkw: 'Klick = doppelte Kreuzungsweiche (DKW) setzen · R = drehen · F = spiegeln',
  buffer: 'Klick auf offenes Gleisende = Prellbock, sonst frei setzen',
  signal: 'Klick auf Gleis (Seite = Mausseite) · Alt = Gegenrichtung · Art links wählbar',
  platform: 'Klick auf Gleis = Bahnsteig auf der Mausseite',
  text: 'Klick = Textelement (z. B. Betriebsstelle mit Kennzahl)',
  building: 'Klick = Gebäude/Stellwerk setzen (Art links wählbar)',
  key: 'Klick = Schlüsselsperre/Schloss setzen (Art und Zustand im Inspector)',
  sym: 'Klick = Symbol setzen (Kabel, Bedienung, Bahnübergang, Ortung, LZB, Technik) · R = drehen',
  line: 'Zwei Klicks = Linie (Stellbereichsgrenze, Kabeltrasse …; Art links)',
  dep: 'Folgeabhängigkeit: erst Element A, dann Element B anklicken (Schlosssymbole, Weichen, Gleissperren)',
};
function fitView(box) {
  const b = box && box.x1 ? box : planBounds(st.plan), r = svg.getBoundingClientRect();
  if (r.width < 50 || r.height < 60) { st.needFit = true; return; }   // Zeichenbereich verborgen (Fahrplan-Ansicht): später einpassen
  const k = Math.min(r.width / (b.x1 - b.x0), (r.height - 30) / (b.y1 - b.y0), 4);
  st.view = { k, x: (r.width - (b.x1 - b.x0) * k) / 2 - b.x0 * k, y: (r.height - (b.y1 - b.y0) * k) / 2 - b.y0 * k };
  render();
}

// ---------- Werkzeuge / Palette ----------
const byTool = {};   // zuletzt gewählte Variante je Werkzeug
const thumbs = {};
const thumbOf = (i) => (thumbs[i.id] ||= thumb(i));
function buildPalette(q = '') {
  const qq = q.trim().toLowerCase();
  let html = '';
  for (const g of PALETTE) {
    const items = g.items.filter((i) => !qq || (i.label + ' ' + g.group).toLowerCase().includes(qq));
    if (!items.length) continue;
    html += `<details ${qq || g.group !== 'Tafeln & Zeichen' ? 'open' : ''}><summary>${g.group}</summary><div class="grid">` + items.map((i) =>
      `<button class="pi ${st.active === i.id ? 'on' : ''}" data-id="${i.id}" title="${esc(i.label)}${i.key ? ' [' + i.key + ']' : ''}${i.tip ? ' – ' + esc(i.tip) : ''}">${thumbOf(i)}<span>${esc(i.label)}${i.key ? `<kbd>${i.key}</kbd>` : ''}</span></button>`).join('') + '</div></details>';
  }
  $('#pal').innerHTML = html || '<p class="note">Nichts gefunden.</p>';
}
function highlightPalette() { document.querySelectorAll('#pal .pi').forEach((b) => b.classList.toggle('on', b.dataset.id === st.active)); }
function pickItem(item) {
  const v = item.v || {};
  if (v.trackClass) st.trackClass = v.trackClass;
  if (v.signalKind) st.signalKind = v.signalKind;
  if (v.lineStyle) st.lineStyle = v.lineStyle;
  if (v.bArt) st.bArt = v.bArt;
  if (v.bufferArt) st.bufferArt = v.bufferArt;
  if (v.symArt) st.symArt = v.symArt;
  if (v.keyArt) st.keyArt = v.keyArt;
  st.nodeProps = v.nodeProps || {};
  byTool[item.tool] = item; setTool(item.tool);
}
function setTool(t) {
  st.tool = t; st.pending = null; svg.focus();
  st.active = t === 'select' ? 'select' : (byTool[t] || ITEMS.find((i) => i.tool === t))?.id;
  highlightPalette(); buildQuick(); render();
}
function rotateSel(d = 90) { const n = [...st.sel].map((i) => st.plan.nodes[i]).filter((x) => x && isTurnout(x)); n.forEach((x) => (x.rot = ((x.rot || 0) + d + 360) % 360)); return n.length; }
function mirrorSel() { const n = [...st.sel].map((i) => st.plan.nodes[i]).filter((x) => x && isTurnout(x)); n.forEach((x) => (x.mirror = !x.mirror)); return n.length; }
// ---------- Hover-Tooltip ----------
const NODE_NAMES = { switch: 'Weiche', crossing: 'Einfache Kreuzungsweiche', dkw: 'Doppelte Kreuzungsweiche', point: 'Gleispunkt', buffer: 'Gleisabschluss', label: 'Text', building: 'Gebäude', schluessel: 'Schlüsselsperre' };
function describe(id) {
  const pl = st.plan, e = pl.edges[id], n = pl.nodes[id], o = pl.objects[id], kmS = (v) => (v == null ? '' : ' · km ' + fmtKm(v));
  if (e) return `Gleis ${e.props.name || '–'} · ${e.props.trackClass === 'haupt' ? 'Hauptgleis' : 'Nebengleis'} · ${edgeGeom(pl, e).lenM.toFixed(0)} m`;
  if (n) return `${NODE_NAMES[n.kind]}${n.props.name ? ' ' + n.props.name : ''}${n.props.type ? ' · ' + n.props.type : ''}${kmS(nodeKm(st.km, n))}`;
  if (o?.type === 'signal') { const ed = pl.edges[o.edge], a = st.km.get(key(ed.a)), b = st.km.get(key(ed.b)); return `${SIGNAL_KINDS[o.kind]?.label || o.kind}${o.props.name ? ' ' + o.props.name : ''} · ${o.dir > 0 ? 'a→b' : 'b→a'}${a != null && b != null ? ' · km ' + fmtKm(a + (b - a) * o.t) : ''}`; }
  if (o?.type === 'platform') return `Bahnsteig ${o.props.name || ''} · Nutzlänge ${Math.round(Math.abs(o.t1 - o.t0) * edgeGeom(pl, pl.edges[o.edge]).lenM)} m`;
  if (o?.type === 'line') return LINIEN[o.style] || 'Linie';
  if (o?.type === 'dep') return 'Folgeabhängigkeit';
  return '';
}
function hoverUpdate(ev) {
  const tip = $('#tip');
  if (st.drag || ev.pointerType === 'touch') { tip.hidden = true; return; }
  const mk = ev.target.closest?.('.mk'), h = ev.target.closest?.('[data-id]');
  const text = mk && st.tool === 'select' ? st.issues[+mk.dataset.issue]?.msg : h && st.tool === 'select' ? describe(h.dataset.id) : '';
  const id = h && !mk ? h.dataset.id : null;
  if (id !== st.hover) st.hover = id;
  if (!text) { tip.hidden = true; return; }
  const r = $('#stage').getBoundingClientRect();
  tip.textContent = text; tip.hidden = false; tip.style.left = Math.min(ev.clientX - r.left + 14, r.width - 330) + 'px'; tip.style.top = ev.clientY - r.top + 16 + 'px';
}

// ---------- Schnellaktionen am ausgewählten Element ----------
function buildQuick() {
  const q = $('#qa'), ids = [...st.sel];
  if (ids.length !== 1 || st.tool !== 'select') { q.hidden = true; return; }
  const t = typeOf(ids[0]), b = (k, l, tt) => `<button data-qa="${k}" title="${tt}">${l}</button>`, btn = [];
  if (['switch', 'crossing', 'dkw'].includes(t)) btn.push(b('rot', '↻', 'Drehen (R)'), b('mir', '⇋', 'Spiegeln (F)'));
  if (t === 'signal') btn.push(b('dir', '⇄', 'Fahrtrichtung umkehren'), b('side', '↕', 'Seite wechseln'));
  if (t === 'platform') btn.push(b('side', '↕', 'Seite wechseln'));
  if (['switch', 'crossing', 'dkw', 'label', 'building', 'schluessel', 'signal'].includes(t)) btn.push(b('dup', '⧉', 'Duplizieren'));
  if (!['dep'].includes(t)) btn.push(b('name', '✎', 'Name/Eigenschaften bearbeiten'));
  btn.push(b('del', '🗑', 'Löschen (Entf)'));
  q.innerHTML = btn.join(''); q.hidden = false; placeQuick();
}
function placeQuick() {
  const q = $('#qa'); if (!q || q.hidden || st.sel.size !== 1) return;
  const p = elementPos(st.plan, [...st.sel][0]); if (!p) { q.hidden = true; return; }
  const sx = p[0] * st.view.k + st.view.x, sy = p[1] * st.view.k + st.view.y, r = svg.getBoundingClientRect();
  q.style.left = Math.max(60, Math.min(r.width - 60, sx)) + 'px'; q.style.top = Math.max(6, sy - 56) + 'px';
}
$('#qa').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#qa').addEventListener('click', (e) => {
  const a = e.target.closest('[data-qa]')?.dataset.qa; if (!a) return;
  const id = [...st.sel][0], n = st.plan.nodes[id], o = st.plan.objects[id];
  let done = true;
  if (a === 'rot') done = rotateSel(90) > 0;
  else if (a === 'mir') done = mirrorSel() > 0;
  else if (a === 'dir' && o) o.dir = -o.dir;
  else if (a === 'side' && o) o.side = -o.side;
  else if (a === 'dup') {
    let c = null;
    if (n) c = addNode(st.plan, n.kind, snap(n.x + 40, st.plan.settings.grid), snap(n.y + 40, st.plan.settings.grid), { rot: n.rot, mirror: n.mirror, props: { ...n.props, name: n.kind === 'label' ? n.props.name : '' } });
    else if (o?.type === 'signal') c = placeObject(st.plan, 'signal', o.edge, Math.min(0.97, o.t + 0.07), o.side, { kind: o.kind, dir: o.dir, props: { ...o.props, name: '' } });
    if (c) { autoLabel(st.plan, { only: new Set([c.id]) }); st.sel = new Set([c.id]); }
  } else if (a === 'name') { setTab('props'); const f = $('#tab-props input[type=text]'); f?.focus(); f?.select(); done = false; }
  else if (a === 'del') { deleteSelection(); return; }
  if (done) { commit(); changed(); buildInspector(); }
});

function deleteSelection() {
  if (!st.sel.size) return; deleteIds(st.plan, [...st.sel]); st.sel.clear(); commit(); changed(); buildInspector();
}
function selectOnly(id) { st.sel = new Set(id ? [id] : []); buildInspector(); }

function materialize(a) {
  if (a.x != null) { const n = addNode(st.plan, 'point', a.x, a.y); return { n: n.id, p: 'a' }; }
  if (a.p) return { n: a.n, p: a.p };
  const idx = buildIndex(st.plan), p = freePort(st.plan, idx, a.n); return p ? { n: a.n, p } : null;
}
function trackClick(w) {
  const fp = nearestFreePort(w, 12 * tol());
  const anchor = fp ? { n: fp.n, p: fp.p } : { x: sn(w[0]), y: sn(w[1]) };
  if (!st.pending) { st.pending = { anchor }; render(); return; }
  const a1 = st.pending.anchor;
  const p1 = a1.x != null ? [a1.x, a1.y] : refPos(st.plan, a1.p ? a1 : { n: a1.n, p: freePort(st.plan, st.idx, a1.n) || 'a' });
  const p2 = anchor.x != null ? [anchor.x, anchor.y] : refPos(st.plan, anchor);
  if (dist(p1, p2) < 1) return;
  const snapState = snapshot();
  const r1 = materialize(a1), r2 = r1 && materialize(anchor);
  if (!r1 || !r2 || key(r1) === key(r2)) { st.plan = normalizePlan(JSON.parse(snapState)); st.pending = null; changed(); return; }
  addEdge(st.plan, r1, r2, { trackClass: st.trackClass });
  const n2 = st.plan.nodes[r2.n];
  st.pending = n2.kind === 'point' ? { anchor: { n: r2.n } } : null;
  commit(); changed();
}

svg.addEventListener('contextmenu', (e) => e.preventDefault());
function onDown(ev) {
  try { svg.setPointerCapture(ev.pointerId); } catch {}
  svg.focus();
  const w = toWorld(ev), p = tol();
  if (ev.button === 2) { if (st.pending) { st.pending = null; render(); } else st.drag = { pan: true, sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y }; return; }
  if (ev.button === 1 || st.space) { st.drag = { pan: true, sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y }; return; }
  if (ev.button !== 0) return;
  switch (st.tool) {
    case 'select': {
      const mk = ev.target.closest?.('.mk');
      if (mk) { const is = st.issues[+mk.dataset.issue]; if (is) { st.sel = new Set([is.targets[0]]); setTab('props'); buildInspector(); render(); } break; }
      const h = ev.target.closest?.('[data-id]');
      if (h) {
        const id = h.dataset.id;
        if (ev.shiftKey) st.sel.has(id) ? st.sel.delete(id) : st.sel.add(id); else if (!st.sel.has(id)) st.sel = new Set([id]);
        const nodes = [...st.sel].filter((i) => st.plan.nodes[i]);
        if (st.plan.objects[id]?.type === 'signal') st.drag = { obj: id, moved: false };
        else if (nodes.length) st.drag = { nodes: new Map(nodes.map((i) => [i, [st.plan.nodes[i].x, st.plan.nodes[i].y]])), start: w, moved: false };
      } else { if (!ev.shiftKey) st.sel.clear(); st.drag = { pan: true, sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y, click: true }; }
      buildInspector(); render(); break;
    }
    case 'track': trackClick(w); break;
    case 'switch': case 'crossing': case 'dkw': {
      let n = null;
      if (st.tool === 'switch') { const h = nearestEdge(w, 12 * p); if (h) n = placeSwitchOnEdge(st.plan, h.e.id, w, { mirror: st.ghostMirror }); }
      if (!n) n = addNode(st.plan, st.tool, sn(w[0]), sn(w[1]), { rot: st.ghostRot, mirror: st.ghostMirror });
      if (n.kind === 'switch') n.props.type = 'EW 1:9-190';
      Object.assign(n.props, st.nodeProps);
      autoLabel(st.plan, { only: new Set([n.id]) });
      st.sel = new Set([n.id]); commit(); changed(); buildInspector(); break;
    }
    case 'text': case 'building': case 'key': case 'sym': {
      const kind = { text: 'label', building: 'building', key: 'schluessel', sym: 'sym' }[st.tool];
      const n = addNode(st.plan, kind, sn(w[0]), sn(w[1]), { props: kind === 'label' ? { text: 'Betriebsstelle', size: 10 } : kind === 'building' ? { art: st.bArt } : kind === 'sym' ? { art: st.symArt || 'kabelschrank' } : { art: st.keyArt || 'ssp_aussen' } });
      st.sel = new Set([n.id]); commit(); changed(); buildInspector(); break;
    }
    case 'line': {
      if (!st.pending?.line) { st.pending = { line: [sn(w[0]), sn(w[1])] }; render(); break; }
      const [x1, y1] = st.pending.line, x2 = sn(w[0]), y2 = sn(w[1]); st.pending = null;
      if (Math.hypot(x2 - x1, y2 - y1) < 1) break;
      const o = addLine(st.plan, x1, y1, x2, y2, st.lineStyle); st.sel = new Set([o.id]); commit(); changed(); buildInspector(); break;
    }
    case 'dep': {
      const h = ev.target.closest?.('[data-id]'); if (!h) break;
      if (!st.pending?.dep) { st.pending = { dep: h.dataset.id }; st.sel = new Set([h.dataset.id]); buildInspector(); render(); break; }
      const o = addDep(st.plan, st.pending.dep, h.dataset.id); st.pending = null;
      if (o) { st.sel = new Set([o.id]); commit(); changed(); buildInspector(); } else render();
      break;
    }
    case 'buffer': {
      const fp = nearestFreePort(w, 12 * p);
      if (fp && st.plan.nodes[fp.n].kind === 'point' && convertToBuffer(st.plan, fp.n)) { st.plan.nodes[fp.n].props.art = st.bufferArt; st.sel = new Set([fp.n]); }
      else { const n = addNode(st.plan, 'buffer', sn(w[0]), sn(w[1]), { props: { art: st.bufferArt } }); st.sel = new Set([n.id]); }
      commit(); changed(); buildInspector(); break;
    }
    case 'signal': case 'platform': {
      const h = nearestEdge(w, 14 * p); if (!h) break;
      const cross = (h.g.b[0] - h.g.a[0]) * (w[1] - h.q[1]) - (h.g.b[1] - h.g.a[1]) * (w[0] - h.q[0]);
      const side = cross >= 0 ? 1 : -1;
      let o;
      if (st.tool === 'signal') {
        const dirDefault = h.g.b[0] >= h.g.a[0] ? 1 : -1;       // Standard: nach rechts gerichtet
        o = placeObject(st.plan, 'signal', h.e.id, Math.max(0.03, Math.min(0.97, h.t)), side, { kind: st.signalKind, dir: ev.altKey ? -dirDefault : dirDefault, props: {} });
        autoLabel(st.plan, { only: new Set([o.id]) });
      } else o = placeObject(st.plan, 'platform', h.e.id, null, side, { t0: Math.max(0, h.t - 0.2), t1: Math.min(1, h.t + 0.2), props: { name: nextName(st.plan, 'Bstg ', (x) => x.type === 'platform') } });
      st.sel = new Set([o.id]); commit(); changed(); buildInspector(); break;
    }
  }
}
function onMove(ev) {
  const w = toWorld(ev); st.mouse = w; const d = st.drag;
  hoverUpdate(ev);
  if (d?.pan) { st.view.x = d.vx + ev.clientX - d.sx; st.view.y = d.vy + ev.clientY - d.sy; if (Math.abs(ev.clientX - d.sx) > 3) d.click = false; render(); return; }
  if (d?.nodes) {
    const dx = w[0] - d.start[0], dy = w[1] - d.start[1];
    for (const [id, [x, y]] of d.nodes) { st.plan.nodes[id].x = sn(x + dx); st.plan.nodes[id].y = sn(y + dy); }
    d.moved = true; changed(); return;
  }
  if (d?.obj) {
    const o = st.plan.objects[d.obj], g = edgeGeom(st.plan, st.plan.edges[o.edge]);
    o.t = Math.max(0.02, Math.min(0.98, projectOnSegment(w, g.a, g.b).t)); d.moved = true; changed(); return;
  }
  render();
}
svg.addEventListener('pointerleave', () => { st.hover = null; $('#tip').hidden = true; render(); });
function onUp() { const d = st.drag; st.drag = null; if (d?.moved) commit(); render(); }

// ---------- Touch: Antippen, Ein-Finger-Schwenken, Zwei-Finger-Zoom ----------
// Maus/Stift laufen unverändert. Mit dem Finger wird ein Werkzeug erst beim Loslassen ausgelöst
// (so kann man den Plan mit dem Finger verschieben, ohne versehentlich zu platzieren).
const touches = new Map(); let pinch = null, tap = null;
const setTouchMode = (v) => { st.coarse = v; document.body.classList.toggle('touch', v); };
if (matchMedia('(pointer:coarse)').matches) setTouchMode(true);
const centerOf = () => { const t = [...touches.values()]; return { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2, d: Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y) || 1 }; };
function pinchMove() {
  const r = svg.getBoundingClientRect(), c = centerOf(), v = st.view, p0 = pinch;
  const k = Math.max(0.05, Math.min(20, p0.k * c.d / p0.d));
  const mx0 = p0.cx - r.left, my0 = p0.cy - r.top, mx = c.x - r.left, my = c.y - r.top;
  v.x = mx - ((mx0 - p0.vx) / p0.k) * k; v.y = my - ((my0 - p0.vy) / p0.k) * k; v.k = k; render();
}
svg.addEventListener('pointerdown', (ev) => {
  document.body.classList.remove('dr-pal', 'dr-side');
  if (ev.pointerType !== 'touch') { if (ev.pointerType === 'mouse') setTouchMode(false); return onDown(ev); }
  setTouchMode(true);
  touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  try { svg.setPointerCapture(ev.pointerId); } catch {}
  if (touches.size === 2) {
    tap = null; if (st.drag?.moved) commit(); st.drag = null;
    const c = centerOf(); pinch = { cx: c.x, cy: c.y, d: c.d, k: st.view.k, vx: st.view.x, vy: st.view.y }; return;
  }
  if (touches.size > 2 || pinch) return;
  if (st.tool === 'select') return onDown(ev);
  tap = { ev, x: ev.clientX, y: ev.clientY, id: ev.pointerId };
});
svg.addEventListener('pointermove', (ev) => {
  if (ev.pointerType === 'touch') {
    if (!touches.has(ev.pointerId)) return;
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch) { if (touches.size >= 2) pinchMove(); return; }
    if (tap) {
      if (Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) < 10) return;
      st.drag = { pan: true, sx: tap.x, sy: tap.y, vx: st.view.x, vy: st.view.y }; tap = null;
    }
  }
  onMove(ev);
});
const touchEnd = (ev) => {
  if (ev.pointerType !== 'touch') return onUp();
  touches.delete(ev.pointerId);
  if (pinch) { if (!touches.size) pinch = null; return; }
  if (tap && tap.id === ev.pointerId) { const t = tap; tap = null; if (ev.type === 'pointerup') onDown(t.ev); st.drag = null; render(); return; }
  onUp();
};
svg.addEventListener('pointerup', touchEnd); svg.addEventListener('pointercancel', touchEnd);

// ---------- Schubladen (schmale Fenster / Tablet) und Touch-Leiste ----------
const drawer = (cls) => { const on = !document.body.classList.contains(cls); document.body.classList.remove('dr-pal', 'dr-side', 'dr-fpl', 'dr-fpr'); if (on) document.body.classList.add(cls); };
$('#t-pal').onclick = () => drawer('dr-pal'); $('#t-side').onclick = () => drawer('dr-side');
$('#t-fpl').onclick = () => drawer('dr-fpl'); $('#t-fpr').onclick = () => drawer('dr-fpr');
$('#pal').addEventListener('click', (e) => { if (e.target.closest('.pi')) document.body.classList.remove('dr-pal'); });
$('#tb').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#tb').addEventListener('click', (e) => {
  const a = e.target.closest('[data-tb]')?.dataset.tb; if (!a) return;
  if (a === 'esc') { st.pending = null; st.sel.clear(); setTool('select'); buildInspector(); }
  else if (a === 'undo') undo(); else if (a === 'redo') redo(); else if (a === 'fit') fitView();
  else { const r = svg.getBoundingClientRect(), v = st.view, k = Math.max(0.05, Math.min(20, v.k * (a === 'in' ? 1.4 : 1 / 1.4))), sx = r.width / 2, sy = r.height / 2; v.x = sx - ((sx - v.x) / v.k) * k; v.y = sy - ((sy - v.y) / v.k) * k; v.k = k; render(); }
});
svg.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const r = svg.getBoundingClientRect(), sx = ev.clientX - r.left, sy = ev.clientY - r.top, v = st.view;
  const k = Math.max(0.05, Math.min(20, v.k * Math.exp(-ev.deltaY * 0.0015)));
  v.x = sx - ((sx - v.x) / v.k) * k; v.y = sy - ((sy - v.y) / v.k) * k; v.k = k; render();
}, { passive: false });

window.addEventListener('keydown', (ev) => {
  if (document.body.classList.contains('fp')) return;   // Fahrplan-Ansicht hat eigene Eingaben
  if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) { if (ev.key === 'Escape') ev.target.blur(); return; }
  const k = ev.key.toLowerCase();
  if (ev.ctrlKey || ev.metaKey) {
    if (k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); } else if (k === 'y') { ev.preventDefault(); redo(); } else if (k === 's') { ev.preventDefault(); saveJson(); }
    return;
  }
  if (k === ' ') { st.space = true; ev.preventDefault(); return; }
  if (k === 'escape' && !$('#welcome').hidden) { $('#w-close').click(); return; }
  if (k === 'escape') { st.pending = null; st.sel.clear(); setTool('select'); buildInspector(); return; }
  if (k === 'delete' || k === 'backspace') { deleteSelection(); return; }
  const hot = ITEMS.find((i) => i.key && i.key.toLowerCase() === k); if (hot) return pickItem(byTool[hot.tool] || hot);
  if (k === 'h') return fitView();
  if (k === 'r' || k === 'f') {
    const done = k === 'r' ? rotateSel(ev.shiftKey ? -90 : 90) : mirrorSel();
    if (done) { commit(); changed(); buildInspector(); }
    else k === 'r' ? (st.ghostRot = (st.ghostRot + 90) % 360) : (st.ghostMirror = !st.ghostMirror);
    render();
  }
});
window.addEventListener('keyup', (ev) => { if (ev.key === ' ') st.space = false; });

// ---------- Inspector ----------
const P = (k) => ({ get: (o) => o.props[k], set: (o, v) => { v === '' || v == null ? delete o.props[k] : (o.props[k] = v); } });
const T = (k) => ({ get: (o) => o[k], set: (o, v) => { o[k] = v; } });
const NUM = (acc) => ({ ...acc, type: 'number', set: (o, v) => acc.set(o, v === '' ? '' : Number(v)) });
const RO = (label, get) => ({ label, type: 'ro', get });
const SIDE = [[1, 'rechts von a→b'], [-1, 'links von a→b']];
const kmFmt = (k) => (k == null ? '–' : fmtKm(k));
const SCHIRM = ['Hp', 'Vr', 'Ms', 'Ls', 'Sh2', 'Zds', 'Ne5'];   // Signale mit Schirm (nehmen Zusatzanzeiger auf)
const ANTRIEB = [['fern', 'ferngestellt (schwarz)'], ['mech', 'mechanisch ortsgestellt (schraffiert)'], ['eow', 'elektrisch ortsgestellt (EOW, Kreuzschraffur)'], ['rf', 'Rückfallweiche (schraffiert + Pfeil)'], ['still', 'stillgelegt'], ['sonst', 'sonstige (nicht stellbar, unbestimmt)']];
const FIELDS = {
  edge: [
    { label: 'Gleisname', type: 'text', ...P('name') },
    { label: 'Gleisklasse', type: 'select', options: [['haupt', 'Hauptgleis'], ['neben', 'Nebengleis']], ...P('trackClass') },
    { label: 'v_max [km/h]', ...NUM(P('vmax')) }, { label: 'Radius [m]', ...NUM(P('radius')) },
    { label: 'Bauwerk', type: 'select', options: [['none', '–'], ['bruecke', 'Brücke'], ['tunnel', 'Tunnel']], ...P('structure') },
    { label: 'Gleisbaubereich (Text)', type: 'text', ...P('bau') }, { label: 'Streckengleis', type: 'check', ...P('strecke') }, { label: 'überdeckt', type: 'check', ...P('ueberdeckt') }, { label: 'nicht elektrifiziert', type: 'check', ...P('nichtElektr') },
    RO('Länge [m]', (o) => edgeGeom(st.plan, o).lenM.toFixed(1)),
    RO('km a → b', (o) => `${kmFmt(st.km.get(key(o.a)))} → ${kmFmt(st.km.get(key(o.b)))}`),
  ],
  switch: [
    { label: 'Weichennummer', type: 'text', ...P('name') },
    { label: 'Weichenart', type: 'select', options: [['gerade', 'gerade Weiche (WA = Strich)'], ['bogen', 'Bogenweiche (WA = Kreis)']], ...P('form') },
    { label: 'Bauform', type: 'select', options: Object.keys(SWITCH_TYPES).map((k) => [k, k]), ...P('type') },
    { label: 'Zweig-Richtung', type: 'select', options: [[false, 'links'], [true, 'rechts']], ...T('mirror'), bool: true },
    { label: 'v_Zweig [km/h]', ...NUM(P('vBranch')) },
    { label: 'Stellart', type: 'select', options: ANTRIEB, ...P('antrieb') },
    { label: 'Weichenlage festgelegt', type: 'select', options: [['', 'nicht festgelegt'], ['R', 'rechts (R)'], ['L', 'links (L)']], ...P('lage') },
    { label: 'Nummer in Klammern', type: 'check', ...P('klammer') },
    { label: 'Zungenprüfkontakt (Zprk)', type: 'check', ...P('zprk') },
    { label: 'Zusatz am WA', type: 'select', options: [['', '–'], ['Pr', 'Pr (Zungenprüfer)'], ['RH', 'RH'], ['RHH', 'RHH'], ['RHg', 'RHg'], ['H', 'H'], ['HH', 'HH']], ...P('zusatz') },
    { label: 'Drehung [°]', ...NUM(T('rot')) },
    { label: 'km (Anker)', ...NUM(P('km')), step: 0.001 },
    RO('km (berechnet)', (o) => kmFmt(st.km.get(o.id + ':stem'))),
  ],
  crossing: [{ label: 'Nummer', type: 'text', ...P('name') }, { label: 'Stellart', type: 'select', options: ANTRIEB, ...P('antrieb') }, { label: 'Flachkreuzung', type: 'check', when: (o) => o.kind === 'crossing', ...P('flach') }, { label: 'Drehung [°]', ...NUM(T('rot')) }, { label: 'gespiegelt', type: 'check', ...T('mirror') }],
  point: [
    { label: 'Name', type: 'text', ...P('name') }, { label: 'km (Anker)', ...NUM(P('km')), step: 0.001 },
    { label: 'Streckenanschluss', type: 'check', ...P('anschluss') }, RO('km (berechnet)', (o) => kmFmt(st.km.get(o.id + ':a'))),
  ],
  buffer: [{ label: 'Name', type: 'text', ...P('name') }, { label: 'Gleisabschluss', type: 'select', options: Object.entries(BUFFER_ARTEN), ...P('art') }, { label: 'Art (Text)', type: 'text', when: (o) => o.props.art === 'sonst', ...P('text') }],
  label: [{ label: 'Text', type: 'text', ...P('text') }, { label: '2. Zeile (Kennzahl)', type: 'text', ...P('zeile2') }, { label: 'km (Betriebsstelle)', ...NUM(P('km')), step: 0.001 }, { label: 'Schriftgröße', ...NUM(P('size')) }, { label: 'fett', type: 'check', ...P('fett') }],
  building: [{ label: 'Bezeichnung', type: 'text', ...P('name') }, { label: 'Art', type: 'select', options: Object.entries(BUILDINGS).map(([k, v]) => [k, v.label]), ...P('art') }, { label: 'Breite', ...NUM(P('w')) }, { label: 'Höhe', ...NUM(P('h')) }],
  schluessel: [{ label: 'Bezeichnung', type: 'text', ...P('name') }, { label: 'Art', type: 'select', options: Object.entries(SCHLUESSEL_ARTEN), get: (o) => o.props.art || (o.props.lage === 'innen' ? 'ssp_innen' : 'ssp_aussen'), set: (o, v) => { o.props.art = v; } }, { label: 'Zustand', type: 'select', options: [['verschlossen', 'Grundstellung (verschlossen, schwarz)'], ['aufgeschlossen', 'aufgeschlossen (Umriss)']], ...P('zustand') }],
  sym: [{ label: 'Symbol', type: 'select', options: Object.entries(SYMS).map(([k, v]) => [k, v.label]), ...P('art') }, { label: 'Text / Nummer', type: 'text', ...P('text') }, { label: 'Drehung [°]', ...NUM(T('rot')) }, { label: 'gespiegelt', type: 'check', ...T('mirror') }],
  line: [{ label: 'Art', type: 'select', options: Object.entries(LINIEN), ...T('style') }, { label: 'Beschriftung', type: 'text', ...P('text') }, { label: 'x1', ...NUM(T('x1')), num: true }, { label: 'y1', ...NUM(T('y1')), num: true }, { label: 'x2', ...NUM(T('x2')), num: true }, { label: 'y2', ...NUM(T('y2')), num: true }],
  dep: [{ label: 'Beschriftung (Schlüssel)', type: 'text', ...P('text') }, { label: 'Dicke Linie (Schlosskombination)', type: 'check', ...P('dick') }, RO('Von', (o) => (st.plan.nodes[o.from]?.props.name || o.from)), RO('Nach', (o) => (st.plan.nodes[o.to]?.props.name || o.to))],
  signal: [
    { label: 'Bezeichnung', type: 'text', ...P('name') },
    { label: 'Art', type: 'select', options: Object.entries(SIGNAL_KINDS).map(([k, v]) => [k, v.label]), ...T('kind') },
    { label: 'Richtung', type: 'select', options: [[1, 'a → b'], [-1, 'b → a']], ...T('dir'), num: true },
    { label: 'Seite', type: 'select', options: SIDE, ...T('side'), num: true },
    { label: 'Position t (0–1)', type: 'number', ...T('t'), step: 0.01, min: 0, max: 1, num: true },
    { label: 'Bedienung', type: 'select', when: (o) => SIGNAL_KINDS[o.kind]?.bedienung, options: [['zug', 'zugbedient (weiß)'], ['waerter', 'wärterbedient (schwarz)'], ['beide', 'zug- oder wärterbedient (halb)']], ...P('bedienung') },
    { label: 'Zusatzanzeiger', type: 'select', when: (o) => SCHIRM.includes(o.kind), options: Object.entries(ZUSATZ), ...P('zs') },
    { label: 'Lichtsignal (gefüllt)', type: 'check', when: (o) => ['geschw', 'geschwvor', 'gegengleis'].includes(o.props.zs) || ['Zs3', 'Zs3v', 'Zs6'].includes(o.kind), ...P('zslicht') },
    { label: 'Kennbuchstaben', type: 'text', when: (o) => ['richtung', 'richtungvor'].includes(o.props.zs), ...P('zszeichen') },
    { label: 'Kennzahl', type: 'text', when: (o) => ['geschw', 'geschwvor'].includes(o.props.zs) || ['Zs3', 'Zs3v'].includes(o.kind), ...P('zszahl') },
    { label: '2. Zusatzanzeiger', type: 'select', when: (o) => SCHIRM.includes(o.kind) && o.props.zs, options: Object.entries(ZUSATZ), ...P('zs2') },
    { label: '2.: Lichtsignal (gefüllt)', type: 'check', when: (o) => ['geschw', 'geschwvor', 'gegengleis'].includes(o.props.zs2), ...P('zs2licht') },
    { label: '2.: Kennbuchstaben', type: 'text', when: (o) => ['richtung', 'richtungvor'].includes(o.props.zs2), ...P('zs2zeichen') },
    { label: '2.: Kennzahl', type: 'text', when: (o) => ['geschw', 'geschwvor'].includes(o.props.zs2), ...P('zs2zahl') },
    { label: 'Kennlicht / Zusatzlicht', type: 'check', when: (o) => SCHIRM.includes(o.kind) || o.kind === 'Sh1licht', ...P('kennlicht') },
    { label: 'Vorsignalwiederholer', type: 'check', when: (o) => o.kind === 'Vr', ...P('wiederholer') },
    { label: 'Zahl', type: 'text', when: (o) => ['LfB', 'Lfs', 'GAnk', 'GTafel'].includes(o.kind), ...P('zahl') },
    { label: 'Pfeil', type: 'select', when: (o) => ['Ne14', 'Bkz'].includes(o.kind), options: [['', 'Standard (Ne 14: nach unten · Blockkennzeichen: ohne Pfeil)'], ['unten', 'nach unten'], ['oben', 'nach oben'], ['links', 'nach links'], ['rechts', 'nach rechts']], ...P('pfeil') },
    { label: 'Anzahl Baken', when: (o) => ['Ne3', 'So19'].includes(o.kind), ...NUM(P('baken')), min: 1, max: 5 },
    { label: 'Anzahl Tafeln', when: (o) => o.kind === 'Raute', ...NUM(P('anzahl')), min: 1, max: 4 },
    { label: 'Ausführung', type: 'select', when: (o) => o.kind === 'BueUeb', options: [['', 'Standard'], ['so16', 'So 16'], ['kurz', 'verkürzter Regelabstand'], ['wh', 'Wiederholer']], ...P('variante') },
    { label: 'km des Bü', type: 'text', when: (o) => o.kind === 'BueA', ...P('km') },
    { label: 'Verkürzter Regelabstand', type: 'check', when: (o) => o.kind === 'Vtafel', ...P('verkuerzt') },
    { label: 'Zuordnungstafel', type: 'select', when: (o) => SIGNAL_KINDS[o.kind]?.mast && !SCHIRM.includes(o.kind), options: [['', 'ohne'], ['links', 'Pfeil links'], ['rechts', 'Pfeil rechts'], ['beide', 'beide Richtungen']], ...P('zuordnung') },
    { label: 'Befestigung', type: 'select', when: (o) => SIGNAL_KINDS[o.kind]?.mast, options: Object.entries(BEFESTIGUNG), ...P('befestigung') },
    { label: 'Kontaktart', type: 'select', when: (o) => o.kind === 'AZ', options: [['az', 'Achszählkontakt (2 Punkte)'], ['schalt', 'Schaltkontakt (1 Punkt)'], ['bue', 'BÜ-Schaltkontakt (Ring)'], ['bue2', 'zwei BÜ-Schaltkontakte']], ...P('art') },
    { label: 'Stellart', type: 'select', when: (o) => o.kind === 'Gs', options: [['fern', 'ferngestellt (schwarz)'], ['mech', 'ortsgestellt (schraffiert)']], ...P('antrieb') },
    { label: 'Grundstellung', type: 'select', when: (o) => o.kind === 'Gs', options: [['auf', 'aufliegend'], ['ab', 'abliegend']], ...P('grund') },
    { label: 'Mit Gleissperrensignal', type: 'check', when: (o) => o.kind === 'Gs', ...P('gssig') },
    { label: 'Festgelegt („fest“)', type: 'check', when: (o) => o.kind === 'Gs', ...P('fest') },
    { label: 'Bauart', type: 'select', when: (o) => o.kind === 'PZB', options: [['magnet', 'Gleismagnet'], ['gse', 'GÜ-Einschaltmagnet (GSE)'], ['gsa', 'GÜ-Ausschaltmagnet (GSA)']], ...P('art') },
    { label: 'Frequenz [kHz]', type: 'select', when: (o) => o.kind === 'PZB', options: [['0,5', '0,5'], ['1', '1'], ['2', '2'], ['1/2', '1/2 (Doppelmagnet)']], ...P('freq') },
    { label: 'Wirksamkeit', type: 'select', when: (o) => o.kind === 'PZB', options: [['schaltbar', 'schaltbar (weiß)'], ['staendig', 'ständig wirksam (schwarz)']], ...P('wirksam') },
    { label: 'Fahrstraßenabhängig (F)', type: 'check', when: (o) => o.kind === 'PZB', ...P('fahrstrasse') },
    { label: 'gesteuert', type: 'check', when: (o) => o.kind === 'Balise', ...P('gesteuert') },
    { label: 'Anzahl Balisen', when: (o) => o.kind === 'Balise', ...NUM(P('balisen')) },
    { label: 'GNT-Fahrtrichtung', type: 'select', when: (o) => o.kind === 'Balise', options: [['', 'keine Angabe'], ['links', 'nach links'], ['rechts', 'nach rechts'], ['beide', 'beide Richtungen']], ...P('gnt') },
    { label: 'ETCS Class B (Übergang)', type: 'check', when: (o) => o.kind === 'Balise', ...P('classb') },
    { label: 'Gleisstromkreis', type: 'select', when: (o) => o.kind === 'GSK', options: [['nf', 'NF-Gleisstromkreis'], ['tf', 'TF-Gleisstromkreis']], ...P('art') },
    { label: 'Anzahl Schleifen', when: (o) => o.kind === 'Schleife', ...NUM(P('anzahl')), min: 1, max: 3 },
    RO('km', (o) => { const e = st.plan.edges[o.edge], a = st.km.get(key(e.a)), b = st.km.get(key(e.b)); return a != null && b != null ? fmtKm(a + (b - a) * o.t) : '–'; }),
  ],
  platform: [
    { label: 'Name', type: 'text', ...P('name') }, { label: 'Seite', type: 'select', options: SIDE, ...T('side'), num: true },
    { label: 'Zugang', type: 'select', options: [['', 'keiner'], ['haupt', 'Hauptzugang'], ['neben', 'Nebenzugang']], ...P('zugang') }, { label: 'Bahnsteigdach', type: 'check', ...P('dach') },
    { label: 'Beginn t', type: 'number', ...T('t0'), step: 0.01, min: 0, max: 1, num: true }, { label: 'Ende t', type: 'number', ...T('t1'), step: 0.01, min: 0, max: 1, num: true },
    RO('Nutzlänge [m]', (o) => Math.round(Math.abs(o.t1 - o.t0) * edgeGeom(st.plan, st.plan.edges[o.edge]).lenM)),
  ],
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fieldRow(def, obj) {
  const val = def.get(obj), id = 'f' + Math.random().toString(36).slice(2, 7);
  let input;
  if (def.type === 'ro') input = `<span class="ro">${esc(val)}</span>`;
  else if (def.type === 'select') input = `<select id="${id}">${def.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else if (def.type === 'check') input = `<input id="${id}" type="checkbox" ${val ? 'checked' : ''}>`;
  else input = `<input id="${id}" type="${def.type}" value="${esc(val ?? '')}" ${def.step ? `step="${def.step}"` : ''} ${def.min != null ? `min="${def.min}"` : ''} ${def.max != null ? `max="${def.max}"` : ''}>`;
  return { html: `<div class="row"><label for="${id}">${esc(def.label)}</label>${input}</div>`, id, def };
}
function bind(rows, obj) {
  for (const { id, def } of rows) {
    const el = document.getElementById(id); if (!el) continue;
    const read = () => (def.type === 'check' ? el.checked : def.bool ? el.value === 'true' : def.num ? Number(el.value) : el.value);
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
      def.set(obj, def.type === 'check' && !el.checked ? '' : read()); changed();
    });
    el.addEventListener('change', () => { commit(); if (['select', 'check'].includes(def.type) || def.label.startsWith('Dreh')) setTimeout(buildInspector, 0); });
  }
}
const DESC = {
  edge: 'Gleisabschnitt zwischen zwei Anschlüssen. Name = Gleisnummer; Hauptgleis wird dick, Nebengleis dünn gezeichnet.',
  switch: 'Einfache Weiche: WA = Weichenanfang, WM = Weichenmitte. Der Keil liegt im Zweiggleis, die Nummer steht auf der Zweigseite.',
  crossing: 'Einfache Kreuzungsweiche (EKW): flaches X mit Zungen und einer Abzweiglinie; Zungenpaare A/B.',
  dkw: 'Doppelte Kreuzungsweiche (DKW): alle vier Fahrwege befahrbar; Zungenpaare A–D.',
  point: 'Gleispunkt: Anfang, Ende oder Knick eines Gleises. Mit „km (Anker)“ legst du die Kilometrierung fest.',
  buffer: 'Gleisabschluss am Ende eines Gleises. Die Art bestimmt das Symbol.',
  signal: 'Symbol neben dem Gleis, in Fahrtrichtung abgeklappt. Richtung, Seite und Position lassen sich ändern oder per Ziehen verschieben.',
  platform: 'Bahnsteig entlang eines Gleises mit Nutzlänge. Beginn/Ende sind Anteile (0–1) der Gleislänge.',
  label: 'Freier Text, z. B. Betriebsstelle mit Kennzahl in der zweiten Zeile.', building: 'Gebäude oder Stellwerk (ESTW).',
  sym: 'Frei platzierbares Symbol (Kabel, Bedienung, Bahnübergang, Ortung, LZB, Technik) – lässt sich drehen und spiegeln.',
  schluessel: 'Schlüsselsperre; mit dem Werkzeug „Folgeabhängigkeit“ verbindest du sie mit Weichen/Gleissperren.',
  line: 'Linie, z. B. Stellbereichsgrenze oder Kabeltrasse.', dep: 'Folgeabhängigkeit zwischen zwei Elementen.',
};
function buildInspector() {
  buildQuick();
  const box = $('#tab-props'), ids = [...st.sel];
  if (ids.length === 0) {
    const m = st.plan.meta, s = st.plan.settings, r = s.rules;
    const defs = [
      ['Plan', [{ label: 'Bezeichnung', type: 'text', ...{ get: () => m.title, set: (_, v) => (m.title = v) } }, { label: 'Plan-Nr.', type: 'text', get: () => m.planNo, set: (_, v) => (m.planNo = v) },
        { label: 'Bearbeiter', type: 'text', get: () => m.author, set: (_, v) => (m.author = v) }, { label: 'Datum', type: 'text', get: () => m.date, set: (_, v) => (m.date = v) },
        { label: 'Regelwerk', type: 'text', get: () => m.regelwerk, set: (_, v) => (m.regelwerk = v) }]],
      ['Einstellungen', [{ label: 'Rasterweite', type: 'number', get: () => s.grid, set: (_, v) => (s.grid = Math.max(1, +v || 8)) }, { label: 'm pro Einheit', type: 'number', step: 0.1, get: () => s.mPerUnit, set: (_, v) => (s.mPerUnit = +v || 1) },
        { label: 'km steigt', type: 'select', options: [[1, 'nach rechts'], [-1, 'nach links']], num: true, get: () => s.kmUp, set: (_, v) => (s.kmUp = +v) }]],
      ['Prüfschwellen (Platzhalter!)', [['bremsweg', 'Bremsweg [m] (0 = Prüfung R12 aus)'], ['zsRef', 'Zs 3 bei Zweiggeschw. unter [km/h]'], ['dWeg', 'D-Weg min [m]'], ['minGap', 'Gleisabstand min [m]'], ['minZw', 'Zwischengerade min [m]'], ['minRadiusHaupt', 'Radius Hauptgl. [m]'], ['minRadiusNeben', 'Radius Nebengl. [m]']].map(([k, l]) => ({ label: l, type: 'number', get: () => r[k], set: (_, v) => (r[k] = +v) }))],
    ];
    const all = []; let html = '';
    for (const [h, list] of defs) { html += `<h3>${h}</h3>`; for (const d of list) { const row = fieldRow(d, {}); all.push(row); html += row.html; } }
    box.innerHTML = `<p class="desc"><b>Nichts ausgewählt.</b> Wähle links ein Symbol oder klicke ein Element im Plan an. Hier stehen bis dahin die Plan-Einstellungen.</p>` + html + `<p class="note">Schwellenwerte sind konfigurierbare Platzhalter und keine verbindliche Auslegung von Ril/EBO – vor fachlicher Nutzung prüfen.</p>`;
    bind(all, {}); return;
  }
  if (ids.length > 1) { box.innerHTML = `<p>${ids.length} Elemente ausgewählt.</p><button id="b-del2">Auswahl löschen</button>`; $('#b-del2').onclick = deleteSelection; return; }
  const id = ids[0], t = typeOf(id), obj = st.plan.edges[id] || st.plan.nodes[id] || st.plan.objects[id];
  const rows = (FIELDS[t === 'dkw' ? 'crossing' : t] || []).filter((d) => !d.when || d.when(obj)).map((d) => fieldRow(d, obj));
  const title = { edge: 'Gleisabschnitt', switch: 'Einfache Weiche (EW)', crossing: 'Einfache Kreuzungsweiche (EKW)', dkw: 'Doppelte Kreuzungsweiche (DKW)', point: 'Gleispunkt', buffer: 'Prellbock', signal: 'Signal / LST', sym: 'Symbol', platform: 'Bahnsteig', label: 'Textelement', building: 'Gebäude', schluessel: 'Schlüsselsperre', line: 'Linie', dep: 'Folgeabhängigkeit' }[t];
  box.innerHTML = `<h3>${title} · ${id}</h3><p class="desc">${esc(DESC[t] || '')}</p>${rows.map((r) => r.html).join('')}<button id="b-del2">Löschen</button>` +
    (t === 'point' ? ' <button id="b-buf">→ Prellbock</button>' : '');
  bind(rows, obj); $('#b-del2').onclick = deleteSelection;
  const bb = $('#b-buf'); if (bb) bb.onclick = () => { if (convertToBuffer(st.plan, id)) { commit(); changed(); buildInspector(); } };
}
function buildIssues() {
  const box = $('#tab-issues'), n = st.issues.length;
  const top = `<div class="issues-top"><button id="i-fixall" class="fx safe" ${n ? '' : 'disabled'} title="Wendet nur ergänzende Behebungen an (Prellbock, Sperrsignal, Namen …)">Sichere Behebungen anwenden</button><button id="i-rep">Prüfbericht (HTML)</button><button id="i-pdf">Prüfbericht (PDF)</button></div>`;
  const cards = st.issues.map((i, k) => `<div class="issue ${i.sev}" data-i="${k}">${esc(i.msg)}<small>${i.rule} · ${i.sev === 'error' ? 'Fehler' : 'Warnung'}</small><div class="fxrow">${fixesFor(st.plan, i).map((f) => `<button class="fx ${f.safe ? 'safe' : ''}" data-i="${k}" data-f="${f.id}" title="${f.safe ? 'ergänzt nur neue Elemente' : 'verändert vorhandene Elemente'}">${esc(f.label)}</button>`).join('')}</div></div>`).join('');
  box.innerHTML = top + (n ? cards : '<p class="ok">✓ Keine Verstöße gegen die aktiven Prüfregeln.</p>') +
    '<p class="note">Aktive Regeln: R01 Gleisende · R02 Weichenschenkel · R03 Gegenbogen · R04 Durchrutschweg · R05 Flankenschutz · R06 Gleisabstand · R07 Mindestradius · R08 Doppelte Namen · R09 Bezeichnungsregeln (Ril 819.9001). Grüne Knöpfe ergänzen nur, graue verändern vorhandene Elemente.</p>';
  box.onclick = (e) => {
    const fx = e.target.closest('.fx[data-f]'), d = e.target.closest('.issue');
    if (e.target.closest('#i-fixall')) { const r = autoFixAll(st.plan); commit(); changed(); buildInspector(); $('#hint').textContent = `${r.fixed} Behebung(en) angewendet, ${r.remaining.length} Meldung(en) verbleiben.`; return; }
    if (e.target.closest('#i-rep')) { download((st.plan.meta.title || 'gleisplan').replace(/\W+/g, '_') + '_pruefbericht.html', reportHtml(st.plan, { issues: st.issues, km: st.km, idx: st.idx }), 'text/html'); return; }
    if (e.target.closest('#i-pdf')) { printHtml(reportHtml(st.plan, { issues: st.issues, km: st.km, idx: st.idx })); return; }
    if (fx) { const is = st.issues[+fx.dataset.i], f = fixesFor(st.plan, is).find((q) => q.id === fx.dataset.f); if (f?.run(st.plan)) { commit(); changed(); buildInspector(); $('#hint').textContent = `Behoben: ${f.label}`; } else $('#hint').textContent = 'Diese Behebung ist hier nicht möglich.'; return; }
    if (d) { st.sel = new Set(st.issues[+d.dataset.i].targets); setTab('props'); buildInspector(); render(); }
  };
}
function buildTables() {
  if (st.tab !== 'tables') return;
  const t = tables(st.plan, { km: st.km, idx: st.idx }), tbl = (rows) => rows.length ? `<table><tr>${Object.keys(rows[0]).map((k) => `<th>${esc(k)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${Object.values(r).map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table>` : '<p class="note">–</p>';
  $('#tab-tables').innerHTML = `<h3>Stückliste</h3><p>${Object.entries(t.count).map(([k, v]) => `${k}: <b>${v}</b>`).join(' · ')}</p>` +
    `<h3>Weichentabelle</h3>${tbl(t.switches)}<h3>Signaltabelle</h3>${tbl(t.signals)}<h3>Bahnsteige</h3>${tbl(t.platforms)}` +
    `<button id="c-sw">Weichen CSV</button> <button id="c-sig">Signale CSV</button>`;
  $('#c-sw').onclick = () => download('weichentabelle.csv', toCsv(t.switches), 'text/csv'); $('#c-sig').onclick = () => download('signaltabelle.csv', toCsv(t.signals), 'text/csv');
}
function buildLayers() {
  $('#tab-layers').innerHTML = Object.entries(LAYERS).map(([k, l]) => `<label class="layer"><input type="checkbox" data-l="${k}" ${st.layers[k] ? 'checked' : ''}> ${l}</label>`).join('') +
    '<p class="note">Oberleitung ist als Ebene vorgesehen, aber noch nicht implementiert.</p>';
  $('#tab-layers').onchange = (e) => { st.layers[e.target.dataset.l] = e.target.checked; render(); };
}
function setTab(t) {
  st.tab = t; document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  for (const id of ['props', 'issues', 'tables', 'layers']) $('#tab-' + id).hidden = id !== t; buildTables();
}
document.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); };

// ---------- Datei-Aktionen ----------
function saveJson() { download((st.plan.meta.title || 'gleisplan').replace(/\W+/g, '_') + '.json', JSON.stringify(st.plan, null, 2), 'application/json'); }
const ctx = () => ({ km: st.km, idx: st.idx, layers: st.layers });
$('#b-save').onclick = saveJson;
$('#b-open').onclick = () => $('#f-open').click();
$('#f-open').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { loadPlan(normalizePlan(JSON.parse(await f.text()))); } catch (err) { alert('Datei konnte nicht geladen werden: ' + err.message); } e.target.value = ''; };
$('#b-new').onclick = () => { if (confirm('Neuen leeren Plan anlegen? Nicht gespeicherte Änderungen gehen verloren.')) loadPlan(newPlan(), { fit: false }); };
$('#b-demo').onclick = () => loadPlan(demoPlan());
const runLabel = (overwrite) => { const n = autoLabel(st.plan, { overwrite }); if (n) { commit(); changed(); buildInspector(); } $('#hint').textContent = n ? `${n} Beschriftung(en) vergeben` : 'Nichts zu beschriften – alle Elemente haben bereits einen Namen'; };
$('#b-label').onclick = () => runLabel(false); $('#b-relabel').onclick = () => { if (confirm('Alle Namen (Weichen, Signale, Gleise, Bahnsteige) neu vergeben?')) runLabel(true); };
const bsui = initBausteine({
  plan: () => st.plan,
  center: () => { const r = svg.getBoundingClientRect(); return [(r.width / 2 - st.view.x) / st.view.k, (r.height / 2 - st.view.y) / st.view.k]; },
  done: (ids) => { st.sel = new Set(ids); setTool('select'); commit(); changed(); buildInspector(); $('#hint').textContent = `Baustein eingefügt (${ids.size} Elemente, markiert) – zum Verschieben ziehen, Strg+Z macht es rückgängig.`; },
});
$('#b-bs').onclick = () => bsui.open();
const bpui = initBauplan({
  plan: () => st.plan, fahrplan: () => st.plan.fahrplan,
  done: (res) => { setMode('plan'); st.sel = new Set(); setTool('select'); commit(); changed(); buildInspector(); fitView(res.fokus); $('#hint').textContent = `${res.gebaut} Betriebsstellen erzeugt, Ansicht am Streckenanfang · „Einpassen“ (H) zeigt alles · Strg+Z macht es rückgängig`; },
});
$('#b-bp').onclick = () => bpui.open(); $('#fp-bp').onclick = () => bpui.open();
$('#b-undo').onclick = undo; $('#b-redo').onclick = redo; $('#b-fit').onclick = () => fitView();
$('#b-svg').onclick = () => download((st.plan.meta.title || 'gleisplan').replace(/\W+/g, '_') + '.svg', planToSvg(st.plan, ctx()), 'image/svg+xml');
$('#b-pdf').onclick = () => printPdf(planToSvg(st.plan, ctx()));
$('#b-dxf').onclick = () => download((st.plan.meta.title || 'gleisplan').replace(/\W+/g, '_') + '.dxf', planToDxf(st.plan), 'application/dxf');
window.addEventListener('resize', render);

// ---------- Start ----------
let start = demoPlan(), firstRun = false;
try { firstRun = !localStorage.getItem(AUTOSAVE) && !localStorage.getItem('gleisplan.welcome.v1'); } catch {}
try { const s = localStorage.getItem(AUTOSAVE); if (s) start = normalizePlan(JSON.parse(s)); } catch {}
st.plan = start; buildPalette(); buildLayers(); loadPlan(start);
$('#pal').addEventListener('click', (e) => { const b = e.target.closest('.pi'); if (b) pickItem(ITEMS.find((i) => i.id === b.dataset.id)); });
$('#pal-q').addEventListener('input', (e) => buildPalette(e.target.value));
$('#c-snap').checked = st.plan.settings.snap; $('#c-snap').onchange = (e) => { st.plan.settings.snap = e.target.checked; render(); };
const WK = 'gleisplan.welcome.v1';
const showWelcome = (v) => { $('#welcome').hidden = !v; };
$('#b-help').onclick = () => showWelcome(true); $('#w-close').onclick = () => { try { if ($('#w-never').checked) localStorage.setItem(WK, '1'); } catch {} showWelcome(false); };
$('#w-demo').onclick = () => { loadPlan(demoPlan()); $('#w-close').click(); }; $('#w-new').onclick = () => { loadPlan(newPlan(), { fit: false }); $('#w-close').click(); };
$('#welcome').addEventListener('click', (e) => { if (e.target.id === 'welcome') $('#w-close').click(); });
if (firstRun) showWelcome(true);
fpui = initFahrplan({ plan: () => st.plan, km: () => st.km, commit });
function setMode(m) {
  fpVisible = m === 'fp'; document.body.classList.toggle('fp', fpVisible);
  $('#fp').hidden = !fpVisible; $('#m-plan').classList.toggle('on', !fpVisible); $('#m-fp').classList.toggle('on', fpVisible);
  if (fpVisible) fpui.show(); else { if (st.needFit) { st.needFit = false; fitView(); } else render(); }
}
$('#m-plan').onclick = () => setMode('plan'); $('#m-fp').onclick = () => setMode('fp');
window.__gpOpenText = (txt) => { try { loadPlan(normalizePlan(JSON.parse(txt))); } catch (err) { alert('Datei konnte nicht geladen werden: ' + err.message); } };   // Dateizuordnung der Desktop-Version
window.__gp = { st, changed, loadPlan, setMode };   // Debug/Test-Hook

// ---------- Installierbare App (PWA) ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#b-install').hidden = false; });
window.addEventListener('appinstalled', () => { installEvt = null; $('#b-install').hidden = true; });
$('#b-install').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('#b-install').hidden = true; };
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || (location.search.includes('sw=1') && 'serviceWorker' in navigator)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ---------- Web-Fassung (Artifact): Dateien über die Download-Schnittstelle der Seite speichern ----------
if (window.claude?.use) {
  const toast = (msg) => { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); } t.textContent = msg; t.className = 'show'; clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; }, 3500); };
  window.claude.use('downloads').then((d) => {
    if (!d) return;
    host.save = async (name, data) => {
      const f = /\.dxf$/i.test(name) ? name + '.txt' : name;   // DXF ist in der Freigabeliste nicht enthalten: als .dxf.txt speichern, nach dem Herunterladen in .dxf umbenennen
      try { await d.save({ filename: f, data: String(data) }); toast('Gespeichert: ' + f); }
      catch (e) { if (e?.code !== 'declined') toast(e?.code === 'host_unavailable' ? 'Speichern geht in dieser App nicht – bitte im Browser öffnen.' : 'Speichern nicht möglich (' + (e?.code || 'Fehler') + ').'); }
    };
  }).catch(() => {});
}

// ---------- Bauleiste und Starthilfe ----------
const BAR = [
  ['select', 'Auswählen', '<path d="M6 3l12 9-5 1 3 6-3 1-3-6-4 4z" fill="currentColor"/>', 'V'],
  ['track', 'Gleis', '<path d="M3 17L21 7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>', 'T'],
  ['switch', 'Weiche', '<path d="M3 16h18M9 16l8-8h4" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/>', 'W'],
  ['signal', 'Signal', '<path d="M3 18h18M8 18V8" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="14" cy="8" r="4" fill="currentColor"/>', 'S'],
  ['platform', 'Bahnsteig', '<rect x="3" y="5" width="18" height="6" fill="currentColor"/><path d="M3 17h18" stroke="currentColor" stroke-width="2.5"/>'],
  ['buffer', 'Prellbock', '<path d="M3 12h14M17 6v12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>', 'B'],
  ['text', 'Text', '<path d="M5 6h14M12 6v13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'],
  ['bs', 'Bausteine', '<rect x="3" y="3" width="8" height="8" fill="currentColor"/><rect x="13" y="3" width="8" height="8" fill="currentColor" opacity=".55"/><rect x="3" y="13" width="8" height="8" fill="currentColor" opacity=".55"/><rect x="13" y="13" width="8" height="8" fill="currentColor"/>'],
];
$('#bar').innerHTML = BAR.map(([id, l, ic, k]) => `<button data-bar="${id}" title="${l}${k ? ' (' + k + ')' : ''}"><svg viewBox="0 0 24 24" width="22" height="22">${ic}</svg><span>${l}</span></button>`).join('');
$('#bar').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#bar').addEventListener('click', (e) => {
  const id = e.target.closest('[data-bar]')?.dataset.bar; if (!id) return;
  if (id === 'bs') return $('#b-bs').click();
  if (id === 'select') return setTool('select');
  const it = byTool[id] || ITEMS.find((i) => i.tool === id); if (it) pickItem(it);
});
const syncBar = () => document.querySelectorAll('#bar [data-bar]').forEach((b) => b.classList.toggle('on', b.dataset.bar === st.tool));
const _hl = highlightPalette; highlightPalette = () => { _hl(); syncBar(); };
const syncEmpty = () => { const pl = st.plan; $('#empty').hidden = fpVisible || st.tool !== 'select' || Object.keys(pl.nodes).length + Object.keys(pl.edges).length + Object.keys(pl.objects).length > 0; };
const _render = render; render = () => { _render(); syncEmpty(); };
$('#empty').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#empty').addEventListener('click', (e) => {
  const a = e.target.closest('[data-e]')?.dataset.e;
  if (a === 'track') pickItem(byTool.track || ITEMS.find((i) => i.tool === 'track')); else if (a === 'bs') $('#b-bs').click(); else if (a === 'bp') $('#b-bp').click(); else if (a === 'demo') $('#b-demo').click();
});
syncBar(); syncEmpty();
