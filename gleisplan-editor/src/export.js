// Export: SVG (A3-Blatt mit Plankopf), PDF (Druckdialog), DXF (Basis), CSV, JSON
import { renderPlan } from './renderer.js';
import { isTurnout, elementPos, portsOf, portPos, edgeGeom, objPose, SIGNAL_KINDS, SWITCH_TYPES, nodeKm, fmtKm, key } from './model.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function planBounds(plan) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y, rx = 0, ry = 0) => { x0 = Math.min(x0, x - rx); x1 = Math.max(x1, x + rx); y0 = Math.min(y0, y - ry); y1 = Math.max(y1, y + ry); };
  for (const n of Object.values(plan.nodes)) {
    const ports = portsOf(n);
    if (ports.length) for (const p of ports) { const [x, y] = portPos(n, p); grow(x, y, 0, 30); }
    else if (n.kind === 'building') grow(n.x, n.y, (+n.props.w || 40) / 2, (+n.props.h || 24) / 2 + 14);
    else if (n.kind === 'label') grow(n.x, n.y, Math.max(...String(n.props.text || ' ').split('\n').map((l) => l.length)) * 3.5, 14);
    else grow(n.x, n.y, 10, 16);
  }
  for (const o of Object.values(plan.objects)) {
    if (o.type === 'line') { grow(o.x1, o.y1, 0, 10); grow(o.x2, o.y2, 0, 10); }
    else if (o.type === 'dep') { const p = elementPos(plan, o.from), q = elementPos(plan, o.to); if (p && q) { grow(p[0], Math.min(p[1], q[1]) - 30); grow(q[0], q[1]); } }
  }
  return Number.isFinite(x0) ? { x0: x0 - 30, y0: y0 - 20, x1: x1 + 30, y1: y1 + 20 } : { x0: 0, y0: 0, x1: 100, y1: 100 };
}

export function planToSvg(plan, { km, idx, layers }) {
  const W = 420, H = 297, ml = 20, m = 10, tb = 34, bb = planBounds(plan);
  const pw = bb.x1 - bb.x0, ph = bb.y1 - bb.y0;
  const aw = W - ml - m, ah = H - 2 * m - tb - 4;
  const s = Math.min(aw / pw, ah / ph, 0.5);
  const ox = ml + (aw - pw * s) / 2, oy = m + (ah - ph * s) / 2;
  const body = renderPlan(plan, { px: 0.2 / s, layers, ui: false, km, idx });
  const M = plan.meta, bx = W - m - 180, by = H - m - tb;
  const cell = (x, y, w, h, label, val) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#000" stroke-width=".25"/><text x="${x + 1.2}" y="${y + 3}" font-size="2" fill="#555">${esc(label)}</text><text x="${x + 1.2}" y="${y + h - 2}" font-size="3.6">${esc(val)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">
<rect width="${W}" height="${H}" fill="#fff"/><rect x="${ml}" y="${m}" width="${W - ml - m}" height="${H - 2 * m}" fill="none" stroke="#000" stroke-width=".7"/>
<g transform="translate(${ox} ${oy}) scale(${s}) translate(${-bb.x0} ${-bb.y0})">${body}</g>
<g>${cell(bx, by, 110, 17, 'Bezeichnung', M.title)}${cell(bx + 110, by, 70, 17, 'Plan-Nr.', M.planNo)}${cell(bx, by + 17, 60, 17, 'Bearbeiter', M.author)}${cell(bx + 60, by + 17, 30, 17, 'Datum', M.date)}${cell(bx + 90, by + 17, 50, 17, 'Maßstab', 'schematisch')}${cell(bx + 140, by + 17, 40, 17, 'Regelwerk', M.regelwerk)}</g></svg>`;
}

export function printPdf(svg) {
  const m = /width="(\d+)mm" height="(\d+)mm"/.exec(svg), w = m ? +m[1] : 420, h = m ? +m[2] : 297;   // Hoch- oder Querformat aus dem Blatt
  const doc = `<!doctype html><meta charset="utf-8"><title>Gleisplan</title><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0}svg{width:${w}mm;height:${h}mm;display:block}</style>${host.save ? PRINT_NOTE : ''}${svg}`;
  if (host.save) return host.save('gleisplan-druck.html', doc, 'text/html');
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.srcdoc = doc;
  f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); };
}

/** Beliebiges HTML-Dokument über den Druckdialog ausgeben (z. B. Prüfbericht als PDF). */
export function printHtml(html) {
  if (host.save) return host.save('pruefbericht-druck.html', html.replace(/<body[^>]*>/i, (m) => m + PRINT_NOTE), 'text/html');
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(f); f.srcdoc = html;
  f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); };
}

export function planToDxf(plan) {
  const m = plan.settings.mPerUnit, out = ['0', 'SECTION', '2', 'ENTITIES'];
  const P = (v) => (v * m).toFixed(3);
  const line = (a, b, layer) => out.push('0', 'LINE', '8', layer, '10', P(a[0]), '20', P(-a[1]), '30', '0', '11', P(b[0]), '21', P(-b[1]), '31', '0');
  const circle = (c, r, layer) => out.push('0', 'CIRCLE', '8', layer, '10', P(c[0]), '20', P(-c[1]), '30', '0', '40', P(r));
  const text = (p, s, h, layer) => s && out.push('0', 'TEXT', '8', layer, '10', P(p[0]), '20', P(-p[1]), '30', '0', '40', P(h), '1', String(s));
  for (const e of Object.values(plan.edges)) { const g = edgeGeom(plan, e); line(g.a, g.b, 'GLEISE'); }
  for (const n of Object.values(plan.nodes)) {
    if (n.kind === 'switch') { const c = [n.x, n.y]; line(portPos(n, 'stem'), c, 'WEICHEN'); line(c, portPos(n, 'straight'), 'WEICHEN'); line(c, portPos(n, 'branch'), 'WEICHEN'); text([n.x, n.y + 14], n.props.name, 8, 'BESCHRIFTUNG'); }
    if (n.kind === 'crossing' || n.kind === 'dkw') { line(portPos(n, 'w1'), portPos(n, 'e2'), 'WEICHEN'); line(portPos(n, 'w2'), portPos(n, 'e1'), 'WEICHEN'); text([n.x, n.y - 14], n.props.name, 8, 'BESCHRIFTUNG'); }
  }
  for (const o of Object.values(plan.objects)) {
    if (o.type === 'signal') { const P0 = objPose(plan, o); circle([P0.pos[0] + P0.N[0] * 10, P0.pos[1] + P0.N[1] * 10], 3.6, 'SIGNALE'); line(P0.pos, [P0.pos[0] + P0.N[0] * 10, P0.pos[1] + P0.N[1] * 10], 'SIGNALE'); text([P0.pos[0] + P0.N[0] * 16, P0.pos[1] + P0.N[1] * 16], o.props.name, 7, 'BESCHRIFTUNG'); }
  }
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

// ---------- Tabellen (Weichen-/Signalliste) ----------
export function tables(plan, { km, idx }) {
  const hand = (n) => (n.mirror ? 'rechts' : 'links');
  const kmAt = (e, t) => { const a = km.get(key(e.a)), b = km.get(key(e.b)); return a != null && b != null ? fmtKm(a + (b - a) * t) : ''; };
  const switches = Object.values(plan.nodes).filter(isTurnout).map((n) => {
    const st = SWITCH_TYPES[n.props.type];
    return { Nr: n.props.name || n.id, Art: { switch: 'EW', crossing: 'EKW', dkw: 'DKW' }[n.kind], Bauform: n.props.type || '', Hand: n.kind === 'switch' ? hand(n) : '', 'v_Zweig [km/h]': n.props.vBranch ?? st?.vBranch ?? '', Radius: st?.radius ?? '', km: fmtKm(nodeKm(km, n)) };
  });
  const signals = Object.values(plan.objects).filter((o) => o.type === 'signal').map((o) => {
    const e = plan.edges[o.edge];
    return { Name: o.props.name || o.id, Art: SIGNAL_KINDS[o.kind]?.label || o.kind, Gleis: e.props.name || e.id, Richtung: o.dir > 0 ? 'a→b' : 'b→a', km: kmAt(e, o.t) };
  });
  const platforms = Object.values(plan.objects).filter((o) => o.type === 'platform').map((o) => {
    const e = plan.edges[o.edge];
    return { Name: o.props.name || o.id, Gleis: e.props.name || e.id, 'Nutzlänge [m]': Math.round(Math.abs(o.t1 - o.t0) * edgeGeom(plan, e).lenM) };
  });
  const count = { Weichen: switches.filter((s) => s.Art === 'EW').length, Kreuzungsweichen: switches.filter((s) => s.Art !== 'EW').length, Signale: signals.length, Bahnsteige: platforms.length, Gleisabschnitte: Object.keys(plan.edges).length };
  return { switches, signals, platforms, count };
}
export const toCsv = (rows) => {
  if (!rows.length) return '';
  const h = Object.keys(rows[0]), q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '﻿' + [h.map(q).join(';'), ...rows.map((r) => h.map((k) => q(r[k])).join(';'))].join('\r\n');
};
/** Wird von der Web-Fassung (Artifact) gesetzt: dort sind Browser-Downloads gesperrt, die Seite speichert über eine eigene Schnittstelle. */
export const host = { save: null };
const PRINT_NOTE = '<div style="font:12px Arial;color:#555;margin:8px" class="noprint">Zum PDF: diese Datei im Browser öffnen und drucken (Strg+P bzw. Teilen → Drucken).</div><style>@media print{.noprint{display:none}}</style>';
export function download(name, text, mime = 'text/plain') {
  if (host.save) return host.save(name, text, mime);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
