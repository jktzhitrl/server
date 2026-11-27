// Regelwerks-Prüfung. Jede Regel ist eine eigenständige Funktion (plan, ctx) → push(issue).
// ACHTUNG: Schwellenwerte stehen in plan.settings.rules und sind Platzhalter, keine normative Aussage.
import { segmentDistance, dist } from './geometry.js';
import { buildIndex, computeKm, edgeGeom, linksOf, portPos, key, portsOf, SIGNAL_KINDS } from './model.js';

const label = (n) => n.props.name || n.id;

function ruleOpenEnds(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (n.kind !== 'point' || n.props.anschluss) continue;
    const used = portsOf(n).filter((p) => c.idx.portEdge.has(n.id + ':' + p)).length;
    if (used < 2) c.add('R01', 'warn', `Gleisende ${label(n)} ohne Prellbock/Anschluss (ggf. „Streckenanschluss“ setzen).`, [n.id]);
  }
}
function ruleSwitchPorts(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (n.kind !== 'switch' && n.kind !== 'crossing') continue;
    const miss = portsOf(n).filter((p) => !c.idx.portEdge.has(n.id + ':' + p));
    if (miss.length) c.add('R02', 'error', `${n.kind === 'switch' ? 'Weiche' : 'Kreuzung'} ${label(n)}: Schenkel nicht angeschlossen (${miss.join(', ')}).`, [n.id]);
  }
}
function ruleGegenbogen(plan, c) {
  const min = plan.settings.rules.minZw;
  for (const e of Object.values(plan.edges)) {
    const A = plan.nodes[e.a.n], Bn = plan.nodes[e.b.n];
    if (A.kind === 'switch' && Bn.kind === 'switch' && e.a.p === 'branch' && e.b.p === 'branch') {
      const l = edgeGeom(plan, e).lenM;
      if (l < min) c.add('R03', 'warn', `Gegenbogen ${label(A)}/${label(Bn)} ohne ausreichende Zwischengerade (${l.toFixed(1)} m < ${min} m).`, [e.id, A.id, Bn.id]);
    }
  }
}
// längster freier Auslauf ab Position t in Richtung dir (Weichen: beide Wege prüfen)
function runout(plan, idx, e, t, dir, limit, depth = 0) {
  const g = edgeGeom(plan, e);
  const ahead = (idx.objs.get(e.id) || []).filter((o) => o.type === 'signal' && o.dir === dir && SIGNAL_KINDS[o.kind]?.blocks && (dir > 0 ? o.t > t + 1e-6 : o.t < t - 1e-6));
  if (ahead.length) return Math.min(...ahead.map((o) => Math.abs(o.t - t))) * g.lenM;
  const rem = (dir > 0 ? 1 - t : t) * g.lenM;
  if (rem >= limit || depth > 12) return rem;
  const end = dir > 0 ? e.b : e.a, node = plan.nodes[end.n];
  let best = 0;
  for (const p2 of linksOf(node, end.p)) {
    const ne = idx.portEdge.get(end.n + ':' + p2); if (!ne || ne === e) continue;
    const internal = dist(portPos(node, end.p), portPos(node, p2)) * plan.settings.mPerUnit;
    const d2 = key(ne.a) === end.n + ':' + p2 ? 1 : -1;
    best = Math.max(best, internal + runout(plan, idx, ne, d2 > 0 ? 0 : 1, d2, limit - rem - internal, depth + 1));
  }
  return rem + best;
}
function ruleDWeg(plan, c) {
  const need = plan.settings.rules.dWeg;
  for (const o of Object.values(plan.objects)) {
    if (o.type !== 'signal' || o.kind !== 'Hp') continue;
    const e = plan.edges[o.edge], r = runout(plan, c.idx, e, o.t, o.dir, need);
    if (r < need) c.add('R04', 'warn', `Hauptsignal ${o.props.name || o.id}: Durchrutschweg ${r.toFixed(0)} m < ${need} m (bis Gleisende/nächstes Signal).`, [o.id]);
  }
}
function ruleFlank(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (n.kind !== 'switch') continue;
    const st = c.idx.portEdge.get(n.id + ':stem'), sr = c.idx.portEdge.get(n.id + ':straight'), br = c.idx.portEdge.get(n.id + ':branch');
    if (!st || !sr || !br) continue;
    if (st.props.trackClass === 'haupt' && sr.props.trackClass === 'haupt' && br.props.trackClass === 'neben') {
      const protectedBy = (c.idx.objs.get(br.id) || []).some((o) => SIGNAL_KINDS[o.kind]?.protects);
      if (!protectedBy) c.add('R05', 'warn', `Weiche ${label(n)}: Einmündung in Hauptgleis ohne Flankenschutz-Einrichtung (Signal/Gleissperre) im Zweiggleis.`, [n.id, br.id]);
    }
  }
}
function ruleSpacing(plan, c) {
  const min = plan.settings.rules.minGap, m = plan.settings.mPerUnit;
  const es = Object.values(plan.edges).map((e) => ({ e, g: edgeGeom(plan, e) }));
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const A = es[i], Bn = es[j];
    if (A.e.a.n === Bn.e.a.n || A.e.a.n === Bn.e.b.n || A.e.b.n === Bn.e.a.n || A.e.b.n === Bn.e.b.n) continue;
    const d = segmentDistance(A.g.a, A.g.b, Bn.g.a, Bn.g.b) * m;
    if (d < min) c.add('R06', 'warn', `Gleisabstand ${d.toFixed(1)} m < ${min} m zwischen ${A.e.props.name || A.e.id} und ${Bn.e.props.name || Bn.e.id}.`, [A.e.id, Bn.e.id]);
  }
}
function ruleRadius(plan, c) {
  const r = plan.settings.rules;
  for (const e of Object.values(plan.edges)) {
    const R = parseFloat(e.props.radius); if (!(R > 0)) continue;
    const min = e.props.trackClass === 'haupt' ? r.minRadiusHaupt : r.minRadiusNeben;
    if (R < min) c.add('R07', 'error', `Gleis ${e.props.name || e.id}: Radius ${R} m < Mindestradius ${min} m.`, [e.id]);
  }
}
function ruleDuplicates(plan, c) {
  const seen = new Map();
  const check = (list, what) => {
    seen.clear();
    for (const it of list) { const nm = it.props.name; if (!nm) continue; (seen.get(nm) || seen.set(nm, []).get(nm)).push(it.id); }
    for (const [nm, ids] of seen) if (ids.length > 1) c.add('R08', 'warn', `${what} „${nm}“ ist mehrfach vergeben.`, ids);
  };
  check(Object.values(plan.nodes).filter((n) => n.kind === 'switch' || n.kind === 'crossing'), 'Weichennummer');
  check(Object.values(plan.objects).filter((o) => o.type === 'signal'), 'Signalname');
}

// Ril 819.9001: Weichen/Kreuzungen/Gleissperren und Gleise nur mit arabischen Ziffern, höchstens dreistellig, ohne führende Nullen; Elementname ≤ 6 Zeichen.
function ruleNaming(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if ((n.kind === 'switch' || n.kind === 'crossing') && n.props.name && !/^[1-9]\d{0,2}$/.test(n.props.name)) c.add('R09', 'warn', `Weichen-/Kreuzungsnummer „${n.props.name}“: nur Ziffern, höchstens dreistellig, ohne führende Null (Ril 819.9001 Abschn. 3).`, [n.id]);
  }
  for (const o of Object.values(plan.objects)) {
    if (o.type === 'signal' && o.kind === 'Gs' && o.props.name && !/^(BG)?[1-9]\d{0,2}$/.test(o.props.name)) c.add('R09', 'warn', `Gleissperre „${o.props.name}“: nur Ziffern, höchstens dreistellig (Ril 819.9001 Abschn. 3).`, [o.id]);
    if (o.type === 'signal' && (o.props.name || '').length > 6) c.add('R09', 'warn', `Signalname „${o.props.name}“ länger als 6 Zeichen (Ril 819.9001 Abschn. 1 (4)).`, [o.id]);
  }
  const bad = new Set();
  for (const e of Object.values(plan.edges)) if (e.props.name && !/^\(?[1-9]\d{0,2}\)?$/.test(e.props.name) && !bad.has(e.props.name)) { bad.add(e.props.name); c.add('R09', 'warn', `Gleisnummer „${e.props.name}“: nur Ziffern, höchstens dreistellig, keine Zusätze (Ril 819.9001 Abschn. 2).`, [e.id]); }
}

export const RULES = [ruleOpenEnds, ruleSwitchPorts, ruleGegenbogen, ruleDWeg, ruleFlank, ruleSpacing, ruleRadius, ruleDuplicates, ruleNaming];

export function validate(plan) {
  const idx = buildIndex(plan), issues = [];
  const ctx = { idx, add: (rule, sev, msg, targets) => issues.push({ rule, sev, msg, targets }) };
  for (const r of RULES) r(plan, ctx);
  return { issues, idx, km: computeKm(plan, idx) };
}
