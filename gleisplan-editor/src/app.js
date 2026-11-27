// UI-Controller: Zustand, Werkzeuge, Eingabe, Inspector. Logik liegt in model/ops/validator.
import { BUFFER_ARTEN, LINIEN, ZUSATZ, isTurnout, normalizePlan, newPlan, buildIndex, edgeGeom, refPos, portPos, objPose, SIGNAL_KINDS, SWITCH_TYPES, fmtKm, key, portsOf } from './model.js';
import { snap, projectOnSegment, dist } from './geometry.js';
import { addLine, addDep, addNode, addEdge, freePort, nextName, placeSwitchOnEdge, switchFitOnEdge, convertToBuffer, placeObject, deleteIds } from './ops.js';
import { validate } from './validator.js';
import { renderPlan, drawSwitchShape, LAYERS } from './renderer.js';
import { planToSvg, printPdf, planToDxf, planBounds, tables, toCsv, download } from './export.js';
import { demoPlan } from './demo.js';
import { autoLabel } from './autolabel.js';

const $ = (s) => document.querySelector(s);
const svg = $('#cv'), world = $('#world');
const AUTOSAVE = 'gleisplan.autosave.v1';

const st = {
  plan: null, view: { x: 60, y: 260, k: 1.4 }, tool: 'select', sel: new Set(), issues: [], km: new Map(), idx: null,
  layers: Object.fromEntries(Object.keys(LAYERS).map((k) => [k, true])),
  trackClass: 'haupt', signalKind: 'Hp', lineStyle: 'stellbereich', bArt: 'allgemein', pending: null, mouse: [0, 0], ghostRot: 0, ghostMirror: false,
  space: false, drag: null, undo: [], redo: [], tab: 'props',
};

// ---------- Hilfsfunktionen ----------
const px = () => 1 / st.view.k;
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
  const v = validate(st.plan); st.issues = v.issues; st.km = v.km; st.idx = v.idx;
  render(); buildIssues(); buildTables();
  const b = $('#badge'); b.textContent = st.issues.length; b.className = 'badge' + (st.issues.some((i) => i.sev === 'error') ? ' err' : st.issues.length ? ' bad' : '');
}
function ghost() {
  const w = st.mouse, p = px();
  if (['switch', 'crossing', 'dkw'].includes(st.tool)) {
    let n = { id: 'ghost', kind: st.tool, x: sn(w[0]), y: sn(w[1]), rot: st.ghostRot, mirror: st.ghostMirror, props: {} };
    if (st.tool === 'switch') { const h = nearestEdge(w, 12 * p); const fit = h && switchFitOnEdge(st.plan, h.e.id, w); if (fit) n = { ...n, x: fit.center[0], y: fit.center[1], rot: fit.rot }; }
    return drawSwitchShape(n, p, { color: '#1a73e8', opacity: 0.55 });
  }
  if (st.tool === 'track') {
    let s = '';
    const fp = nearestFreePort(w, 12 * p), tgt = fp ? refPos(st.plan, fp) : [sn(w[0]), sn(w[1])];
    s += `<circle cx="${tgt[0]}" cy="${tgt[1]}" r="${(fp ? 7 : 4) * p}" fill="none" stroke="#1a73e8" stroke-width="${1.5 * p}"/>`;
    if (st.pending) {
      const a = st.pending.anchor, from = a.x != null ? [a.x, a.y] : refPos(st.plan, a.p ? a : { n: a.n, p: freePort(st.plan, st.idx, a.n) || 'a' });
      s += `<line x1="${from[0]}" y1="${from[1]}" x2="${tgt[0]}" y2="${tgt[1]}" stroke="#1a73e8" stroke-width="${2 * p}" stroke-dasharray="${5 * p} ${4 * p}"/>`;
    }
    return s;
  }
  if (st.tool === 'line' && st.pending?.line) return `<line x1="${st.pending.line[0]}" y1="${st.pending.line[1]}" x2="${sn(w[0])}" y2="${sn(w[1])}" stroke="#1a73e8" stroke-width="${2 * p}" stroke-dasharray="${5 * p} ${4 * p}"/>`;
  if (['signal', 'platform'].includes(st.tool)) {
    const h = nearestEdge(w, 14 * p);
    if (h) return `<circle cx="${h.q[0]}" cy="${h.q[1]}" r="${6 * p}" fill="none" stroke="#1a73e8" stroke-width="${1.5 * p}"/>`;
  }
  return '';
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
  $('#hint').textContent = HINTS[st.tool];
  svg.className.baseVal = st.drag?.pan ? 'pan' : st.tool === 'select' ? '' : 'cross';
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
  key: 'Klick = Schlüsselsperre setzen (Lage im Inspector: außen/innen)',
  line: 'Zwei Klicks = Linie (Stellbereichsgrenze, Kabeltrasse …; Art links)',
  dep: 'Folgeabhängigkeit: erst Element A, dann Element B anklicken (Schlosssymbole, Weichen, Gleissperren)',
};
function fitView() {
  const b = planBounds(st.plan), r = svg.getBoundingClientRect();
  const k = Math.min(r.width / (b.x1 - b.x0), (r.height - 30) / (b.y1 - b.y0), 4);
  st.view = { k, x: (r.width - (b.x1 - b.x0) * k) / 2 - b.x0 * k, y: (r.height - (b.y1 - b.y0) * k) / 2 - b.y0 * k };
  render();
}

// ---------- Werkzeuge ----------
const TOOLS = [['select', 'Auswahl', 'V'], ['track', 'Gleis', 'T'], ['switch', 'Weiche', 'W'], ['crossing', 'EKW', 'X'], ['dkw', 'DKW', 'D'], ['buffer', 'Prellbock', 'B'], ['signal', 'Signal/LST', 'S'], ['platform', 'Bahnsteig', 'P'], ['text', 'Text', 'L'], ['building', 'Gebäude', 'G'], ['key', 'Schlüssel', 'K'], ['line', 'Linie', 'I'], ['dep', 'Abhängigkeit', 'A']];
function buildTools() {
  const el = $('#tools');
  el.innerHTML = TOOLS.map(([id, l, k]) => `<button data-tool="${id}" class="${id === st.tool ? 'on' : ''}">${l}<kbd>${k}</kbd></button>`).join('') +
    `<label>Gleisklasse (neu)</label><select id="s-class"><option value="haupt">Hauptgleis</option><option value="neben">Nebengleis</option></select>` +
    `<label>Signalart</label><select id="s-kind">${Object.entries(SIGNAL_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>` +
    `<label>Linienart</label><select id="s-line">${Object.entries(LINIEN).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>` +
    `<label>Gebäudeart</label><select id="s-bart"><option value="allgemein">allgemeines Gebäude</option><option value="estwA">ESTW-A</option><option value="estwZ">ESTW-Z</option><option value="estwUZ">ESTW-UZ</option></select>` +
    `<label>Raster</label><select id="s-snap"><option value="1">Fang an</option><option value="0">Fang aus</option></select>` +
    `<button id="b-del" style="margin-top:10px">Löschen <kbd>Entf</kbd></button>`;
  el.onclick = (e) => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); if (e.target.closest('#b-del')) deleteSelection(); };
  $('#s-line').onchange = (e) => (st.lineStyle = e.target.value); $('#s-bart').onchange = (e) => (st.bArt = e.target.value);
  $('#s-class').value = st.trackClass; $('#s-class').onchange = (e) => (st.trackClass = e.target.value);
  $('#s-kind').value = st.signalKind; $('#s-kind').onchange = (e) => { st.signalKind = e.target.value; setTool('signal'); };
  $('#s-snap').value = st.plan.settings.snap ? '1' : '0'; $('#s-snap').onchange = (e) => { st.plan.settings.snap = e.target.value === '1'; render(); };
}
function setTool(t) {
  st.tool = t; st.pending = null; svg.focus();
  document.querySelectorAll('#tools [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t)); render();
}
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
  const fp = nearestFreePort(w, 12 * px());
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
svg.addEventListener('pointerdown', (ev) => {
  svg.setPointerCapture(ev.pointerId); svg.focus();
  const w = toWorld(ev), p = px();
  if (ev.button === 2) { if (st.pending) { st.pending = null; render(); } else st.drag = { pan: true, sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y }; return; }
  if (ev.button === 1 || st.space) { st.drag = { pan: true, sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y }; return; }
  if (ev.button !== 0) return;
  switch (st.tool) {
    case 'select': {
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
      autoLabel(st.plan, { only: new Set([n.id]) });
      st.sel = new Set([n.id]); commit(); changed(); buildInspector(); break;
    }
    case 'text': case 'building': case 'key': {
      const kind = { text: 'label', building: 'building', key: 'schluessel' }[st.tool];
      const n = addNode(st.plan, kind, sn(w[0]), sn(w[1]), { props: kind === 'label' ? { text: 'Betriebsstelle', size: 10 } : kind === 'building' ? { art: st.bArt, w: 40, h: 24 } : { lage: 'aussen' } });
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
      if (fp && st.plan.nodes[fp.n].kind === 'point' && convertToBuffer(st.plan, fp.n)) st.sel = new Set([fp.n]);
      else { const n = addNode(st.plan, 'buffer', sn(w[0]), sn(w[1])); st.sel = new Set([n.id]); }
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
});
svg.addEventListener('pointermove', (ev) => {
  const w = toWorld(ev); st.mouse = w; const d = st.drag;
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
});
svg.addEventListener('pointerup', () => { const d = st.drag; st.drag = null; if (d?.moved) commit(); render(); });
svg.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const r = svg.getBoundingClientRect(), sx = ev.clientX - r.left, sy = ev.clientY - r.top, v = st.view;
  const k = Math.max(0.05, Math.min(20, v.k * Math.exp(-ev.deltaY * 0.0015)));
  v.x = sx - ((sx - v.x) / v.k) * k; v.y = sy - ((sy - v.y) / v.k) * k; v.k = k; render();
}, { passive: false });

window.addEventListener('keydown', (ev) => {
  if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) { if (ev.key === 'Escape') ev.target.blur(); return; }
  const k = ev.key.toLowerCase();
  if (ev.ctrlKey || ev.metaKey) {
    if (k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); } else if (k === 'y') { ev.preventDefault(); redo(); } else if (k === 's') { ev.preventDefault(); saveJson(); }
    return;
  }
  if (k === ' ') { st.space = true; ev.preventDefault(); return; }
  if (k === 'escape') { st.pending = null; st.sel.clear(); setTool('select'); buildInspector(); return; }
  if (k === 'delete' || k === 'backspace') { deleteSelection(); return; }
  const tool = TOOLS.find((t) => t[2].toLowerCase() === k); if (tool) return setTool(tool[0]);
  if (k === 'h') return fitView();
  if (k === 'r' || k === 'f') {
    const sw = [...st.sel].map((i) => st.plan.nodes[i]).filter((n) => n && isTurnout(n));
    if (sw.length) { for (const n of sw) k === 'r' ? (n.rot = ((n.rot || 0) + (ev.shiftKey ? -90 : 90) + 360) % 360) : (n.mirror = !n.mirror); commit(); changed(); buildInspector(); }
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
const FIELDS = {
  edge: [
    { label: 'Gleisname', type: 'text', ...P('name') },
    { label: 'Gleisklasse', type: 'select', options: [['haupt', 'Hauptgleis'], ['neben', 'Nebengleis']], ...P('trackClass') },
    { label: 'v_max [km/h]', ...NUM(P('vmax')) }, { label: 'Radius [m]', ...NUM(P('radius')) },
    { label: 'Bauwerk', type: 'select', options: [['none', '–'], ['bruecke', 'Brücke'], ['tunnel', 'Tunnel']], ...P('structure') },
    { label: 'Streckengleis', type: 'check', ...P('strecke') }, { label: 'überdeckt', type: 'check', ...P('ueberdeckt') }, { label: 'nicht elektrifiziert', type: 'check', ...P('nichtElektr') },
    RO('Länge [m]', (o) => edgeGeom(st.plan, o).lenM.toFixed(1)),
    RO('km a → b', (o) => `${kmFmt(st.km.get(key(o.a)))} → ${kmFmt(st.km.get(key(o.b)))}`),
  ],
  switch: [
    { label: 'Weichennummer', type: 'text', ...P('name') },
    { label: 'Weichenart', type: 'select', options: [['gerade', 'gerade Weiche (WA = Strich)'], ['bogen', 'Bogenweiche (WA = Kreis)']], ...P('form') },
    { label: 'Bauform', type: 'select', options: Object.keys(SWITCH_TYPES).map((k) => [k, k]), ...P('type') },
    { label: 'Zweig-Richtung', type: 'select', options: [[false, 'links'], [true, 'rechts']], ...T('mirror'), bool: true },
    { label: 'v_Zweig [km/h]', ...NUM(P('vBranch')) },
    { label: 'Stellart', type: 'select', options: [['fern', 'fern-/elektrisch ortsgestellt (schwarz)'], ['mech', 'mechanisch ortsgestellt (schraffiert)']], ...P('antrieb') },
    { label: 'Zusatz am WA', type: 'select', options: [['', '–'], ['Pr', 'Pr (Zungenprüfer)'], ['RH', 'RH'], ['RHH', 'RHH'], ['RHg', 'RHg'], ['H', 'H'], ['HH', 'HH']], ...P('zusatz') },
    { label: 'Drehung [°]', ...NUM(T('rot')) },
    { label: 'km (Anker)', ...NUM(P('km')), step: 0.001 },
    RO('km (berechnet)', (o) => kmFmt(st.km.get(o.id + ':stem'))),
  ],
  crossing: [{ label: 'Nummer', type: 'text', ...P('name') }, { label: 'Stellart', type: 'select', options: [['fern', 'ferngestellt (schwarz)'], ['mech', 'mechanisch (schraffiert)']], ...P('antrieb') }, { label: 'Flachkreuzung', type: 'check', when: (o) => o.kind === 'crossing', ...P('flach') }, { label: 'Drehung [°]', ...NUM(T('rot')) }, { label: 'gespiegelt', type: 'check', ...T('mirror') }],
  point: [
    { label: 'Name', type: 'text', ...P('name') }, { label: 'km (Anker)', ...NUM(P('km')), step: 0.001 },
    { label: 'Streckenanschluss', type: 'check', ...P('anschluss') }, RO('km (berechnet)', (o) => kmFmt(st.km.get(o.id + ':a'))),
  ],
  buffer: [{ label: 'Name', type: 'text', ...P('name') }, { label: 'Gleisabschluss', type: 'select', options: Object.entries(BUFFER_ARTEN), ...P('art') }, { label: 'Art (Text)', type: 'text', when: (o) => o.props.art === 'sonst', ...P('text') }],
  label: [{ label: 'Text', type: 'text', ...P('text') }, { label: '2. Zeile (Kennzahl)', type: 'text', ...P('zeile2') }, { label: 'Schriftgröße', ...NUM(P('size')) }, { label: 'fett', type: 'check', ...P('fett') }],
  building: [{ label: 'Bezeichnung', type: 'text', ...P('name') }, { label: 'Art', type: 'select', options: [['allgemein', 'allgemeines Gebäude'], ['estwA', 'ESTW-A (ohne Bedienplatz)'], ['estwZ', 'ESTW-Z (mit Bedienplatz)'], ['estwUZ', 'ESTW-UZ (Notbedienplatz)']], ...P('art') }, { label: 'Breite', ...NUM(P('w')) }, { label: 'Höhe', ...NUM(P('h')) }],
  schluessel: [{ label: 'Bezeichnung', type: 'text', ...P('name') }, { label: 'Lage', type: 'select', options: [['aussen', 'außen (Betriebspersonal, schwarz)'], ['innen', 'innen (LST-Personal, weiß)']], ...P('lage') }],
  line: [{ label: 'Art', type: 'select', options: Object.entries(LINIEN), ...T('style') }, { label: 'Beschriftung', type: 'text', ...P('text') }, { label: 'x1', ...NUM(T('x1')), num: true }, { label: 'y1', ...NUM(T('y1')), num: true }, { label: 'x2', ...NUM(T('x2')), num: true }, { label: 'y2', ...NUM(T('y2')), num: true }],
  dep: [RO('Von', (o) => (st.plan.nodes[o.from]?.props.name || o.from)), RO('Nach', (o) => (st.plan.nodes[o.to]?.props.name || o.to))],
  signal: [
    { label: 'Bezeichnung', type: 'text', ...P('name') },
    { label: 'Art', type: 'select', options: Object.entries(SIGNAL_KINDS).map(([k, v]) => [k, v.label]), ...T('kind') },
    { label: 'Richtung', type: 'select', options: [[1, 'a → b'], [-1, 'b → a']], ...T('dir'), num: true },
    { label: 'Seite', type: 'select', options: SIDE, ...T('side'), num: true },
    { label: 'Position t (0–1)', type: 'number', ...T('t'), step: 0.01, min: 0, max: 1, num: true },
    { label: 'Bedienung', type: 'select', when: (o) => SIGNAL_KINDS[o.kind]?.bedienung, options: [['zug', 'zugbedient (weiß)'], ['waerter', 'wärterbedient (schwarz)'], ['beide', 'zug- oder wärterbedient (halb)']], ...P('bedienung') },
    { label: 'Zusatzanzeiger', type: 'select', when: (o) => ['Hp', 'Vr', 'Ms'].includes(o.kind), options: Object.entries(ZUSATZ), ...P('zs') },
    { label: 'Kennbuchstaben', type: 'text', when: (o) => o.props.zs === 'richtung', ...P('zszeichen') },
    { label: 'Kennzahl', type: 'text', when: (o) => o.props.zs === 'geschw', ...P('zszahl') },
    { label: 'Vorsignalwiederholer', type: 'check', when: (o) => o.kind === 'Vr', ...P('wiederholer') },
    { label: 'Zahl', type: 'text', when: (o) => ['LfB', 'Lfs', 'GAnk', 'GTafel'].includes(o.kind), ...P('zahl') },
    { label: 'Kontaktart', type: 'select', when: (o) => o.kind === 'AZ', options: [['az', 'Achszählkontakt (2 Punkte)'], ['schalt', 'Schaltkontakt (1 Punkt)'], ['bue', 'BÜ-Schaltkontakt (Ring)'], ['bue2', 'zwei BÜ-Schaltkontakte']], ...P('art') },
    { label: 'Stellart', type: 'select', when: (o) => o.kind === 'Gs', options: [['fern', 'ferngestellt (schwarz)'], ['mech', 'mechanisch (schraffiert)']], ...P('antrieb') },
    { label: 'Frequenz [kHz]', type: 'select', when: (o) => o.kind === 'PZB', options: [['0,5', '0,5'], ['1', '1'], ['2', '2']], ...P('freq') },
    { label: 'Wirksamkeit', type: 'select', when: (o) => o.kind === 'PZB', options: [['schaltbar', 'schaltbar (weiß)'], ['staendig', 'ständig wirksam (schwarz)']], ...P('wirksam') },
    { label: 'gesteuert', type: 'check', when: (o) => o.kind === 'Balise', ...P('gesteuert') },
    { label: 'Anzahl Balisen', when: (o) => o.kind === 'Balise', ...NUM(P('balisen')) },
    RO('km', (o) => { const e = st.plan.edges[o.edge], a = st.km.get(key(e.a)), b = st.km.get(key(e.b)); return a != null && b != null ? fmtKm(a + (b - a) * o.t) : '–'; }),
  ],
  platform: [
    { label: 'Name', type: 'text', ...P('name') }, { label: 'Seite', type: 'select', options: SIDE, ...T('side'), num: true },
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
function buildInspector() {
  const box = $('#tab-props'), ids = [...st.sel];
  if (ids.length === 0) {
    const m = st.plan.meta, s = st.plan.settings, r = s.rules;
    const defs = [
      ['Plan', [{ label: 'Bezeichnung', type: 'text', ...{ get: () => m.title, set: (_, v) => (m.title = v) } }, { label: 'Plan-Nr.', type: 'text', get: () => m.planNo, set: (_, v) => (m.planNo = v) },
        { label: 'Bearbeiter', type: 'text', get: () => m.author, set: (_, v) => (m.author = v) }, { label: 'Datum', type: 'text', get: () => m.date, set: (_, v) => (m.date = v) },
        { label: 'Regelwerk', type: 'text', get: () => m.regelwerk, set: (_, v) => (m.regelwerk = v) }]],
      ['Einstellungen', [{ label: 'Rasterweite', type: 'number', get: () => s.grid, set: (_, v) => (s.grid = Math.max(1, +v || 8)) }, { label: 'm pro Einheit', type: 'number', step: 0.1, get: () => s.mPerUnit, set: (_, v) => (s.mPerUnit = +v || 1) },
        { label: 'km steigt', type: 'select', options: [[1, 'nach rechts'], [-1, 'nach links']], num: true, get: () => s.kmUp, set: (_, v) => (s.kmUp = +v) }]],
      ['Prüfschwellen (Platzhalter!)', [['dWeg', 'D-Weg min [m]'], ['minGap', 'Gleisabstand min [m]'], ['minZw', 'Zwischengerade min [m]'], ['minRadiusHaupt', 'Radius Hauptgl. [m]'], ['minRadiusNeben', 'Radius Nebengl. [m]']].map(([k, l]) => ({ label: l, type: 'number', get: () => r[k], set: (_, v) => (r[k] = +v) }))],
    ];
    const all = []; let html = '';
    for (const [h, list] of defs) { html += `<h3>${h}</h3>`; for (const d of list) { const row = fieldRow(d, {}); all.push(row); html += row.html; } }
    box.innerHTML = html + `<p class="note">Schwellenwerte sind konfigurierbare Platzhalter und keine verbindliche Auslegung von Ril/EBO – vor fachlicher Nutzung prüfen.</p>`;
    bind(all, {}); return;
  }
  if (ids.length > 1) { box.innerHTML = `<p>${ids.length} Elemente ausgewählt.</p><button id="b-del2">Auswahl löschen</button>`; $('#b-del2').onclick = deleteSelection; return; }
  const id = ids[0], t = typeOf(id), obj = st.plan.edges[id] || st.plan.nodes[id] || st.plan.objects[id];
  const rows = (FIELDS[t === 'dkw' ? 'crossing' : t] || []).filter((d) => !d.when || d.when(obj)).map((d) => fieldRow(d, obj));
  const title = { edge: 'Gleisabschnitt', switch: 'Einfache Weiche (EW)', crossing: 'Einfache Kreuzungsweiche (EKW)', dkw: 'Doppelte Kreuzungsweiche (DKW)', point: 'Gleispunkt', buffer: 'Prellbock', signal: 'Signal / LST', platform: 'Bahnsteig', label: 'Textelement', building: 'Gebäude', schluessel: 'Schlüsselsperre', line: 'Linie', dep: 'Folgeabhängigkeit' }[t];
  box.innerHTML = `<h3>${title} · ${id}</h3>${rows.map((r) => r.html).join('')}<button id="b-del2">Löschen</button>` +
    (t === 'point' ? ' <button id="b-buf">→ Prellbock</button>' : '');
  bind(rows, obj); $('#b-del2').onclick = deleteSelection;
  const bb = $('#b-buf'); if (bb) bb.onclick = () => { if (convertToBuffer(st.plan, id)) { commit(); changed(); buildInspector(); } };
}
function buildIssues() {
  const box = $('#tab-issues');
  box.innerHTML = st.issues.length ? st.issues.map((i, n) => `<div class="issue ${i.sev}" data-i="${n}">${esc(i.msg)}<small>${i.rule} · ${i.sev === 'error' ? 'Fehler' : 'Warnung'}</small></div>`).join('') : '<p class="ok">✓ Keine Verstöße gegen die aktiven Prüfregeln.</p>';
  box.innerHTML += '<p class="note">Aktive Regeln: R01 Gleisende · R02 Weichenschenkel · R03 Gegenbogen · R04 Durchrutschweg · R05 Flankenschutz · R06 Gleisabstand · R07 Mindestradius · R08 Doppelte Namen · R09 Bezeichnungsregeln (Ril 819.9001).</p>';
  box.onclick = (e) => { const d = e.target.closest('.issue'); if (!d) return; st.sel = new Set(st.issues[+d.dataset.i].targets); setTab('props'); buildInspector(); render(); };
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
$('#b-undo').onclick = undo; $('#b-redo').onclick = redo; $('#b-fit').onclick = fitView;
$('#b-svg').onclick = () => download((st.plan.meta.title || 'gleisplan').replace(/\W+/g, '_') + '.svg', planToSvg(st.plan, ctx()), 'image/svg+xml');
$('#b-pdf').onclick = () => printPdf(planToSvg(st.plan, ctx()));
$('#b-dxf').onclick = () => download((st.plan.meta.title || 'gleisplan').replace(/\W+/g, '_') + '.dxf', planToDxf(st.plan), 'application/dxf');
window.addEventListener('resize', render);

// ---------- Start ----------
let start = demoPlan();
try { const s = localStorage.getItem(AUTOSAVE); if (s) start = normalizePlan(JSON.parse(s)); } catch {}
st.plan = start; buildTools(); buildLayers(); loadPlan(start);
window.__gp = { st, changed, loadPlan };   // Debug/Test-Hook
