// Regelwerks-Prüfung. Jede Regel ist eine eigenständige Funktion (plan, ctx) → push(issue).
// ACHTUNG: Schwellenwerte stehen in plan.settings.rules und sind Platzhalter, keine normative Aussage.
import { segmentDistance, dist } from './geometry.js';
import { zusatzVorschlaege, ohneVorsignal, kantenIndex, abstandZumHauptsignal } from './zusatz.js';
import { buildIndex, isTurnout, computeKm, edgeGeom, linksOf, portPos, key, portsOf, SIGNAL_KINDS } from './model.js';

const label = (n) => n.props.name || n.id;

function ruleOpenEnds(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (n.kind !== 'point' || n.props.anschluss) continue;
    const used = portsOf(n).filter((p) => c.idx.portEdge.has(n.id + ':' + p)).length;
    if (Object.values(plan.edges).filter((e) => e.a.n === n.id || e.b.n === n.id).length >= 2) continue;   // Gelenk: zwei Kanten am selben Punkt
    if (used < 2) c.add('R01', 'warn', `Gleisende ${label(n)} ohne Prellbock/Anschluss (ggf. „Streckenanschluss“ setzen).`, [n.id]);
  }
}
function ruleSwitchPorts(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (!isTurnout(n)) continue;
    const miss = portsOf(n).filter((p) => !c.idx.portEdge.has(n.id + ':' + p));
    if (miss.length) c.add('R02', 'error', `${{ switch: 'Weiche', crossing: 'Kreuzungsweiche', dkw: 'Doppelte Kreuzungsweiche' }[n.kind]} ${label(n)}: Schenkel nicht angeschlossen (${miss.join(', ')}).`, [n.id]);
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
    if (r < need) c.add('R04', 'warn', `Hauptsignal ${o.props.name || o.id}: Durchrutschweg ${r.toFixed(0)} m < ${need} m (bis Gleisende/nächstes Signal).`, [o.id], { need, have: r });
  }
}
function ruleFlank(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (n.kind !== 'switch') continue;
    const st = c.idx.portEdge.get(n.id + ':stem'), sr = c.idx.portEdge.get(n.id + ':straight'), br = c.idx.portEdge.get(n.id + ':branch');
    if (!st || !sr || !br) continue;
    if (st.props.trackClass === 'haupt' && sr.props.trackClass === 'haupt' && br.props.trackClass === 'neben') {
      const prot = (e) => (c.idx.objs.get(e.id) || []).some((o) => SIGNAL_KINDS[o.kind]?.protects);
      const far = br.a.n === n.id ? br.b : br.a, fn = plan.nodes[far.n];   // Schutz auch direkt hinter dem Zweiggleis-Ende (kurze Zweige in Bahnhöfen: Signal steht außerhalb der Weiche)
      const weiter = fn.kind === 'point' ? Object.values(plan.edges).filter((e) => e !== br && ((e.a.n === far.n && e.a.p === far.p) || (e.b.n === far.n && e.b.p === far.p)))
        : linksOf(fn, far.p).map((p2) => c.idx.portEdge.get(far.n + ':' + p2)).filter((e) => e && e !== br);
      const protectedBy = prot(br) || (n.props.schutzHinten && weiter.some(prot));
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
    for (const it of list) { const nm = it.props.name; if (!nm) continue; const k = (it.props.kz || '') + '|' + nm; (seen.get(k) || seen.set(k, []).get(k)).push(it.id); }   // eindeutig je Kennzahl (Betriebsstelle)
    for (const [k, ids] of seen) if (ids.length > 1) c.add('R08', 'warn', `${what} „${k.slice(k.indexOf('|') + 1)}“ ist mehrfach vergeben${k[0] === '|' ? '' : ' (Kennzahl ' + k.slice(0, k.indexOf('|')) + ')'}.`, ids);
  };
  check(Object.values(plan.nodes).filter(isTurnout), 'Weichennummer');
  check(Object.values(plan.objects).filter((o) => o.type === 'signal'), 'Signalname');
}

// Ril 819.9001: Weichen/Kreuzungen/Gleissperren und Gleise nur mit arabischen Ziffern, höchstens dreistellig, ohne führende Nullen; Elementname ≤ 6 Zeichen.
function ruleNaming(plan, c) {
  for (const n of Object.values(plan.nodes)) {
    if (isTurnout(n) && n.props.name && !/^[1-9]\d{0,2}$/.test(n.props.name)) c.add('R09', 'warn', `Weichen-/Kreuzungsnummer „${n.props.name}“: nur Ziffern, höchstens dreistellig, ohne führende Null (Ril 819.9001 Abschn. 3).`, [n.id]);
  }
  for (const o of Object.values(plan.objects)) {
    if (o.type === 'signal' && o.kind === 'Gs' && o.props.name && !/^(BG)?[1-9]\d{0,2}$/.test(o.props.name)) c.add('R09', 'warn', `Gleissperre „${o.props.name}“: nur Ziffern, höchstens dreistellig (Ril 819.9001 Abschn. 3).`, [o.id]);
    if (o.type === 'signal' && (o.props.name || '').length > 6) c.add('R09', 'warn', `Signalname „${o.props.name}“ länger als 6 Zeichen (Ril 819.9001 Abschn. 1 (4)).`, [o.id]);
  }
  const bad = new Set();
  for (const e of Object.values(plan.edges)) if (e.props.name && !/^\(?[1-9]\d{0,2}\)?$/.test(e.props.name) && !bad.has(e.props.name)) { bad.add(e.props.name); c.add('R09', 'warn', `Gleisnummer „${e.props.name}“: nur Ziffern, höchstens dreistellig, keine Zusätze (Ril 819.9001 Abschn. 2).`, [e.id]); }
}

// Zusatzanzeiger: Zs 3/Zs 2 am Hauptsignal bei abzweigendem Fahrweg, Zs 3v/Zs 2v am Vorsignal (Ril 819.9002 Abschn. 5)
function ruleZusatz(plan, c) {
  for (const v of zusatzVorschlaege(plan, c.idx)) c.add('R10', 'warn', v.grund + (v.korrigiere ? '.' : ' fehlt.'), [v.sig.id], { zs: v.zs, slot: v.slot, zahl: v.zahl, zeichen: v.zeichen });
}

// Einfahrsignale brauchen ein Vorsignal im Bremsweg davor (auch ein Blocksignal als Mehrabschnittssignal)
function ruleVorsignal(plan, c) {
  for (const o of ohneVorsignal(plan, c.idx)) c.add('R11', 'warn', `Einfahrsignal ${o.props.name || o.id}: kein Vorsignal davor (Vr oder Mehrabschnittssignal im Bremsweg).`, [o.id]);
}

// Vorsignal im verkürzten Regelvorsignalabstand: Ne 2 / Ne 3 vorsehen (Ril 819.9002 Abschn. 7: Darstellung der Nebensignale)
function ruleVerkuerzt(plan, c) {
  const soll = plan.settings.rules?.bremsweg || 0; if (!(soll > 0)) return;   // 0 = Prüfung aus (Handpläne ohne Maßstab); gebaute Pläne setzen 1000 m
  const multi = kantenIndex(plan);
  for (const o of Object.values(plan.objects)) {
    if (o.type !== 'signal' || o.kind !== 'Vr') continue;
    const r = abstandZumHauptsignal(plan, c.idx, multi, o); if (!r) continue;
    if (r.m < soll * 0.9) c.add('R12', 'warn', `Vorsignal ${o.props.name || o.id}: nur ${Math.round(r.m)} m vor ${r.sig.props.name || r.sig.id} (Regelabstand ${soll} m) – verkürzter Abstand, Vorsignaltafel Ne 2 bzw. Vorsignalbaken Ne 3 vorsehen.`, [o.id]);
  }
}

/** Beschreibung und Herkunft der Regeln (für Prüfbericht und Hilfe). */
export const RULE_INFO = {
  R01: { title: 'Gleisende ohne Gleisabschluss', desc: 'Ein Gleis darf nicht offen enden; es braucht einen Gleisabschluss (Prellbock) oder einen markierten Streckenanschluss.', src: 'Planungsregel des Editors' },
  R02: { title: 'Weichen- und Kreuzungsschenkel angeschlossen', desc: 'Alle Schenkel einer Weiche, Kreuzungs- oder Doppelkreuzungsweiche müssen an ein Gleis anschließen.', src: 'Planungsregel des Editors' },
  R03: { title: 'Zwischengerade bei Gegenbogen', desc: 'Zwischen zwei Weichen im Gegenbogen muss eine Mindest-Zwischengerade liegen.', src: 'Schwelle einstellbar (Platzhalter, nicht aus Ril 819.900x)' },
  R04: { title: 'Durchrutschweg hinter Hauptsignalen', desc: 'Hinter einem Hauptsignal muss bis zum Gleisende oder nächsten Signal der Durchrutschweg verfügbar sein.', src: 'Schwelle einstellbar (Platzhalter)' },
  R05: { title: 'Flankenschutz bei Einmündung in Hauptgleise', desc: 'Mündet ein Nebengleis in ein Hauptgleis, braucht das Zweiggleis eine Flankenschutz-Einrichtung (Signal oder Gleissperre).', src: 'Vereinfachte Prüfung (Schutzweichen werden nicht berücksichtigt)' },
  R06: { title: 'Mindestgleisabstand', desc: 'Nicht verbundene Gleise dürfen den Mindestabstand nicht unterschreiten und sich nicht überlagern.', src: 'Schwelle einstellbar (Platzhalter)' },
  R07: { title: 'Mindestradius', desc: 'Der Gleisradius darf den Mindestradius der Gleisklasse nicht unterschreiten.', src: 'Schwelle einstellbar (Platzhalter)' },
  R08: { title: 'Eindeutige Bezeichnungen', desc: 'Weichennummern und Signalnamen dürfen nicht doppelt vergeben sein.', src: 'Ril 819.9001 Abschn. 1 (4)' },
  R12: { title: 'Verkürzter Regelvorsignalabstand', desc: 'Steht ein Vorsignal näher als der Bremsweg vor seinem Hauptsignal, ist der Abstand verkürzt: Vorsignaltafel Ne 2 bzw. Vorsignalbaken Ne 3 sind vorzusehen (im Übersichtsplan nicht dargestellt). Nur Vorsignale, die auf derselben Gleiskante wie ihr Hauptsignal stehen, werden geprüft.', src: 'Ril 819.9002 Abschn. 7 (Ne 2, Ne 3); Bremsweg einstellbar' },
  R11: { title: 'Vorsignal vor Einfahrsignal', desc: 'Vor jedem Einfahrsignal muss im Bremswegabstand ein Vorsignal stehen; das kann ein Blocksignal (Mehrabschnittssignal) sein. Endet die Strecke davor, entfällt es.', src: 'Betriebliche Regel (vereinfacht, Abstand ca. 1000 m, Platzhalter)' },
  R10: { title: 'Zusatzanzeiger an Haupt- und Vorsignalen', desc: 'Führt der Fahrweg eines Hauptsignals über eine abzweigende Weiche (Geschwindigkeit unter der Bezugsgeschwindigkeit) oder zu mehr als zwei Zielen, braucht das Hauptsignal einen Geschwindigkeits- (Zs 3) bzw. Richtungsanzeiger (Zs 2); das zugehörige Vorsignal den Voranzeiger (Zs 3v/Zs 2v).', src: 'Ril 819.9002 Abschn. 5 (Darstellung); Auswahl der Fälle und Schwelle einstellbar (Platzhalter)' },
  R09: { title: 'Bezeichnungsregeln', desc: 'Weichen, Kreuzungen, Gleissperren und Gleise nur mit Ziffern (höchstens dreistellig); Elementname höchstens 6 Zeichen.', src: 'Ril 819.9001 Abschn. 1–3' },
};

export const RULES = [ruleOpenEnds, ruleSwitchPorts, ruleGegenbogen, ruleDWeg, ruleFlank, ruleSpacing, ruleRadius, ruleDuplicates, ruleNaming, ruleZusatz, ruleVorsignal, ruleVerkuerzt];

export function validate(plan) {
  const idx = buildIndex(plan), issues = [];
  const ctx = { idx, add: (rule, sev, msg, targets, data) => issues.push({ rule, sev, msg, targets, data }) };
  for (const r of RULES) r(plan, ctx);
  return { issues, idx, km: computeKm(plan, idx) };
}
