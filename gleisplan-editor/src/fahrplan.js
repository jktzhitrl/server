// Fahrplan-Kern: Betriebsstellen, Linien, automatische Zugerzeugung, Konfliktprüfung. Rein, ohne DOM.
// Zeiten sind Minuten seit 0:00 (Vielfache von 0,5). Richtung +1 = steigende Kilometrierung.
import { portsOf, key, edgeGeom, nodeKm } from './model.js';

export const ZUGTYPEN = {
  IC: { label: 'Intercity', vmax: 200, color: '#6a1b9a', haltzeit: 2 },
  RE: { label: 'Regionalexpress', vmax: 160, color: '#c62828', haltzeit: 2 },
  RB: { label: 'Regionalbahn', vmax: 120, color: '#1565c0', haltzeit: 1 },
  S:  { label: 'S-Bahn', vmax: 100, color: '#2e7d32', haltzeit: 1 },
  Gz: { label: 'Güterzug', vmax: 100, color: '#546e7a', haltzeit: 0, dash: true },
};
export const newFahrplan = () => ({
  seq: 0, stations: [], lines: [], trains: [], sections: {},
  settings: { achse: 'senkrecht-links', tabelleOrte: 'oben', streckeVmax: 120, von: 300, bis: 1260, mindestFolge: 3, zuschlagHalt: 1, regelzuschlag: 3, massstab: 'km', pxStunde: 170, pxKm: 8, typen: JSON.parse(JSON.stringify(ZUGTYPEN)) },
});
export function normalizeFahrplan(f) {
  const d = newFahrplan(); if (!f) return d;
  return { ...d, ...f, settings: { ...d.settings, ...f.settings, typen: { ...d.settings.typen, ...(f.settings && f.settings.typen) } }, stations: f.stations || [], lines: f.lines || [], trains: f.trains || [], sections: f.sections || {} };
}
const fid = (fp, p) => `${p}${++fp.seq}`;

// ---------- Zeit ----------
export const roundHalf = (m) => Math.round(m * 2) / 2;
export const ceilHalf = (m) => Math.ceil(m * 2 - 1e-9) / 2;
export function fmtT(m) {
  if (m == null || !Number.isFinite(m)) return '';
  const t = Math.round(m * 2) / 2, h = Math.floor(t / 60), mm = Math.floor(t % 60), half = t % 1 ? '½' : '';
  return `${String(h % 24).padStart(2, '0')}:${String(mm).padStart(2, '0')}${half}${h >= 24 ? '⁺' : ''}`;
}
export function parseT(s) {
  const m = /^\s*(\d{1,2})[:.]?(\d{2})\s*(½|,5|\.5)?\s*$/.exec(String(s)); if (!m) return null;
  const h = +m[1], mi = +m[2]; if (mi > 59 || h > 47) return null;
  return h * 60 + mi + (m[3] ? 0.5 : 0);
}

// ---------- Betriebsstellen / Abschnitte ----------
export const sortedStations = (fp) => [...fp.stations].sort((a, b) => a.km - b.km);
export const sectionKey = (a, b) => `${a}|${b}`;
export const getSection = (fp, a, b) => fp.sections[sectionKey(a, b)] || { gleise: 1 };
/** Gleiszahl (1/2) für alle Abschnitte zwischen zwei Betriebsstellen setzen (Nebenbahn eingleisig, Hauptbahn zweigleisig, auch etappenweise). */
export function setSectionRange(fp, fromId, toId, gleise) {
  const st = sortedStations(fp), a = st.findIndex((s) => s.id === fromId), b = st.findIndex((s) => s.id === toId); if (a < 0 || b < 0) return 0;
  const lo = Math.min(a, b), hi = Math.max(a, b); let n = 0;
  for (let i = lo; i < hi; i++) { const k = sectionKey(st[i].id, st[i + 1].id); (fp.sections[k] ||= { gleise: 1 }).gleise = gleise >= 2 ? 2 : 1; n++; }
  return n;
}
export function addStation(fp, { name, km, gleise = 2, kuerzel = '' }) { const s = { id: fid(fp, 's'), name, km: +km, gleise: +gleise, kuerzel }; fp.stations.push(s); return s; }
export function removeStation(fp, id) {
  fp.stations = fp.stations.filter((s) => s.id !== id);
  for (const l of fp.lines) l.halte = l.halte.filter((h) => h !== id);
  for (const k of Object.keys(fp.sections)) if (k.split('|').includes(id)) delete fp.sections[k];
}
export function addLine(fp, props = {}) {
  const l = { id: fid(fp, 'l'), name: 'Linie', typ: 'RB', halte: [], takt: 60, erste: 360, letzte: 1200, versatz: 30, richtung: 'beide', nummer: 1000 + fp.lines.length * 100, haltzeit: null, ...props };
  fp.lines.push(l); return l;
}

/** Kilometerabschnitte mit Höchstgeschwindigkeit aus dem Gleisplan (Gleise mit v_max und berechneter Kilometrierung). */
export function planVmaxRanges(plan, km) {
  const out = [];
  for (const e of Object.values(plan.edges)) {
    const v = parseFloat(e.props.vmax); if (!(v > 0)) continue;
    const a = km.get(key(e.a)), b = km.get(key(e.b)); if (a == null || b == null) continue;
    out.push({ k0: Math.min(a, b), k1: Math.max(a, b), v });
  }
  return out;
}
/** Blocksignale (Hp mit props.block) auf freier Strecke → [{ km, name }] aufsteigend, gleiche km (Gegenrichtung) werden zu einer Blockstelle. */
export function blockstellenFromPlan(plan, km) {
  const out = new Map();
  for (const o of Object.values(plan.objects)) {
    if (o.type !== 'signal' || !o.props.block) continue;
    const e = plan.edges[o.edge]; if (!e) continue;
    const a = km.get(key(e.a)), b = km.get(key(e.b)); if (a == null || b == null) continue;
    const k = Math.round((a + (b - a) * o.t) * 100) / 100, cur = out.get(k);
    out.set(k, { km: k, name: cur ? [cur.name, o.props.name].filter(Boolean).join('/') : o.props.name || '' });
  }
  return [...out.values()].sort((x, y) => x.km - y.km);
}
export function segmentVmax(fp, ranges, a, b, typVmax) {
  const k0 = Math.min(a.km, b.km), k1 = Math.max(a.km, b.km);
  let v = typVmax;
  if (fp.settings.streckeVmax > 0) v = Math.min(v, fp.settings.streckeVmax);   // Streckengeschwindigkeit der ganzen Strecke
  const sec = fp.sections[sectionKey(...(a.km <= b.km ? [a.id, b.id] : [b.id, a.id]))];
  if (sec?.vmax > 0) v = Math.min(v, sec.vmax);
  for (const r of ranges || []) if (r.k0 < k1 && r.k1 > k0) v = Math.min(v, r.v);
  return v;
}

/** Betriebsstellen aus Textelementen des Gleisplans: Name = erste Zeile, km = Eingabe oder aus der Kilometrierung des nächsten Knotens, Gleise = Anzahl Gleisnummern im Bereich. */
export function stationsFromPlan(plan, km) {
  const m = plan.settings.mPerUnit / 1000, up = plan.settings.kmUp || 1;
  const anchors = Object.values(plan.nodes).filter((n) => n.kind !== 'label' && portsOf(n).length && km.get(n.id + ':' + portsOf(n)[0]) != null);
  const out = [];
  for (const n of Object.values(plan.nodes)) {
    if (n.kind !== 'label') continue;
    const name = String(n.props.text || '').split('\n')[0].trim(); if (!name) continue;
    let k = parseFloat(n.props.km);
    if (!Number.isFinite(k) && anchors.length) {
      const a = anchors.reduce((best, c) => (Math.abs(c.x - n.x) < Math.abs(best.x - n.x) ? c : best));
      k = km.get(a.id + ':' + portsOf(a)[0]) + (n.x - a.x) * m * up;
    }
    if (!Number.isFinite(k)) continue;
    const names = new Set();
    for (const e of Object.values(plan.edges)) { const g = edgeGeom(plan, e); if (Math.max(g.a[0], g.b[0]) >= n.x - 100 && Math.min(g.a[0], g.b[0]) <= n.x + 100) names.add(e.props.name || e.id); }
    out.push({ name, km: Math.round(k * 1000) / 1000, gleise: Math.max(1, names.size) });
  }
  return out;
}
export function mergeStations(fp, found) {
  let added = 0, updated = 0;
  for (const f of found) {
    const ex = fp.stations.find((s) => s.name === f.name);
    if (ex) { ex.km = f.km; ex.gleise = f.gleise; updated++; } else { addStation(fp, f); added++; }
  }
  return { added, updated };
}

// ---------- Schnelleingabe ----------
/** Orte aus Text: je Zeile „Name; km; Halt (ja/nein)“ (Trennzeichen ; oder Tab, bei Bedarf auch Leerzeichen). */
export function stationsFromText(text) {
  const out = [], num = (x) => parseFloat(String(x).replace(',', '.'));
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    let name, km, h;
    if (/[;\t]/.test(line)) { const p = line.split(/[;\t]/).map((x) => x.trim()); name = p[0]; km = num(p[1]); h = p[2]; }
    else { const m = /^(.*?)[\s]+(-?\d+(?:[.,]\d+)?)\s*(\S*)$/.exec(line); if (!m) continue; name = m[1].trim(); km = num(m[2]); h = m[3]; }
    if (!name || !Number.isFinite(km)) continue;
    out.push({ name, km, halt: !/^(nein|n|durch|-|0|x)$/i.test(h || '') });
  }
  return out.sort((a, b) => a.km - b.km);
}
/** Strecke + Linie in einem Schritt: Orte mit Kilometer, Streckengeschwindigkeit, Linie (Zugart, Takt, Zeiten, Mindesthalt). */
export function quickSetup(fp, o) {
  const found = stationsFromText(o.orte);
  if (found.length < 2) return { error: 'Bitte mindestens zwei Orte mit Kilometer eintragen (eine Zeile je Ort: „Name; km“).' };
  const ids = found.map((f) => { let s = fp.stations.find((q) => q.name === f.name); if (s) s.km = f.km; else s = addStation(fp, { name: f.name, km: f.km, gleise: o.gleise || 2 }); return s.id; });
  if (o.streckeVmax > 0) fp.settings.streckeVmax = o.streckeVmax;
  const sorted = ids.map((id) => fp.stations.find((s) => s.id === id)).sort((a, b) => a.km - b.km);   // Gleise der Strecke (Standard zweigleisig), vorhandene Angaben bleiben
  for (let i = 1; i < sorted.length; i++) { const k = sectionKey(sorted[i - 1].id, sorted[i].id); if (!fp.sections[k]) fp.sections[k] = { gleise: o.streckeGleise || 2 }; }
  const halte = ids.filter((id, i) => found[i].halt || i === 0 || i === found.length - 1), takt = o.takt || 60;
  const line = addLine(fp, { name: o.name || `${o.typ} ${fp.lines.length + 1}`, typ: o.typ || 'RB', halte, takt, erste: o.erste ?? 360, letzte: o.letzte ?? 1200, versatz: o.versatz ?? Math.round(takt / 2), haltzeit: o.haltzeit ?? null, nummer: 1000 + fp.lines.length * 100 });
  return { line, stations: ids.length };
}

// ---------- Zugerzeugung ----------
const lineRoute = (fp, line) => {
  const sel = line.halte.map((id) => fp.stations.find((s) => s.id === id)).filter(Boolean); if (sel.length < 2) return [];
  const lo = Math.min(...sel.map((s) => s.km)), hi = Math.max(...sel.map((s) => s.km));
  return sortedStations(fp).filter((s) => s.km >= lo - 1e-9 && s.km <= hi + 1e-9);
};
/** Mindesthaltezeit an einer Betriebsstelle: Eingabe je Halt > Linie > Zugart. */
const dwell = (fp, line, id) => { const typ = fp.settings.typen[line.typ] || {}; return line.haltezeiten?.[id] ?? line.haltzeit ?? typ.haltzeit ?? 0; };
/** Fahrzeit eines Abschnitts (min): manuell eingegeben oder aus Strecke, Geschwindigkeit, Regel- und Haltezuschlag berechnet. */
export function segTime(fp, line, prev, s, ranges, halts) {
  const S = fp.settings, typ = S.typen[line.typ] || S.typen.RB, d = Math.abs(s.km - prev.km);
  const v = Math.max(20, segmentVmax(fp, ranges, prev, s, typ.vmax)), ov = line.fahrzeiten?.[sectionKey(...(prev.km <= s.km ? [prev.id, s.id] : [s.id, prev.id]))];
  if (ov > 0) return { dt: ov, v, d, auto: false };
  let dt = (d / v) * 60 * (1 + S.regelzuschlag / 100);
  if (halts(prev)) dt += S.zuschlagHalt / 2;
  if (halts(s)) dt += S.zuschlagHalt / 2;
  return { dt: ceilHalf(dt), v, d, auto: true };
}
/** Relative Zeiten (0 = Abfahrt am ersten Halt) entlang route (aufsteigend); reverse = Gegenrichtung. */
function runTimes(fp, line, route, reverse, ranges) {
  const seq = reverse ? [...route].reverse() : route, isHalt = (s) => line.halte.includes(s.id);
  const out = []; let t = 0;
  seq.forEach((s, i) => {
    const halt = isHalt(s);
    if (i === 0) { out.push({ st: s.id, an: 0, ab: 0, halt: true }); return; }
    t += segTime(fp, line, seq[i - 1], s, ranges, isHalt).dt;
    const last = i === seq.length - 1, hz = dwell(fp, line, s.id);
    out.push({ st: s.id, an: t, ab: halt && !last ? t + hz : t, halt: halt || last });
    if (halt && !last) t += hz;
  });
  return out;
}
/** Vorschau der berechneten Fahrzeiten einer Linie (steigende Kilometer). */
export function linePreview(fp, plan, km, line) {
  const ranges = plan && km ? planVmaxRanges(plan, km) : [], route = lineRoute(fp, line), isHalt = (s) => line.halte.includes(s.id), out = [];
  for (let i = 1; i < route.length; i++) { const a = route[i - 1], b = route[i], r = segTime(fp, line, a, b, ranges, isHalt); out.push({ a: a.id, b: b.id, von: a.name, nach: b.name, km: r.d, v: r.v, dt: r.dt, auto: r.auto, key: sectionKey(a.id, b.id), halt: isHalt(b) }); }
  return out;
}
/** Erzeugt alle Züge aus den Linien neu (manuelle Züge ohne lineId bleiben erhalten). */
export function generateTrains(fp, plan, km) {
  const ranges = plan && km ? planVmaxRanges(plan, km) : [];
  fp.trains = fp.trains.filter((z) => !z.lineId);
  for (const line of fp.lines) {
    const route = lineRoute(fp, line); if (!route.length || !(line.takt > 0)) continue;
    const dirs = line.richtung === 'hin' ? [1] : line.richtung === 'rueck' ? [-1] : [1, -1];
    for (const dir of dirs) {
      const rel = runTimes(fp, line, route, dir < 0, ranges), start = line.erste + (dir < 0 ? line.versatz : 0);
      for (let k = 0, t0 = start; t0 <= line.letzte + (dir < 0 ? line.versatz : 0) + 1e-9 && k < 200; k++, t0 += line.takt) {
        fp.trains.push({ id: fid(fp, 'z'), lineId: line.id, typ: line.typ, dir, name: `${line.typ} ${line.nummer + (dir > 0 ? 0 : 1) + 2 * k}`, times: rel.map((r) => ({ ...r, an: roundHalf(t0 + r.an), ab: roundHalf(t0 + r.ab) })) });
      }
    }
  }
  fp.trains.sort((a, b) => a.times[0].ab - b.times[0].ab);
}

/** Einzelzug (ohne Linie), Zeiten später frei editierbar. */
export function addManualTrain(fp, plan, km, { typ = 'RB', dir = 1, start = 480, name, halte } = {}) {
  const ranges = plan && km ? planVmaxRanges(plan, km) : [], line = { halte: halte || fp.stations.map((s) => s.id), typ, haltzeit: null }, route = lineRoute(fp, line);
  if (!route.length) return null;
  const rel = runTimes(fp, line, route, dir < 0, ranges), id = fid(fp, 'z');
  const z = { id, lineId: null, typ, dir, name: name || `${typ} ${9500 + fp.seq}`, times: rel.map((r) => ({ ...r, an: roundHalf(start + r.an), ab: roundHalf(start + r.ab) })) };
  fp.trains.push(z); fp.trains.sort((a, b) => a.times[0].ab - b.times[0].ab); return z;
}

// ---------- Konfliktprüfung ----------
export function checkFahrplan(fp) {
  const S = fp.settings, st = sortedStations(fp), idx = Object.fromEntries(st.map((s, i) => [s.id, i])), out = [], seen = new Set();
  const add = (kind, msg, trains, stId, t) => { const k = kind + trains.slice().sort().join() + (stId || ''); if (seen.has(k)) return; seen.add(k); out.push({ kind, msg, trains, st: stId, t }); };
  const nm = (id) => fp.stations.find((s) => s.id === id)?.name || id, tn = (id) => fp.trains.find((z) => z.id === id)?.name || id;
  // Abschnitte je Zug: zwischen aufeinanderfolgenden Betriebsstellen
  const segs = {};   // key -> [{z, dep, arr, dir}]
  for (const z of fp.trains) for (let i = 1; i < z.times.length; i++) {
    const a = z.times[i - 1], b = z.times[i], lo = idx[a.st] < idx[b.st] ? a.st : b.st, hi = lo === a.st ? b.st : a.st;
    if (idx[lo] == null || idx[hi] == null || Math.abs(idx[a.st] - idx[b.st]) !== 1) continue;
    (segs[sectionKey(lo, hi)] ||= []).push({ z: z.id, dep: a.ab, arr: b.an, dir: z.dir, lo, hi });
  }
  for (const [k, list] of Object.entries(segs)) {
    const [lo, hi] = k.split('|'), gl = (fp.sections[k]?.gleise) || 1;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      if (A.dir !== B.dir) {
        if (gl < 2 && Math.max(A.dep, B.dep) < Math.min(A.arr, B.arr) - 1e-9) add('gegenzug', `Gegenzugfahrt auf eingleisiger Strecke ${nm(lo)}–${nm(hi)}: ${tn(A.z)} und ${tn(B.z)} begegnen sich zwischen den Betriebsstellen.`, [A.z, B.z], lo, Math.max(A.dep, B.dep));
      } else {
        if ((A.dep - B.dep) * (A.arr - B.arr) < -1e-9) add('ueberholung', `Überholung auf freier Strecke ${nm(lo)}–${nm(hi)}: ${tn(A.z)} und ${tn(B.z)} tauschen die Reihenfolge zwischen den Betriebsstellen.`, [A.z, B.z], lo, Math.max(A.dep, B.dep));
        else if (Math.abs(A.dep - B.dep) < S.mindestFolge - 1e-9 || Math.abs(A.arr - B.arr) < S.mindestFolge - 1e-9) add('folge', `Zugfolgezeit < ${S.mindestFolge} min auf ${nm(lo)}–${nm(hi)}: ${tn(A.z)} und ${tn(B.z)}.`, [A.z, B.z], lo, Math.min(A.dep, B.dep));
      }
    }
  }
  // Bahnhofsbelegung: gleichzeitig haltende + durchfahrende Züge gegen Gleiszahl
  for (const s of st) {
    const ev = [];
    for (const z of fp.trains) { const e = z.times.find((x) => x.st === s.id); if (e) ev.push({ z: z.id, an: e.an, ab: e.ab }); }
    for (const e of ev.filter((x) => x.ab > x.an)) {
      const together = ev.filter((o) => o.z === e.z || (o.an < e.ab - 1e-9 && o.ab > e.an + 1e-9) || (o.an === o.ab && o.an > e.an - 1e-9 && o.an < e.ab + 1e-9));
      if (together.length > (s.gleise || 1)) add('belegung', `${nm(s.id)} (${s.gleise || 1} Gleis${(s.gleise || 1) > 1 ? 'e' : ''}): ${together.length} Züge gleichzeitig (${together.map((o) => tn(o.z)).join(', ')}).`, together.map((o) => o.z), s.id, e.an);
    }
  }
  return out;
}

// ---------- Tabellen ----------
export function tableRows(fp, trainIds) {
  const zs = trainIds ? fp.trains.filter((z) => trainIds.includes(z.id)) : fp.trains, rows = [];
  for (const z of zs) for (const t of z.times) rows.push({ Zug: z.name, Betriebsstelle: fp.stations.find((s) => s.id === t.st)?.name || t.st, km: (fp.stations.find((s) => s.id === t.st)?.km ?? '').toString().replace('.', ','), Ankunft: fmtT(t.an), Abfahrt: fmtT(t.ab), Halt: t.halt && t.ab > t.an ? 'ja' : '' });
  return rows;
}

/** Freie Beispielstrecke (nicht an ein Projekt gebunden). */
export function demoFahrplan() {
  const fp = newFahrplan(); fp.settings.streckeVmax = 200; const S = [['Aldorf', 0, 3], ['Bergheim', 8.5, 2], ['Cranach', 17, 1], ['Dornau', 29.5, 2], ['Eschbach', 41, 2], ['Falkenau', 55, 3]].map(([name, km, gleise]) => addStation(fp, { name, km, gleise }));
  const sorted = sortedStations(fp);
  // nur Cranach–Dornau eingleisig: dort treffen sich Gegenzüge → Beispiel für die Konfliktprüfung
  [2, 2, 1, 2, 2].forEach((g, i) => (fp.sections[sectionKey(sorted[i].id, sorted[i + 1].id)] = { gleise: g }));
  const ids = S.map((s) => s.id), at = (...i) => i.map((n) => ids[n]);
  addLine(fp, { name: 'RB 1', typ: 'RB', halte: at(0, 1, 2, 3, 4, 5), takt: 60, erste: 330, letzte: 1230, versatz: 15, nummer: 1000 });
  addLine(fp, { name: 'RE 2', typ: 'RE', halte: at(0, 2, 5), takt: 120, erste: 360, letzte: 1200, versatz: 60, nummer: 2000 });
  addLine(fp, { name: 'IC 3', typ: 'IC', halte: at(0, 5), takt: 120, erste: 435, letzte: 1140, versatz: 0, nummer: 3000 });
  generateTrains(fp); return fp;
}
