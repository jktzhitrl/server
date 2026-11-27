// Bildfahrplan als SVG (Zeit waagerecht, Strecke/Kilometer senkrecht) + A3-Blatt + Fahrplantabelle. Rein, ohne DOM.
import { sortedStations, fmtT } from './fahrplan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (n) => Math.round(n * 10) / 10;

/** o: { sel (Zug-ID), conflicts, ui (Treffer-Elemente), labels } */
export function renderBild(fp, o = {}) {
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

export const bildSvg = (fp, o = {}) => { const r = renderBild(fp, { ...o, ui: false }); return `<svg xmlns="http://www.w3.org/2000/svg" width="${f1(r.w)}" height="${f1(r.h)}" viewBox="0 0 ${f1(r.w)} ${f1(r.h)}" font-family="Arial, Helvetica, sans-serif">${r.svg}</svg>`; };

/** A3-Blatt (quer) mit Plankopf und Legende der Zugarten. */
export function bildSheet(fp, meta = {}, o = {}) {
  const r = renderBild(fp, { ...o, ui: false }), Wm = 420, Hm = 297, ml = 20, m = 10, tb = 34, leg = 9;
  const aw = Wm - ml - m - 4, ah = Hm - 2 * m - tb - leg - 8, s = Math.min(aw / r.w, ah / r.h), ox = ml + 2 + (aw - r.w * s) / 2, oy = m + 2;
  const used = [...new Set(fp.trains.map((z) => z.typ))], bx = Wm - m - 180, by = Hm - m - tb;
  const cell = (cx, cy, w, h, label, val) => `<rect x="${cx}" y="${cy}" width="${w}" height="${h}" fill="none" stroke="#000" stroke-width=".25"/><text x="${cx + 1.2}" y="${cy + 3}" font-size="2" fill="#555">${esc(label)}</text><text x="${cx + 1.2}" y="${cy + h - 2}" font-size="3.6">${esc(val)}</text>`;
  const legend = used.map((t, i) => `<line x1="${ml + 3 + i * 42}" y1="${by - 3}" x2="${ml + 11 + i * 42}" y2="${by - 3}" stroke="${(fp.settings.typen[t] || {}).color}" stroke-width=".7" ${(fp.settings.typen[t] || {}).dash ? 'stroke-dasharray="1.6 .8"' : ''}/><text x="${ml + 13 + i * 42}" y="${by - 2}" font-size="3">${esc(t)} – ${esc((fp.settings.typen[t] || {}).label || '')}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Wm}mm" height="${Hm}mm" viewBox="0 0 ${Wm} ${Hm}" font-family="Arial, Helvetica, sans-serif"><rect width="${Wm}" height="${Hm}" fill="#fff"/><rect x="${ml}" y="${m}" width="${Wm - ml - m}" height="${Hm - 2 * m}" fill="none" stroke="#000" stroke-width=".7"/><g transform="translate(${f1(ox)} ${oy}) scale(${s})">${r.svg}</g>${legend}<g>${cell(bx, by, 110, 17, 'Bezeichnung', meta.title || 'Bildfahrplan')}${cell(bx + 110, by, 70, 17, 'Plan-Nr.', meta.planNo || '')}${cell(bx, by + 17, 60, 17, 'Bearbeiter', meta.author || '')}${cell(bx + 60, by + 17, 30, 17, 'Datum', meta.date || '')}${cell(bx + 90, by + 17, 50, 17, 'Zeitraum', `${fmtT(fp.settings.von)}–${fmtT(fp.settings.bis)}`)}${cell(bx + 140, by + 17, 40, 17, 'Blatt', 'Bildfahrplan')}</g></svg>`;
}

/** Fahrplantabelle: Zeilen = Betriebsstellen, je Zug eine Spalte (an/ab untereinander). */
export function tableHtml(fp, trainIds) {
  const zs = (trainIds ? fp.trains.filter((z) => trainIds.includes(z.id)) : fp.trains), st = sortedStations(fp);
  if (!zs.length) return '<p class="note">Keine Züge.</p>';
  const rows = (dirSt) => dirSt.map((s) => `<tr><th>${esc(s.name)}<small> ${String(s.km).replace('.', ',')}</small></th>${zs.map((z) => { const t = z.times.find((q) => q.st === s.id); return `<td>${t ? (t.ab > t.an ? `${fmtT(t.an)}<br>${fmtT(t.ab)}` : t.halt ? fmtT(t.an) : `<span class="pass">${fmtT(t.an)}</span>`) : ''}</td>`; }).join('')}</tr>`).join('');
  return `<table class="fpt"><thead><tr><th>Betriebsstelle</th>${zs.map((z) => `<th style="color:${(fp.settings.typen[z.typ] || {}).color}">${esc(z.name)}</th>`).join('')}</tr></thead><tbody>${rows(st)}</tbody></table>`;
}
