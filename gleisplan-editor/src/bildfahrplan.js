// Bildfahrplan als SVG (Zeit waagerecht, Strecke/Kilometer senkrecht) + A3-Blatt + Fahrplantabelle. Rein, ohne DOM.
import { sortedStations, fmtT } from './fahrplan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (n) => Math.round(n * 10) / 10;

/** Position einer Blockstelle zwischen den Betriebsstellen (linear nach km); null außerhalb. */
function blockPos(st, pos, km) {
  for (let i = 0; i + 1 < st.length; i++) if (km > st[i].km && km < st[i + 1].km) { const f = (km - st[i].km) / (st[i + 1].km - st[i].km); return pos[st[i].id] + (pos[st[i + 1].id] - pos[st[i].id]) * f; }
  return null;
}
const blocksOf = (fp) => (fp.settings.zeigeBlock === false ? [] : fp.blockstellen || []);

/** Zeit waagerecht (Betriebsstellen als Zeilen). */
function renderBildH(fp, o = {}) {
  const S = fp.settings, st = sortedStations(fp), L = 104, T = 38, R = 24, B = 22, ui = o.ui !== false;
  const von = S.von, bis = Math.max(S.bis, von + 60), pxH = S.pxStunde, pxM = pxH / 60;
  const kmMin = st.length ? st[0].km : 0, kmMax = st.length ? st[st.length - 1].km : 0;
  const yOf = {};
  st.forEach((s, i) => { yOf[s.id] = S.massstab === 'gleich' ? T + 14 + i * 64 : T + 14 + (s.km - kmMin) * S.pxKm; });
  const W = L + (bis - von) * pxM + R, H = (st.length ? Math.max(...Object.values(yOf)) : T) + 30 + B;
  const x = (t) => L + (t - von) * pxM;
  let g = '';
  // Zeitraster
  const t0 = Math.ceil(von / 5) * 5;
  for (let t = t0; t <= bis; t += 5) {
    const hour = t % 60 === 0, ten = t % 10 === 0;
    if (!hour && !ten && pxH < 300) continue;
    if (!hour && ten && pxH < 90) continue;
    g += `<line x1="${f1(x(t))}" y1="${T}" x2="${f1(x(t))}" y2="${H - B}" stroke="${hour ? '#555' : ten ? '#c9ced4' : '#e6e9ec'}" stroke-width="${hour ? 1 : 0.7}"/>`;
    if (hour) g += `<text x="${f1(x(t))}" y="${T - 10}" font-size="11" font-weight="700" text-anchor="middle" fill="#222">${String(Math.floor(t / 60) % 24).padStart(2, '0')}</text>`;
    else if (ten && pxH >= 240) g += `<text x="${f1(x(t))}" y="${T - 10}" font-size="8" text-anchor="middle" fill="#888">${String(t % 60).padStart(2, '0')}</text>`;
  }
  // Betriebsstellen
  let lastLabel = -99;
  for (const s of st) {
    const y = yOf[s.id], ly = Math.max(y, lastLabel + 13); lastLabel = ly;
    g += `<line x1="${L}" y1="${f1(y)}" x2="${f1(W - R)}" y2="${f1(y)}" stroke="#222" stroke-width="${s.gleise >= 2 ? 1.6 : 0.9}"/>`;
    g += `<text x="${L - 8}" y="${f1(ly + 3)}" font-size="11" text-anchor="end" fill="#111" font-weight="600">${esc(s.name)}</text><text x="${L - 8}" y="${f1(ly + 12)}" font-size="8" text-anchor="end" fill="#777">km ${String(s.km).replace('.', ',')} · ${s.gleise} Gl.</text>`;
  }
  for (const b of blocksOf(fp)) {   // Blockstellen (Selbstblock): gestrichelt zwischen den Betriebsstellen
    const y = blockPos(st, yOf, b.km); if (y == null) continue;
    g += `<line x1="${L}" y1="${f1(y)}" x2="${f1(W - R)}" y2="${f1(y)}" stroke="#8a95a0" stroke-width="0.6" stroke-dasharray="2 4"/><text x="${L - 8}" y="${f1(y + 3)}" font-size="8" text-anchor="end" fill="#8a95a0">Bk ${esc(b.name)} · km ${String(b.km).replace('.', ',')}</text>`;
  }
  // Züge
  const typ = (z) => S.typen[z.typ] || { color: '#333' };
  let trains = '', marks = '', sel = '';
  for (const z of fp.trains) {
    const pts = []; for (const t of z.times) { if (yOf[t.st] == null) continue; pts.push([x(t.an), yOf[t.st]]); if (t.ab !== t.an) pts.push([x(t.ab), yOf[t.st]]); }
    if (pts.length < 2) continue;
    const d = pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' '), c = typ(z).color, isSel = z.id === o.sel;
    trains += `<polyline points="${d}" fill="none" stroke="${c}" stroke-width="${isSel ? 3.4 : 1.4}" ${typ(z).dash ? 'stroke-dasharray="6 3"' : ''} stroke-linejoin="round" ${o.sel && !isSel ? 'opacity=".45"' : ''}/>`;
    if (ui) trains += `<polyline class="zhit" data-z="${z.id}" points="${d}" fill="none" stroke="transparent" stroke-width="9" style="cursor:pointer"><title>${esc(z.name)} · ${fmtT(z.times[0].ab)} → ${fmtT(z.times[z.times.length - 1].an)}</title></polyline>`;
    if (o.labels !== false && pxH >= 110) {   // Zugname an der ersten Strecke, in Linienrichtung
      const a = pts.find((p, i) => i && Math.abs(p[1] - pts[i - 1][1]) > 1), i = pts.indexOf(a);
      if (a) { const p0 = pts[i - 1], ang = Math.atan2(a[1] - p0[1], a[0] - p0[0]) * 180 / Math.PI, mx = p0[0] + (a[0] - p0[0]) * 0.18, my = p0[1] + (a[1] - p0[1]) * 0.18;
        const rot = ang > 90 || ang < -90 ? ang + 180 : ang;
        trains += `<text transform="translate(${f1(mx)} ${f1(my)}) rotate(${f1(rot)})" dy="-3" font-size="7.5" fill="${c}" ${isSel ? 'font-weight="700"' : ''} opacity="${o.sel && !isSel ? 0.5 : 1}">${esc(z.name)}</text>`; }
    }
    if (isSel) for (const t of z.times) {
      if (yOf[t.st] == null) continue;
      sel += `<circle cx="${f1(x(t.an))}" cy="${f1(yOf[t.st])}" r="2.6" fill="${c}"/>` + (t.halt ? `<text x="${f1(x(t.an))}" y="${f1(yOf[t.st] - 6)}" font-size="8" text-anchor="middle" fill="#111">${fmtT(t.an)}${t.ab > t.an ? '–' + fmtT(t.ab) : ''}</text>` : '');
    }
  }
  // Konflikte
  (o.conflicts || []).forEach((c, i) => {
    if (yOf[c.st] == null || c.t == null) return;
    marks += `<g class="fmk" data-c="${i}"><circle cx="${f1(x(c.t))}" cy="${f1(yOf[c.st])}" r="7" fill="#d93025" fill-opacity=".85" stroke="#fff" stroke-width="1.2"/><text x="${f1(x(c.t))}" y="${f1(yOf[c.st] + 3.5)}" font-size="10" font-weight="700" text-anchor="middle" fill="#fff">!</text><title>${esc(c.msg)}</title></g>`;
  });
  const inner = `<defs><clipPath id="bf-clip"><rect x="${L}" y="${T}" width="${f1(W - L - R)}" height="${f1(H - T - B)}"/></clipPath></defs><rect width="${f1(W)}" height="${f1(H)}" fill="#fff"/>${g}<g clip-path="url(#bf-clip)">${trains}${sel}</g>${marks}`;
  return { svg: inner, w: W, h: H, x, yOf };
}

/** Zeit senkrecht an der Seite (links/rechts/beidseitig), Betriebsstellen als Spalten im Kopf. Kopf und Zeitleiste sind „sticky“ (UI verschiebt .bf-sy / .bf-sx beim Scrollen). */
export const BF_T = 92, BF_B = 20;
function renderBildV(fp, o = {}) {
  const S = fp.settings, st = sortedStations(fp), ui = o.ui !== false, achse = S.achse;
  const hasL = achse !== 'senkrecht-rechts', hasR = achse === 'senkrecht-rechts' || achse === 'senkrecht-beide';
  const L = hasL ? 62 : 14, R = hasR ? 62 : 14, T = BF_T, B = BF_B, pxH = S.pxStunde, pxM = pxH / 60;
  const von = S.von, bis = Math.max(S.bis, von + 60), kmMin = st.length ? st[0].km : 0;
  const xOf = {}; st.forEach((s, i) => { xOf[s.id] = L + 50 + (S.massstab === 'gleich' ? i * 96 : (s.km - kmMin) * S.pxKm); });
  const xs = Object.values(xOf), W = (xs.length ? Math.max(...xs) : L) + 50 + R, H = T + (bis - von) * pxM + B;
  const y = (t) => T + (t - von) * pxM;
  const minGap = st.length > 1 ? Math.min(...st.slice(1).map((s, i) => xOf[s.id] - xOf[st[i].id])) : 999, rot = minGap < 84;
  let grid = '', axL = '', axR = '', head = '';
  for (let t = Math.ceil(von / 5) * 5; t <= bis; t += 5) {
    const hour = t % 60 === 0, ten = t % 10 === 0;
    if ((!hour && !ten && pxH < 300) || (!hour && ten && pxH < 90)) continue;
    grid += `<line x1="${L}" y1="${f1(y(t))}" x2="${f1(W - R)}" y2="${f1(y(t))}" stroke="${hour ? '#666' : ten ? '#c9ced4' : '#e6e9ec'}" stroke-width="${hour ? 1 : 0.7}"/>`;
    const lab = hour ? { txt: `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:00`, size: 11, w: 700, fill: '#222' } : ten && pxH >= 240 ? { txt: `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, size: 8, w: 400, fill: '#888' } : null;
    if (lab) { const mk = (x, a) => `<text x="${x}" y="${f1(y(t) + 3.5)}" font-size="${lab.size}" font-weight="${lab.w}" text-anchor="${a}" fill="${lab.fill}">${lab.txt}</text>`; axL += mk(L - 8, 'end'); axR += mk(W - R + 8, 'start'); }
  }
  // Betriebsstellen: senkrechte Linien, Namen im Kopf
  let cols = '';
  for (const s of st) {
    const x = xOf[s.id];
    cols += `<line x1="${f1(x)}" y1="${T}" x2="${f1(x)}" y2="${f1(H - B)}" stroke="#222" stroke-width="${s.gleise >= 2 ? 1.7 : 0.9}"/>`;
    head += rot ? `<text transform="translate(${f1(x)} ${T - 22}) rotate(-50)" font-size="11" font-weight="600" fill="#111">${esc(s.name)}</text>` : `<text x="${f1(x)}" y="${T - 24}" font-size="11" font-weight="600" text-anchor="middle" fill="#111">${esc(s.name)}</text>`;
    head += `<text x="${f1(x)}" y="${T - 12}" font-size="8" text-anchor="middle" fill="#777">km ${String(s.km).replace('.', ',')}</text><text x="${f1(x)}" y="${T - 3}" font-size="7.5" text-anchor="middle" fill="#999">${s.gleise} Gl.</text>`;
  }
  for (const b of blocksOf(fp)) {
    const x = blockPos(st, xOf, b.km); if (x == null) continue;
    cols += `<line x1="${f1(x)}" y1="${T}" x2="${f1(x)}" y2="${f1(H - B)}" stroke="#8a95a0" stroke-width="0.6" stroke-dasharray="2 4"/>`;
    head += `<text transform="translate(${f1(x)} ${T - 3}) rotate(-90)" font-size="7" fill="#8a95a0">Bk ${esc(b.name)}</text>`;
  }
  // Züge
  const typ = (z) => S.typen[z.typ] || { color: '#333' };
  let trains = '', marks = '', sel = '';
  for (const z of fp.trains) {
    const pts = []; for (const t of z.times) { if (xOf[t.st] == null) continue; pts.push([xOf[t.st], y(t.an)]); if (t.ab !== t.an) pts.push([xOf[t.st], y(t.ab)]); }
    if (pts.length < 2) continue;
    const d = pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' '), c = typ(z).color, isSel = z.id === o.sel;
    trains += `<polyline points="${d}" fill="none" stroke="${c}" stroke-width="${isSel ? 3.4 : 1.4}" ${typ(z).dash ? 'stroke-dasharray="6 3"' : ''} stroke-linejoin="round" ${o.sel && !isSel ? 'opacity=".45"' : ''}/>`;
    if (ui) trains += `<polyline class="zhit" data-z="${z.id}" points="${d}" fill="none" stroke="transparent" stroke-width="9" style="cursor:pointer"><title>${esc(z.name)} · ${fmtT(z.times[0].ab)} → ${fmtT(z.times[z.times.length - 1].an)}</title></polyline>`;
    if (o.labels !== false && pxH >= 110) {
      const i = pts.findIndex((p, k) => k && Math.abs(p[0] - pts[k - 1][0]) > 1);
      if (i > 0) { const p0 = pts[i - 1], a = pts[i], ang = Math.atan2(a[1] - p0[1], a[0] - p0[0]) * 180 / Math.PI, rt = ang > 90 || ang < -90 ? ang + 180 : ang;
        trains += `<text transform="translate(${f1(p0[0] + (a[0] - p0[0]) * 0.2)} ${f1(p0[1] + (a[1] - p0[1]) * 0.2)}) rotate(${f1(rt)})" dy="-3" font-size="7.5" fill="${c}" ${isSel ? 'font-weight="700"' : ''} opacity="${o.sel && !isSel ? 0.5 : 1}">${esc(z.name)}</text>`; }
    }
    if (isSel) for (const t of z.times) {
      if (xOf[t.st] == null) continue;
      sel += `<circle cx="${f1(xOf[t.st])}" cy="${f1(y(t.an))}" r="2.6" fill="${c}"/>` + (t.halt ? `<text x="${f1(xOf[t.st] + 5)}" y="${f1(y(t.an) + 3)}" font-size="8" fill="#111" paint-order="stroke" stroke="#fff" stroke-width="2.4">${fmtT(t.an)}${t.ab > t.an ? '–' + fmtT(t.ab) : ''}</text>` : '');
    }
  }
  (o.conflicts || []).forEach((c, i) => {
    if (xOf[c.st] == null || c.t == null) return;
    marks += `<g class="fmk" data-c="${i}"><circle cx="${f1(xOf[c.st])}" cy="${f1(y(c.t))}" r="7" fill="#d93025" fill-opacity=".85" stroke="#fff" stroke-width="1.2"/><text x="${f1(xOf[c.st])}" y="${f1(y(c.t) + 3.5)}" font-size="10" font-weight="700" text-anchor="middle" fill="#fff">!</text><title>${esc(c.msg)}</title></g>`;
  });
  const sticky = `<g class="bf-sy"><rect x="0" y="0" width="${f1(W)}" height="${T}" fill="#fff"/>${head}<line x1="0" y1="${T}" x2="${f1(W)}" y2="${T}" stroke="#222" stroke-width="1"/></g>`
    + (hasL ? `<g class="bf-sx" data-side="l"><rect x="0" y="0" width="${L}" height="${f1(H)}" fill="#fff"/><line x1="${L}" y1="${T}" x2="${L}" y2="${f1(H)}" stroke="#222"/>${axL}<text x="${L - 8}" y="${T - 8}" font-size="8" text-anchor="end" fill="#777">Uhrzeit</text></g>` : '')
    + (hasR ? `<g class="bf-sx" data-side="r" data-x="${f1(W - R)}"><g transform="translate(${f1(W - R)} 0)"><rect x="0" y="0" width="${R}" height="${f1(H)}" fill="#fff"/><line x1="0" y1="${T}" x2="0" y2="${f1(H)}" stroke="#222"/></g>${axR}<text x="${f1(W - R + 8)}" y="${T - 8}" font-size="8" fill="#777">Uhrzeit</text></g>` : '');
  const inner = `<defs><clipPath id="bf-clip"><rect x="${L}" y="${T}" width="${f1(W - L - R)}" height="${f1(H - T - B)}"/></clipPath></defs><rect width="${f1(W)}" height="${f1(H)}" fill="#fff"/>${grid}${cols}<g clip-path="url(#bf-clip)">${trains}${sel}</g>${marks}${sticky}`;
  return { svg: inner, w: W, h: H, vertical: true, T, L, R };
}

export const renderBild = (fp, o = {}) => (fp.settings.achse === 'waagerecht' ? renderBildH(fp, o) : renderBildV(fp, o));

export const bildSvg = (fp, o = {}) => { const r = renderBild(fp, { ...o, ui: false }); return `<svg xmlns="http://www.w3.org/2000/svg" width="${f1(r.w)}" height="${f1(r.h)}" viewBox="0 0 ${f1(r.w)} ${f1(r.h)}" font-family="Arial, Helvetica, sans-serif">${r.svg}</svg>`; };

/** A3-Blatt (Hoch- oder Querformat, je nach Bild) mit Plankopf und Legende. Zeitachse wird so skaliert, dass die Schrift lesbar bleibt (~3 mm). */
export function bildSheet(fp, meta = {}, o = {}) {
  const s0 = 0.28, m = 10, ml = 20, tb = 34, leg = 9, hours = Math.max(1, (fp.settings.bis - fp.settings.von) / 60), vertical = fp.settings.achse !== 'waagerecht';
  const probe = renderBild(fp, { ...o, ui: false }), portrait = vertical ? probe.h > probe.w : probe.h > probe.w * 1.3;
  const Wm = portrait ? 297 : 420, Hm = portrait ? 420 : 297, aw = Wm - ml - m - 4, ah = Hm - 2 * m - tb - leg - 8;
  const fp2 = { ...fp, settings: { ...fp.settings } };
  if (vertical) fp2.settings.pxStunde = Math.max(30, Math.min(fp.settings.pxStunde, (ah / s0 - BF_T - BF_B) / hours));
  else fp2.settings.pxStunde = Math.max(30, Math.min(fp.settings.pxStunde, (aw / s0 - 130) / hours));
  const r = renderBild(fp2, { ...o, ui: false }), s = Math.min(aw / r.w, ah / r.h), ox = ml + 2 + (aw - r.w * s) / 2, oy = m + 2;
  const used = [...new Set(fp.trains.map((z) => z.typ))], bx = Wm - m - 180, by = Hm - m - tb;
  const cell = (cx, cy, w, h, label, val) => `<rect x="${cx}" y="${cy}" width="${w}" height="${h}" fill="none" stroke="#000" stroke-width=".25"/><text x="${cx + 1.2}" y="${cy + 3}" font-size="2" fill="#555">${esc(label)}</text><text x="${cx + 1.2}" y="${cy + h - 2}" font-size="3.6">${esc(val)}</text>`;
  const legend = used.map((t, i) => `<line x1="${ml + 3 + i * 40}" y1="${by - 3}" x2="${ml + 11 + i * 40}" y2="${by - 3}" stroke="${(fp.settings.typen[t] || {}).color}" stroke-width=".7" ${(fp.settings.typen[t] || {}).dash ? 'stroke-dasharray="1.6 .8"' : ''}/><text x="${ml + 13 + i * 40}" y="${by - 2}" font-size="3">${esc(t)} – ${esc((fp.settings.typen[t] || {}).label || '')}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Wm}mm" height="${Hm}mm" viewBox="0 0 ${Wm} ${Hm}" font-family="Arial, Helvetica, sans-serif"><rect width="${Wm}" height="${Hm}" fill="#fff"/><rect x="${ml}" y="${m}" width="${Wm - ml - m}" height="${Hm - 2 * m}" fill="none" stroke="#000" stroke-width=".7"/><g transform="translate(${f1(ox)} ${oy}) scale(${s})">${r.svg}</g>${legend}<g>${cell(bx, by, 110, 17, 'Bezeichnung', meta.title || 'Bildfahrplan')}${cell(bx + 110, by, 70, 17, 'Plan-Nr.', meta.planNo || '')}${cell(bx, by + 17, 60, 17, 'Bearbeiter', meta.author || '')}${cell(bx + 60, by + 17, 30, 17, 'Datum', meta.date || '')}${cell(bx + 90, by + 17, 50, 17, 'Zeitraum', `${fmtT(fp.settings.von)}–${fmtT(fp.settings.bis)}`)}${cell(bx + 140, by + 17, 40, 17, 'Blatt', 'Bildfahrplan')}</g></svg>`;
}

/** Fahrplantabelle. orte = 'oben': Betriebsstellen im Tabellenkopf, je Zug eine Zeile (Zeiten laufen von oben nach unten); 'links': Betriebsstellen als Zeilen, je Zug eine Spalte. */
export function tableHtml(fp, trainIds, orte = fp.settings.tabelleOrte || 'oben') {
  const zs = (trainIds ? fp.trains.filter((z) => trainIds.includes(z.id)) : fp.trains), st = sortedStations(fp);
  if (!zs.length) return '<p class="note">Keine Züge.</p>';
  const cell = (z, s) => { const t = z.times.find((q) => q.st === s.id); return `<td>${t ? (t.ab > t.an ? `${fmtT(t.an)}<br>${fmtT(t.ab)}` : t.halt ? fmtT(t.an) : `<span class="pass">${fmtT(t.an)}</span>`) : ''}</td>`; };
  const color = (z) => (fp.settings.typen[z.typ] || {}).color;
  if (orte === 'links') return `<table class="fpt"><thead><tr><th>Betriebsstelle</th>${zs.map((z) => `<th style="color:${color(z)}">${esc(z.name)}</th>`).join('')}</tr></thead><tbody>${st.map((s) => `<tr><th>${esc(s.name)}<small> ${String(s.km).replace('.', ',')}</small></th>${zs.map((z) => cell(z, s)).join('')}</tr>`).join('')}</tbody></table>`;
  return `<table class="fpt"><thead><tr><th>Zug</th><th>Abfahrt</th>${st.map((s) => `<th>${esc(s.name)}<br><small>km ${String(s.km).replace('.', ',')}</small></th>`).join('')}</tr></thead><tbody>${zs.map((z) => `<tr><th style="color:${color(z)}">${esc(z.name)}</th><th>${fmtT(z.times[0].ab)}</th>${st.map((s) => cell(z, s)).join('')}</tr>`).join('')}</tbody></table>`;
}
