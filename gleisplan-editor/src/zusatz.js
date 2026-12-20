// Zusatzanzeiger an Hauptsignalen ableiten (Ril 819.9002 Abschn. 5): Geschwindigkeitsanzeiger Zs 3 (+ Voranzeiger Zs 3v am Vorsignal)
// und Richtungsanzeiger Zs 2 (+ Zs 2v), wenn der Fahrweg über abzweigende Weichen führt. Rein, ohne DOM.
// Die Schwelle (zsRef) und die Auswahlregeln sind Planungs-Platzhalter, keine normative Aussage.
import { buildIndex, linksOf, key, edgeGeom, SIGNAL_KINDS, SWITCH_TYPES } from './model.js';
import { istEinfahr } from './autolabel.js';
import { placeObject } from './ops.js';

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
  const out = []; let mm = null; const multi = () => mm || (mm = kantenIndex(plan));
  const walk = (e, t, dir, st, depth) => {
    const g = edgeGeom(plan, e);
    const ahead = (idx.objs.get(e.id) || []).filter((o) => o.type === 'signal' && o.id !== sig.id && o.kind !== 'Ls' && o.dir === dir && SIGNAL_KINDS[o.kind]?.blocks && (dir > 0 ? o.t > t + 1e-6 : o.t < t - 1e-6));
    if (ahead.length) { out.push({ ...st, ziel: e.id }); return; }
    const end = dir > 0 ? e.b : e.a, node = plan.nodes[end.n], len = st.len + (dir > 0 ? 1 - t : t) * g.lenM;
    if (depth >= maxSw || len > maxM) { out.push({ ...st, ziel: e.id }); return; }
    if (node.kind === 'point') {   // Gelenk: mehrere Kanten am selben Port (z. B. Gleis, das nach einem Weichenzweig geradeaus weiterläuft)
      const others = (multi().get(end.n + ':' + end.p) || []).filter((x) => x !== e);
      if (others.length) { for (const ne of others) { const d2 = key(ne.a) === end.n + ':' + end.p ? 1 : -1; walk(ne, d2 > 0 ? 0 : 1, d2, { ...st, len }, depth + 1); } return; }
    }
    const nexts = linksOf(node, end.p); if (!nexts.length) { out.push({ ...st, ziel: e.id }); return; }
    let weiter = 0;
    for (const p2 of nexts) {
      const ne = idx.portEdge.get(end.n + ':' + p2); if (!ne || ne === e) continue;
      weiter++;
      let div = st.div, v = st.v, sw = st.sw;
      const isDiv = (node.kind === 'switch' && ((end.p === 'stem' && p2 === 'branch') || (end.p === 'branch' && p2 === 'stem'))) || (DIVERGING[node.kind] || []).some((l) => same(l, end.p, p2));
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
  const found = new Set(), multi = new Map(); let ende = false;
  for (const e of Object.values(plan.edges)) for (const r of [e.a, e.b]) { const k = key(r); if (!multi.has(k)) multi.set(k, []); multi.get(k).push(e); }
  const back = (e, t, dir, m, depth) => {   // dir = Fahrtrichtung, Suche läuft entgegen
    const g = edgeGeom(plan, e);
    const behind = (idx.objs.get(e.id) || []).filter((o) => o.type === 'signal' && o.id !== sig.id && o.dir === dir && (dir > 0 ? o.t < t - 1e-6 : o.t > t + 1e-6))
      .sort((a, b) => (dir > 0 ? b.t - a.t : a.t - b.t));
    for (const o of behind) { if (VOR.includes(o.kind)) found.add(o.id); if (SIGNAL_KINDS[o.kind]?.blocks || VOR.includes(o.kind)) return; }
    const rem = (dir > 0 ? t : 1 - t) * g.lenM; if (m + rem > maxM || depth > 10) return;
    const start = dir > 0 ? e.a : e.b, node = plan.nodes[start.n];
    // Knoten als Weiche/Kreuzung: über die Verbindungen; Gleisverbinder (Punkt): weiter auf der anderen Kante am gleichen Anschluss
    const prev = node.kind === 'point' ? (multi.get(key(start)) || []).filter((x) => x !== e)
      : linksOf(node, start.p).map((p2) => idx.portEdge.get(start.n + ':' + p2)).filter((x) => x && x !== e);
    if (!prev.length) { ende = true; return; }
    for (const pe of prev) {
      const pk = node.kind === 'point' ? key(start) : null;
      const pd = pk ? (key(pe.b) === pk ? 1 : -1) : (key(pe.b).startsWith(start.n + ':') ? 1 : -1);   // endet die vorherige Kante am Knoten, ist die Fahrtrichtung +1
      back(pe, pd > 0 ? 1 : 0, pd, m + rem, depth + 1);
    }
  };
  const e = plan.edges[sig.edge]; if (e) back(e, sig.t, sig.dir, 0, 0);
  const res = [...found].map((id) => plan.objects[id]); res.ende = ende; return res;
}

/** Einfahrsignale (Hp/Ms mit folgender Weiche), vor denen innerhalb des Bremswegs kein Vorsignal steht (nicht, wenn dort die Strecke endet). */
export function ohneVorsignal(plan, idx = buildIndex(plan), { only = null } = {}) {
  const out = [];
  for (const o of Object.values(plan.objects)) {
    if (o.type !== 'signal' || (only && !only.has(o.id)) || !istEinfahr(plan, idx, o)) continue;
    const v = vorsignaleOf(plan, idx, o); if (!v.length && !v.ende) out.push(o);
  }
  return out;
}

/** Gleisverbinder (Punkt) oder Weiche (Stammweg): die Nachbarkante; atEnd = Ende b der Kante e. Liefert { e, weg: Richtung (±1) auf der Nachbarkante vom Verbinder weg } oder null. */
export function nachbarKante(plan, multi, e, atEnd) {
  const ref = atEnd ? e.b : e.a, node = plan.nodes[ref.n]; if (!node) return null;
  if (node.kind === 'point') {
    const others = (multi.get(key(ref)) || []).filter((x) => x !== e); if (others.length !== 1) return null;
    return { e: others[0], weg: key(others[0].a) === key(ref) ? 1 : -1 };
  }
  if (node.kind === 'switch') {   // über die Weiche auf dem Stammgleis weiter (Wurzel ↔ Stamm), Zweig → Wurzel
    const p2 = linksOf(node, ref.p).sort((a) => (a === 'straight' ? -1 : 1))[0]; if (!p2) return null;
    const ne = (multi.get(node.id + ':' + p2) || []).find((x) => x !== e); if (!ne) return null;
    return { e: ne, weg: key(ne.a) === node.id + ':' + p2 ? 1 : -1 };
  }
  return null;
}
export const kantenIndex = (plan) => { const m = new Map(); for (const e of Object.values(plan.edges)) for (const r of [e.a, e.b]) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(e); } return m; };

/**
 * Setzt vor jedes Einfahrsignal ohne Vorsignal eins in ca. dist m Abstand – über Gleisverbinder hinweg auf die freie Strecke: ein dort
 * stehendes Blocksignal wird zum Mehrabschnittssignal (wirkt als Vorsignal), sonst kommt ein eigenes Vorsignal dazu. Liefert die Anzahl.
 */
export function ergaenzeVorsignale(plan, { only = null, dist = 1000, onPlace = null } = {}) {
  let n = 0;
  for (const o of ohneVorsignal(plan, buildIndex(plan), { only })) {
    const multi = kantenIndex(plan);
    let e = plan.edges[o.edge], dir = o.dir, t0 = o.t, rest = dist, tpos = null; const weg = [];
    for (let hop = 0; hop < 6; hop++) {
      weg.push({ e, dir });
      const L = edgeGeom(plan, e).lenM, avail = (dir > 0 ? t0 : 1 - t0) * L;
      if (avail >= rest + 20) { tpos = dir > 0 ? t0 - rest / L : t0 + rest / L; break; }
      const nb = nachbarKante(plan, multi, e, dir < 0);
      if (!nb) { tpos = dir > 0 ? 0.08 : 0.92; break; }   // Strecke endet vorher: so weit wie möglich zurück
      rest -= avail; e = nb.e; dir = -nb.weg; t0 = dir > 0 ? 1 : 0;
    }
    if (tpos == null) { tpos = dir > 0 ? 0.08 : 0.92; }
    const t = Math.min(0.95, Math.max(0.05, tpos)), L = edgeGeom(plan, e).lenM;
    const near = Object.values(plan.objects).filter((q) => q.type === 'signal' && q.edge === e.id && q.dir === dir && q.kind === 'Hp' && (q.props.block || q.props.ausfahr || q.props.zwischen) && Math.abs(q.t - t) * L < 400)
      .sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    // Lage in einem Weichenbereich (kurze Kante oder nahe einer Weiche)? Dann kein eigenes Vorsignal dort: nahes Hauptsignal wird zum Mehrabschnittssignal
    const imBereich = (ed, tt) => { const A = plan.nodes[ed.a.n], Bn = plan.nodes[ed.b.n], lu = Math.hypot(Bn.x - A.x, Bn.y - A.y), sw = (n) => ['switch', 'dkw', 'crossing'].includes(n.kind); return lu < 110 || (sw(A) && tt * lu < 36) || (sw(Bn) && (1 - tt) * lu < 36); };
    let ersatz = null;
    if (!near && imBereich(e, t)) {
      const cand = [];
      for (const w of weg) for (const q of Object.values(plan.objects)) if (q.type === 'signal' && q.edge === w.e.id && q.dir === w.dir && q.kind === 'Hp' && !q.props.einfahr && q.id !== o.id) cand.push(q);
      ersatz = cand.sort((a, b) => Number(imBereich(plan.edges[a.edge], a.t)) - Number(imBereich(plan.edges[b.edge], b.t)))[0] || null;
    }
    if (ersatz) ersatz.kind = 'Ms';
    else if (near) near.kind = 'Ms';
    else { const v = placeObject(plan, 'signal', e.id, t, o.side || 1, { kind: 'Vr', dir, props: o.props.kz ? { kz: o.props.kz } : {} }); if (onPlace) onPlace(v); }
    n++;
  }
  return n;
}

/** Abstand eines Vorsignals zum nächsten Hauptsignal in Fahrtrichtung [m] (über Gleisverbinder, bis dahin keine Weiche); null, wenn unbekannt. */
export function abstandZumHauptsignal(plan, idx, multi, o) {
  let e = plan.edges[o.edge], dir = o.dir, t0 = o.t, sum = 0;
  for (let hop = 0; hop < 6; hop++) {
    const L = edgeGeom(plan, e).lenM;
    const ahead = (idx.objs.get(e.id) || []).filter((q) => q.type === 'signal' && q !== o && q.dir === dir && ['Hp', 'Ms'].includes(q.kind) && (dir > 0 ? q.t > t0 : q.t < t0)).sort((a, b) => (dir > 0 ? a.t - b.t : b.t - a.t))[0];
    if (ahead) return { m: sum + Math.abs(ahead.t - t0) * L, sig: ahead };
    sum += (dir > 0 ? 1 - t0 : t0) * L;
    const nb = nachbarKante(plan, multi, e, dir > 0); if (!nb) return null;
    e = nb.e; dir = nb.weg; t0 = dir > 0 ? 0 : 1;
  }
  return null;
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
