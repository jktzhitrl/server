// Automatische Beschriftung nach DB InfraGO Ril 819.9001 (Symbolbezeichnung sicherungstechnischer Pläne). Rein, ohne DOM.
//  - Weichen, Kreuzungen und Gleissperren: gemeinsame, fortlaufende Nummer (nur Ziffern, ≤ 3 Stellen) in Richtung der Kilometrierung (Abschn. 3).
//  - Gleise: nur Ziffern, aufsteigend vom Hauptzugang; ohne Hauptzugang "von rechts nach links" in km-Richtung, d. h. unten = Gleis 1 (Abschn. 2).
//  - Hauptsignale: Einfahrsignale A–E (mit km) bzw. F–K (gegen km); Ausfahrsignale N/P + Gleisnr.; Zwischensignale ZR/ZU + Gleisnr.;
//    Blocksignale ungerade (mit km) / gerade (gegen km) (Abschn. 4).
//  - Vorsignale: "V" + kleiner Buchstabe des zugehörigen Hauptsignals (Vn2); Sperrsignale (Rangier): Gleisnr. + X (mit km) / Y (gegen km).
// Die Zuordnung Einfahr-/Ausfahr-/Zwischen-/Blocksignal ist eine Heuristik aus der Topologie (Weichen vor/hinter dem Signal) – bei Bedarf manuell ändern.
import { buildIndex, edgeGeom, linksOf, key, isTurnout } from './model.js';
const INFAHRT = { mit: ['A', 'B', 'C', 'D', 'E'], gegen: ['F', 'G', 'H', 'J', 'K'] };

function trackChains(plan, idx, gruppe = null) {
  const parent = {}; const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const edges = Object.values(plan.edges).filter((e) => !gruppe || gruppe.has(e.id));   // mit Gruppen: freie Strecke bleibt ohne Gleisnummer
  for (const e of edges) parent[e.id] = e.id;
  for (const e of edges) for (const r of [e.a, e.b]) {
    const node = plan.nodes[r.n];
    // Gleisverlauf: Weiche Wurzel↔Stamm; Kreuzungsweichen reihenweise (w1↔e1, w2↔e2) – parallele Gleise bleiben getrennt
    const next = node.kind === 'switch' ? (r.p === 'branch' ? [] : linksOf(node, r.p).filter((p2) => p2 !== 'branch'))
      : node.kind === 'crossing' || node.kind === 'dkw' ? [{ w1: 'e1', e1: 'w1', w2: 'e2', e2: 'w2' }[r.p]] : linksOf(node, r.p);
    for (const p2 of next) { const o = idx.portEdge.get(r.n + ':' + p2); if (o && parent[o.id] != null) parent[find(o.id)] = find(e.id); }
  }
  const groups = {};
  for (const e of edges) (groups[find(e.id)] ||= []).push(e);
  return Object.values(groups);
}
/** Läuft ab Position in Fahrtrichtung bis zur nächsten Weiche/Kreuzung ('turnout') oder zum Gleisende ('end'). */
export function look(plan, idx, e, dir) {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const end = dir > 0 ? e.b : e.a, node = plan.nodes[end.n];
    if (isTurnout(node)) return 'turnout';
    const nxt = linksOf(node, end.p).map((p) => idx.portEdge.get(end.n + ':' + p)).find(Boolean);
    if (!nxt || seen.has(nxt.id)) return 'end';
    seen.add(nxt.id); dir = key(nxt.a) === end.n + ':' + linksOf(node, end.p)[0] ? 1 : -1; e = nxt;
  }
  return 'end';
}
/** Erstes Hauptsignal in gleicher Fahrtrichtung vor dem Signal (durch Weichen: Stammgleis bevorzugt). */
function nextMain(plan, idx, o) {
  let e = plan.edges[o.edge], dir = o.dir, t = o.t;
  for (let i = 0; i < 60; i++) {
    const cand = (idx.objs.get(e.id) || []).filter((s) => s !== o && s.type === 'signal' && ['Hp', 'Ms', 'Ne14'].includes(s.kind) && s.dir === dir && (dir > 0 ? s.t > t : s.t < t) && s.props.name)
      .sort((a, b) => (dir > 0 ? a.t - b.t : b.t - a.t));
    if (cand.length) return cand[0];
    const end = dir > 0 ? e.b : e.a, node = plan.nodes[end.n];
    if (node.kind === 'point') {   // Gleisverbinder: weiter auf der anderen Kante am gleichen Anschluss
      const ne = Object.values(plan.edges).find((q) => q !== e && (key(q.a) === key(end) || key(q.b) === key(end))); if (!ne) return null;
      dir = key(ne.a) === key(end) ? 1 : -1; t = dir > 0 ? -1 : 2; e = ne; continue;
    }
    const outs = linksOf(node, end.p).sort((x) => (x === 'branch' ? 1 : -1));
    const nx = outs.map((p) => ({ p, e: idx.portEdge.get(end.n + ':' + p) })).find((q) => q.e);
    if (!nx) return null;
    dir = key(nx.e.a) === end.n + ':' + nx.p ? 1 : -1; t = dir > 0 ? -1 : 2; e = nx.e;
  }
  return null;
}

/** Einfahrsignal-Heuristik: in Fahrtrichtung folgt eine Weiche, dahinter (gegen die Richtung) nicht. */
export const istEinfahr = (plan, idx, o) => { const e = plan.edges[o.edge]; return ['Hp', 'Ms'].includes(o.kind) && !o.props.ausfahr && !o.props.zwischen && (o.props.einfahr || (look(plan, idx, e, o.dir) === 'turnout' && look(plan, idx, e, -o.dir) !== 'turnout')); };

/** @returns Anzahl geänderter Namen. only: optionale Menge von IDs, die benannt werden dürfen. */
export function autoLabel(plan, { overwrite = false, only = null, gruppen = null } = {}) {   // gruppen: Map Gleiskanten-ID → Betriebsstelle; Gleisnummern beginnen je Gruppe bei 1, Kanten außerhalb (freie Strecke) bleiben unbenannt
  const idx = buildIndex(plan), kmUp = plan.settings.kmUp || 1; let n = 0;
  const allow = (o) => !only || only.has(o.id);
  const set = (o, name) => { if (!allow(o)) return; if (overwrite || !o.props.name) { if (o.props.name !== name) n++; o.props.name = name; } };
  const mitKm = (o) => { const g = edgeGeom(plan, plan.edges[o.edge]); return o.dir * (g.b[0] - g.a[0] >= 0 ? 1 : -1) * kmUp > 0; };

  // --- Gleise: Länge-gewichtete mittlere y-Lage, unten = 1
  const chains = trackChains(plan, idx, gruppen).map((es) => {
    const len = es.reduce((s, e) => s + edgeGeom(plan, e).len, 0) || 1;
    const y = es.reduce((s, e) => { const g = edgeGeom(plan, e); return s + ((g.a[1] + g.b[1]) / 2) * g.len; }, 0) / len;
    return { es, y };
  }).sort((a, b) => b.y - a.y);
  const usedG = new Set(overwrite ? [] : Object.values(plan.edges).map((e) => e.props.name).filter(Boolean));
  const gn = {}, seenG = {}, calc = {};
  for (const c of chains) {
    const grp = gruppen ? gruppen.get(c.es[0].id) ?? '' : '';
    const have = overwrite ? null : c.es.find((e) => e.props.name)?.props.name;
    let name = have; if (!name) { const seen = (seenG[grp] ||= new Set()); gn[grp] ||= 0; do gn[grp]++; while (seen.has(String(gn[grp])) || (!gruppen && usedG.has(String(gn[grp])))); name = String(gn[grp]); }
    (seenG[grp] ||= new Set()).add(name);
    for (const e of c.es) { set(e, name); calc[e.id] = e.props.name || name; }
  }
  const gleisNr = (o) => calc[o.edge] || '';

  // --- Weichen, Kreuzungen, Gleissperren: eine fortlaufende Nummer in km-Richtung
  const elems = [...Object.values(plan.nodes).filter(isTurnout).map((x) => ({ o: x, x: x.x, y: x.y })),
    ...Object.values(plan.objects).filter((o) => o.type === 'signal' && o.kind === 'Gs').map((o) => { const g = edgeGeom(plan, plan.edges[o.edge]); return { o, x: g.a[0] + (g.b[0] - g.a[0]) * o.t, y: 0 }; })]
    .sort((a, b) => (a.x - b.x) * kmUp || a.y - b.y);
  const usedN = new Set(overwrite ? [] : elems.map((q) => q.o.props.name).filter(Boolean));
  let i = 0;
  for (const { o } of elems) {
    if (!overwrite && o.props.name) continue;
    do i++; while (usedN.has(String(i))); usedN.add(String(i)); set(o, String(i));
    if (o.kind === 'switch' && allow(o) && !o.props.type) o.props.type = 'EW 1:9-190';
  }

  // --- Signale
  const sigs = Object.values(plan.objects).filter((o) => o.type === 'signal');
  // Namensraum je Betriebsstelle (Kennzahl, props.kz): Ril 819.9001 Abschn. 1 (6)/(8) – jede Betriebsstelle bezeichnet ihre Signale neu (A, N1, …); Elemente ohne Kennzahl (freie Strecke) teilen einen Raum
  const spaces = new Map(), spaceOf = (o) => { const k = o.props.kz || ''; if (!spaces.has(k)) spaces.set(k, new Set()); return spaces.get(k); };
  for (const q of Object.values(plan.objects)) if (q.type === 'signal' && q.props.name && (!overwrite || q.kind === 'Gs')) spaceOf(q).add(q.props.name);
  const take = (name, o) => { spaceOf(o).add(name); return name; };
  const uniq = (prefix, gl, o) => { const used = spaceOf(o); let k = Number(gl) || 1; while (used.has(prefix + k)) k++; return prefix + k; };
  const pool = (list, o) => { const taken = spaceOf(o); const f = list.find((l) => !taken.has(l)); if (f) return f; for (let k = 2; k < 10; k++) for (const l of list) if (!taken.has(l + k)) return l + k; return null; };   // A–E bzw. F–K; reicht der Vorrat nicht, ist der Bahnhofskopf zu teilen (neue Kennzahl) – hier A2, B2 …
  const order = (a, b) => { const ga = edgeGeom(plan, plan.edges[a.edge]), gb = edgeGeom(plan, plan.edges[b.edge]); return ((ga.a[0] + (ga.b[0] - ga.a[0]) * a.t) - (gb.a[0] + (gb.b[0] - gb.a[0]) * b.t)) * kmUp; };
  const MAIN = ['Hp', 'Ms', 'Ne14', 'Bkz'];   // Ne14 wie Hauptsignal (Abschn. 4 (15)), Blockkennzeichen wie Blocksignale (Abschn. 4 (13))
  const mains = sigs.filter((o) => MAIN.includes(o.kind)).sort(order);
  let blockOdd = 1, blockEven = 2;
  for (const o of mains) {
    if (!overwrite && o.props.name) continue;
    if (o.props.einfahr && o.props.gegenrichtung) continue;   // zweite Runde (AA, FF)
    const e = plan.edges[o.edge], mit = mitKm(o), fwd = look(plan, idx, e, o.dir), bwd = look(plan, idx, e, -o.dir), gl = gleisNr(o);
    let name = null;
    if (o.kind !== 'Bkz') {
      if (o.props.zwischen) name = uniq(mit ? 'ZR' : 'ZU', gl, o);                                          // Zwischensignal
      else if (o.props.einfahr || (!o.props.ausfahr && fwd === 'turnout' && bwd !== 'turnout')) name = pool(INFAHRT[mit ? 'mit' : 'gegen'], o);   // Einfahrsignal
      else if (o.props.ausfahr || (fwd !== 'turnout' && bwd === 'turnout')) name = uniq(mit ? 'N' : 'P', gl, o);                  // Ausfahrsignal
      else if (o.props.zwischen || (fwd === 'turnout' && bwd === 'turnout')) name = uniq(mit ? 'ZR' : 'ZU', gl, o);                // Zwischensignal
    }
    if (!name) {   // Blocksignal bzw. Blockkennzeichen: ungerade mit, gerade gegen die Kilometrierung
      if (mit) { while (spaceOf(o).has(String(blockOdd))) blockOdd += 2; name = String(blockOdd); }
      else { while (spaceOf(o).has(String(blockEven))) blockEven += 2; name = String(blockEven); }
    }
    if (name) set(o, take(name, o));
  }
  // Einfahrsignal am Gleis für Fahrten entgegen der gewöhnlichen Fahrtrichtung: doppelter Buchstabe des Einfahrsignals am rechten Gleis (AA, FF), Abschn. 4 (2)
  for (const o of mains.filter((q) => q.props.einfahr && q.props.gegenrichtung)) {
    if (!overwrite && o.props.name) continue;
    const rechts = mains.find((q) => q !== o && q.props.einfahr && !q.props.gegenrichtung && q.props.kz === o.props.kz && q.dir === o.dir && /^[A-K]$/.test(q.props.name || ''));
    if (rechts) set(o, take(rechts.props.name + rechts.props.name, o));
  }
  for (const o of sigs.filter((s) => s.kind === 'Vr')) {   // nach den Hauptsignalen
    if (!overwrite && o.props.name) continue;
    const hp = nextMain(plan, idx, o);
    if (hp && hp.props.kz && !o.props.kz) o.props.kz = hp.props.kz;   // Vorsignal gehört zur Kennzahl seines Hauptsignals
    set(o, hp ? take('V' + (o.props.wiederholer ? 'W' : '') + hp.props.name.replace(/[A-Z]+/g, (c) => c.toLowerCase()), o) : 'V');   // Vorsignalwiederholer: VW…
  }
  for (const o of sigs.filter((s) => s.kind === 'Ls' || s.kind === 'Zds')) { if (!overwrite && o.props.name) continue; set(o, take(gleisNr(o) + (mitKm(o) ? 'X' : 'Y'), o)); }

  // --- Bahnsteige (keine Vorgabe in 819.9001): nach Lage, unten = 1
  Object.values(plan.objects).filter((o) => o.type === 'platform').sort((a, b) => { const ya = edgeGeom(plan, plan.edges[a.edge]), yb = edgeGeom(plan, plan.edges[b.edge]); return (yb.a[1] + yb.b[1]) - (ya.a[1] + ya.b[1]); })
    .forEach((o, k) => set(o, 'Bstg ' + (k + 1)));
  return n;
}
