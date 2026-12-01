// Fehler beheben: Behebungsvorschläge je Prüfmeldung. Rein, ohne DOM. safe = verändert nur Ergänzendes (nichts verschieben/löschen).
import { validate } from './validator.js';
import { buildIndex, portsOf, portPos, edgeGeom, objPose } from './model.js';
import { addNode, addEdge, placeObject, convertToBuffer } from './ops.js';
import { autoLabel } from './autolabel.js';
import { applyZusatz, ergaenzeVorsignale } from './zusatz.js';

const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

/** @returns [{id,label,safe,run(plan)}] – run verändert den Plan und liefert true, wenn etwas getan wurde. */
export function fixesFor(plan, issue) {
  const T = issue.targets, out = [], rules = plan.settings.rules, m = plan.settings.mPerUnit;
  const edgeOfSwitch = (swId, port) => buildIndex(plan).portEdge.get(swId + ':' + port);
  switch (issue.rule) {
    case 'R01':
      out.push({ id: 'buffer', label: 'Prellbock setzen', safe: true, run: (p) => convertToBuffer(p, T[0]) });
      out.push({ id: 'anschluss', label: 'Als Streckenanschluss markieren', safe: false, run: (p) => { const n = p.nodes[T[0]]; if (!n) return false; n.props.anschluss = true; return true; } });
      break;
    case 'R02':
      out.push({ id: 'stumpf', label: 'Stumpfgleis mit Prellbock anfügen', safe: true, run: (p) => stub(p, T[0], true) });
      out.push({ id: 'anschluss', label: 'Streckenanschluss anfügen', safe: false, run: (p) => stub(p, T[0], false) });
      break;
    case 'R03':
      out.push({ id: 'verschieben', label: 'Zweite Weiche verschieben (Zwischengerade verlängern)', safe: false, run: (p) => {
        const e = p.edges[T[0]], A = p.nodes[T[1]], Bn = p.nodes[T[2]]; if (!e || !A || !Bn) return false;
        const g = edgeGeom(p, e), missing = (rules.minZw - g.lenM) / m; if (missing <= 0) return false;
        const mv = Bn.x >= A.x ? Bn : A, away = unit(g.a, g.b), dir = mv === Bn ? away : [-away[0], -away[1]];
        mv.x += dir[0] * missing; mv.y += dir[1] * missing; return true; } });
      break;
    case 'R04':
      out.push({ id: 'zurueck', label: 'Signal zurücksetzen (Durchrutschweg verlängern)', safe: false, run: (p) => {
        const o = p.objects[T[0]], e = o && p.edges[o.edge]; if (!o || !e || !issue.data) return false;
        const lenM = edgeGeom(p, e).lenM, dt = (issue.data.need - issue.data.have) / lenM, t = o.t - o.dir * dt;
        if (t < 0.03 || t > 0.97) return false; o.t = t; return true; } });
      break;
    case 'R05': {
      const place = (kind) => (p) => {
        const sw = p.nodes[T[0]], e = p.edges[T[1]]; if (!sw || !e) return false;
        const towards = e.a.n === sw.id, o = placeObject(p, 'signal', e.id, towards ? 0.18 : 0.82, -1, { kind, dir: towards ? -1 : 1, props: {} });
        autoLabel(p, { only: new Set([o.id]) }); return true; };
      out.push({ id: 'ls', label: 'Sperrsignal (Ls) im Zweiggleis setzen', safe: true, run: place('Ls') });
      out.push({ id: 'gs', label: 'Gleissperre im Zweiggleis setzen', safe: false, run: place('Gs') });
      break; }
    case 'R07':
      out.push({ id: 'radius', label: 'Radius auf Mindestradius setzen', safe: false, run: (p) => { const e = p.edges[T[0]]; if (!e) return false; e.props.radius = e.props.trackClass === 'haupt' ? rules.minRadiusHaupt : rules.minRadiusNeben; return true; } });
      break;
    case 'R08':
      out.push({ id: 'neu', label: 'Doppelte Namen neu vergeben', safe: true, run: (p) => renumber(p, T.slice(1)) });
      break;
    case 'R09':
      out.push({ id: 'neu', label: 'Namen nach Ril 819.9001 neu vergeben', safe: true, run: (p) => {
        const first = p.edges[T[0]]; let ids = T;
        if (first) { const nm = first.props.name; ids = Object.values(p.edges).filter((e) => e.props.name === nm).map((e) => e.id); }   // alle Abschnitte mit dem ungültigen Gleisnamen
        return renumber(p, ids); } });
      break;
    case 'R10': {
      const d = issue.data || {};
      out.push({ id: 'zs', label: d.zs === 'geschw' ? `Zs 3 mit Kennzahl „${d.zahl}“ ergänzen` : d.zs === 'geschwvor' ? `Zs 3v („${d.zahl}“) ergänzen` : d.zs === 'richtung' ? 'Zs 2 ergänzen (Kennbuchstabe danach eintragen)' : 'Zs 2v ergänzen', safe: true,
        run: (p) => { const o = p.objects[T[0]]; return !!o && applyZusatz({ sig: o, slot: d.slot, zs: d.zs, zahl: d.zahl, zeichen: d.zeichen }); } });
      break; }
    case 'R11':
      out.push({ id: 'vr', label: 'Vorsignal davor setzen (ca. 1000 m, ggf. Blocksignal als Mehrabschnittssignal)', safe: true, run: (p) => ergaenzeVorsignale(p, { only: new Set(T) }) > 0 });
      break;
    default: break;   // R06: Gleisabstand lässt sich nicht sicher automatisch beheben
  }
  return out;
}

function stub(p, nodeId, withBuffer) {
  const n = p.nodes[nodeId]; if (!n) return false;
  const idx = buildIndex(p), missing = portsOf(n).filter((q) => !idx.portEdge.has(nodeId + ':' + q)); if (!missing.length) return false;
  for (const q of missing) {
    const pos = portPos(n, q), d = unit([n.x, n.y], pos), end = [pos[0] + d[0] * 48, pos[1] + d[1] * 48];
    const e = withBuffer ? addNode(p, 'buffer', end[0], end[1], { props: { art: 'fest' } }) : addNode(p, 'point', end[0], end[1], { props: { anschluss: true } });
    addEdge(p, { n: nodeId, p: q }, { n: e.id, p: 'a' }, { trackClass: 'neben' });
  }
  return true;
}
function renumber(p, ids) {
  const set = new Set(ids.filter((id) => p.nodes[id] || p.edges[id] || p.objects[id]));
  for (const id of set) (p.nodes[id] || p.edges[id] || p.objects[id]).props.name = '';
  autoLabel(p, { only: set }); return set.size > 0;
}

/** Wendet alle „sicheren“ Behebungen an (immer eine, dann neu prüfen). Liefert Anzahl und verbleibende Meldungen. */
export function autoFixAll(plan) {
  let fixed = 0; const tried = new Set();
  for (let i = 0; i < 200; i++) {
    const issues = validate(plan).issues; let did = false;
    for (const is of issues) {
      const k = is.rule + is.targets.join() + (is.data?.slot || '');
      if (tried.has(k)) continue;
      const fx = fixesFor(plan, is).find((f) => f.safe); if (!fx) continue;
      tried.add(k); if (fx.run(plan)) { fixed++; did = true; break; }
    }
    if (!did) break;
  }
  return { fixed, remaining: validate(plan).issues };
}
