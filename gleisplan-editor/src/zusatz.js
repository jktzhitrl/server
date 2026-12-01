// Zusatzanzeiger an Hauptsignalen ableiten (Ril 819.9002 Abschn. 5): Geschwindigkeitsanzeiger Zs 3 (+ Voranzeiger Zs 3v am Vorsignal)
// und Richtungsanzeiger Zs 2 (+ Zs 2v), wenn der Fahrweg über abzweigende Weichen führt. Rein, ohne DOM.
// Die Schwelle (zsRef) und die Auswahlregeln sind Planungs-Platzhalter, keine normative Aussage.
import { buildIndex, linksOf, key, edgeGeom, SIGNAL_KINDS, SWITCH_TYPES } from './model.js';

export const HAUPT = ['Hp', 'Ms'];          // Signale, die einen Geschwindigkeits-/Richtungsanzeiger tragen können
export const VOR = ['Vr', 'Ms'];            // Signale, die als Vorsignal wirken
const DIVERGING = { crossing: [['w2', 'e2']], dkw: [['w1', 'e1'], ['w2', 'e2']] };   // abzweigende Fahrwege der Kreuzungsweichen
const same = (l, a, b) => (l[0] === a && l[1] === b) || (l[0] === b && l[1] === a);
export const vBranchOf = (n) => { const v = parseFloat(n.props.vBranch ?? SWITCH_TYPES[n.props.type]?.vBranch); return v > 0 ? v : null; };
export const zsRef = (plan) => plan.settings.rules?.zsRef ?? 100;

/**
 * Alle Fahrwege ab einem Signal in Fahrtrichtung bis zum nächsten Hauptsignal (blocks) bzw. Gleisende.
 * Liefert [{ div: abzweigend?, v: kleinste Zweiggeschwindigkeit (null = unbekannt), ziel: Kennung des Zielgleises, sw: [Weichen-IDs] }].
 */
export function routesFrom(plan, idx, sig, { maxSw = 8, maxM = 3000 } = {}) {
  const out = [];
  const walk = (e, t, dir, st, depth) => {
    const g = edgeGeom(plan, e);
    const ahead = (idx.objs.get(e.id) || []).filter((o) => o.type === 'signal' && o.id !== sig.id && o.dir === dir && SIGNAL_KINDS[o.kind]?.blocks && (dir > 0 ? o.t > t + 1e-6 : o.t < t - 1e-6));
    if (ahead.length) { out.push({ ...st, ziel: e.id }); return; }
    const end = dir > 0 ? e.b : e.a, node = plan.nodes[end.n], len = st.len + (dir > 0 ? 1 - t : t) * g.lenM;
    if (depth >= maxSw || len > maxM) { out.push({ ...st, ziel: e.id }); return; }
    const nexts = linksOf(node, end.p); if (!nexts.length) { out.push({ ...st, ziel: e.id }); return; }
    let weiter = 0;
    for (const p2 of nexts) {
      const ne = idx.portEdge.get(end.n + ':' + p2); if (!ne || ne === e) continue;
      weiter++;
      let div = st.div, v = st.v, sw = st.sw;
      const isDiv = (node.kind === 'switch' && end.p === 'stem' && p2 === 'branch') || (DIVERGING[node.kind] || []).some((l) => same(l, end.p, p2));
      if (isDiv) { div = true; sw = [...sw, node.id]; const vb = vBranchOf(node); if (vb != null) v = v == null ? vb : Math.min(v, vb); }
      const d2 = key(ne.a) === end.n + ':' + p2 ? 1 : -1;
      walk(ne, d2 > 0 ? 0 : 1, d2, { div, v, sw, len }, depth + 1);
    }
    if (!weiter) out.push({ ...st, ziel: e.id });   // Gleisende (Prellbock/offener Port)
  };
  const e = plan.edges[sig.edge]; if (e) walk(e, sig.t, sig.dir, { div: false, v: null, sw: [], len: 0 }, 0);
  return out;
}

/** Vorsignale (Vr/Ms), die dieses Hauptsignal ankündigen: rückwärts gegen die Fahrtrichtung bis zum ersten Signal (höchstens maxM). */
export function vorsignaleOf(plan, idx, sig, { maxM = 2500 } = {}) {
  const found = new Set();
  const back = (e, t, dir, m, depth) => {   // dir = Fahrtrichtung, Suche läuft entgegen
    const g = edgeGeom(plan, e);
    const behind = (idx.objs.get(e.id) || []).filter((o) => o.type === 'signal' && o.id !== sig.id && o.dir === dir && (dir > 0 ? o.t < t - 1e-6 : o.t > t + 1e-6))
      .sort((a, b) => (dir > 0 ? b.t - a.t : a.t - b.t));
    for (const o of behind) { if (VOR.includes(o.kind)) found.add(o.id); if (SIGNAL_KINDS[o.kind]?.blocks || VOR.includes(o.kind)) return; }
    const rem = (dir > 0 ? t : 1 - t) * g.lenM; if (m + rem > maxM || depth > 10) return;
    const start = dir > 0 ? e.a : e.b, node = plan.nodes[start.n];
    for (const p2 of linksOf(node, start.p)) {
      const pe = idx.portEdge.get(start.n + ':' + p2); if (!pe || pe === e) continue;
      const pd = key(pe.b) === start.n + ':' + p2 ? 1 : -1;   // Fahrtrichtung auf der vorherigen Kante: endet sie am Knoten, ist es +1
      back(pe, pd > 0 ? 1 : 0, pd, m + rem, depth + 1);
    }
  };
  const e = plan.edges[sig.edge]; if (e) back(e, sig.t, sig.dir, 0, 0);
  return [...found].map((id) => plan.objects[id]);
}

const zahlOf = (v) => String(Math.round(v / 10));
const nameOf = (o) => o.props.name || o.id;

/**
 * Vorschläge: [{ sig, slot ('zs'|'zs2'), zs, zahl?, zeichen?, grund }] – nur dort, wo der Anzeiger noch fehlt.
 * Hauptsignal: Zs 3 bei abzweigendem Fahrweg mit v < zsRef, Zs 2 bei ≥ 3 Fahrwegen.
 * Vorsignal vor einem Hauptsignal mit Zs 3 / Zs 2: Zs 3v / Zs 2v.
 */
export function zusatzVorschlaege(plan, idx = buildIndex(plan), { only = null } = {}) {
  const out = [], ref = zsRef(plan), want = new Map();   // want: Signal-ID → { geschw: zahl|null, richtung: bool }
  const take = (o) => { if (!want.has(o.id)) want.set(o.id, {}); return want.get(o.id); };
  const sigs = Object.values(plan.objects).filter((o) => o.type === 'signal');
  for (const o of sigs.filter((s) => HAUPT.includes(s.kind))) {
    const R = routesFrom(plan, idx, o), div = R.filter((r) => r.div), v = div.map((r) => r.v).filter((x) => x != null);
    const ziele = new Set(R.map((r) => r.ziel));
    const w = take(o);
    if (v.length && Math.min(...v) < ref) w.geschw = zahlOf(Math.min(...v));
    if (ziele.size >= 3 && div.length >= 2) w.richtung = true;
  }
  const add = (o, slot, zs, extra, grund) => {
    if (only && !only.has(o.id)) return;
    const cur = o.props.zs, cur2 = o.props.zs2;
    if (cur === zs || cur2 === zs) {   // schon vorhanden: nur fehlende Kennzahl/Kennbuchstaben ergänzen oder falsche Zahl melden
      const which = cur === zs ? '' : '2';
      if (extra.zahl && (o.props['zs' + which + 'zahl'] || '') !== extra.zahl) out.push({ sig: o, slot: 'zs' + which, zs, ...extra, grund: grund + ` – Kennzahl „${o.props['zs' + which + 'zahl'] || ''}“ weicht ab`, korrigiere: true });
      return;
    }
    const free = !cur ? 'zs' : !cur2 ? 'zs2' : null; if (!free) return;   // beide Plätze belegt (z. B. Ersatzsignal): nichts überschreiben
    out.push({ sig: o, slot: free, zs, ...extra, grund });
  };
  for (const [id, w] of want) {
    const o = plan.objects[id]; if (!w.geschw && !w.richtung) continue;
    if (w.geschw) add(o, 'zs', 'geschw', { zahl: w.geschw }, `Hauptsignal ${nameOf(o)}: Fahrweg über abzweigende Weiche mit ${Number(w.geschw) * 10} km/h – Geschwindigkeitsanzeiger Zs 3 („${w.geschw}“)`);
    if (w.richtung) add(o, 'zs', 'richtung', { zeichen: '' }, `Hauptsignal ${nameOf(o)}: mehr als zwei Fahrwege – Richtungsanzeiger Zs 2 (Kennbuchstabe eintragen)`);
    for (const vr of vorsignaleOf(plan, idx, o)) {
      if (w.geschw) add(vr, 'zs', 'geschwvor', { zahl: w.geschw }, `Vorsignal ${nameOf(vr)} vor ${nameOf(o)}: Geschwindigkeits-Voranzeiger Zs 3v („${w.geschw}“)`);
      if (w.richtung) add(vr, 'zs', 'richtungvor', { zeichen: '' }, `Vorsignal ${nameOf(vr)} vor ${nameOf(o)}: Richtungs-Voranzeiger Zs 2v`);
    }
  }
  return out;
}

/** Wendet einen Vorschlag an. */
export function applyZusatz(v) {
  const p = v.sig.props, k = v.slot;
  p[k] = v.zs;
  if (v.zahl != null) p[k + 'zahl'] = v.zahl;
  if (v.zeichen != null && v.zeichen !== '') p[k + 'zeichen'] = v.zeichen;
  if (v.zs === 'geschw' || v.zs === 'geschwvor') p[k + 'licht'] = true;   // Geschwindigkeitsanzeiger sind Lichtsignale (gefüllt)
  return true;
}

/** Ergänzt alle fehlenden Zusatzanzeiger (optional nur an den Signalen in only). Liefert Anzahl. */
export function ergaenzeZusatz(plan, { only = null } = {}) {
  let n = 0;
  for (let i = 0; i < 3; i++) { const vs = zusatzVorschlaege(plan, buildIndex(plan), { only }); if (!vs.length) break; for (const v of vs) { applyZusatz(v); n++; } }   // wiederholen, falls ein Platz erst jetzt frei/belegt ist
  return n;
}
