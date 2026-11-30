// Betriebsstellen aus dem Fahrplan ableiten und als Gleisplan aufbauen. Rein, ohne DOM.
// Schritt 1 (analyse): je Betriebsstelle ermitteln, was der Betrieb verlangt (Haltepunkt, Bahnhof mit n Gleisen, Endbahnhof).
// Schritt 2 (baue): die Betriebsstellen nach Kilometer anordnen, mit Streckengleisen verbinden, beschriften.
import { sortedStations, sectionKey, checkFahrplan, normalizeFahrplan } from './fahrplan.js';
import { addNode, addEdge, placeObject, nextName, convertToBuffer } from './ops.js';
import { harfe } from './bausteine.js';
import { autoLabel } from './autolabel.js';
import { planBounds } from './export.js';

export const ART = { durch: 'Durchfahrt / Blockstelle', hp: 'Haltepunkt', bf: 'Bahnhof', kreuz: 'Kreuzungsbahnhof', ueber: 'Überholbahnhof', wende: 'Wendebahnhof', end: 'Endbahnhof' };
const GAP = 160, BF_LEN = 560, HP_LEN = 200, DU_LEN = 96;

/** Maximale Gleichzeitigkeit von Intervallen [a,b]. */
const maxOverlap = (iv) => { const ev = []; for (const [a, b] of iv) { ev.push([a, 1], [b, -1]); } ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]); let c = 0, m = 0; for (const [, d] of ev) { c += d; m = Math.max(m, c); } return m; };

/** Ergebnis: je Betriebsstelle { id, name, km, gleise, art, kopf, halte, durch, gruende[] }, aufsteigend nach km. */
export function analyse(fpIn, { mitEingabeGleise = false } = {}) {
  const fp = normalizeFahrplan(fpIn), st = sortedStations(fp);
  if (st.length < 1) return [];
  const confl = checkFahrplan(fp), last = st.length - 1, enden = new Set();
  for (const l of fp.lines) { const sel = l.halte.map((id) => st.findIndex((s) => s.id === id)).filter((i) => i >= 0); if (sel.length >= 2) { enden.add(st[Math.min(...sel)].id); enden.add(st[Math.max(...sel)].id); } }
  return st.map((s, i) => {
    const g = [], thru = [];
    for (const z of fp.trains) { const e = z.times.find((x) => x.st === s.id); if (e && !e.halt) thru.push(e); }
    const halting = fp.trains.map((z) => z.times.find((x) => x.st === s.id)).filter((e) => e && e.halt);
    const iv = halting.map((e) => [e.an, Math.max(e.ab, e.an + 1)]);
    const hold = maxOverlap(iv), passDuring = thru.some((e) => iv.some(([a, b]) => e.an > a && e.an < b));
    let need = 1;
    if (hold >= 2) { need = Math.max(need, hold); g.push(`${hold} Züge halten gleichzeitig`); }
    if (hold >= 1 && passDuring) { need = Math.max(need, hold + 1); g.push('Durchfahrt während ein Zug hält (Überholung)'); }
    const mid = i > 0 && i < last, adjSingle = [i > 0 ? sectionKey(st[i - 1].id, s.id) : null, i < last ? sectionKey(s.id, st[i + 1].id) : null].some((k) => k && (fp.sections[k]?.gleise || 1) < 2);
    let art = null;
    if (mid && adjSingle && halting.length) { need = Math.max(need, 2); art = 'kreuz'; g.push('eingleisige Strecke: Zugkreuzung möglich machen'); }
    if (mid && enden.has(s.id)) { need = Math.max(need, 2); art = art || 'wende'; g.push('Linie endet/wendet hier'); }
    const c = confl.filter((x) => x.st === s.id && /^(gegenzug|ueberholung)$/.test(x.kind));
    if (c.length) { need = Math.max(need, 2); art = art || (c.some((x) => x.kind === 'ueberholung') ? 'ueber' : 'kreuz'); g.push(`Fahrplan-Konflikt (${c.length}×) lösbar nur mit Ausweichgleis`); }
    if (mitEingabeGleise && s.gleise > need) { need = Math.min(8, s.gleise); g.push(`Gleiszahl aus Eingabe (${s.gleise})`); }
    const kopf = !!(enden.has(s.id) && (i === 0 || i === last));
    if (kopf) g.push(i === 0 ? 'Streckenanfang: Gleisende mit Prellbock' : 'Streckenende: Gleisende mit Prellbock');
    if (need >= 2 && !art) art = hold >= 2 ? 'bf' : passDuring ? 'ueber' : 'bf';
    if (kopf && need === 1 && halting.length) { need = 1; art = 'end'; } else if (kopf) art = 'end';
    if (!art) art = halting.length ? 'hp' : 'durch';
    if (!g.length) g.push(halting.length ? 'ein Gleis genügt (kein Konflikt)' : 'kein Halt: Durchfahrt');
    return { id: s.id, name: s.name, km: s.km, gleise: Math.min(8, need), art, kopf, halte: halting.length, durch: thru.length, gruende: g };
  });
}

const nice = (v) => { for (const n of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) if (n >= v) return n; return 1000; };

/**
 * Baut den Gleisplan. opts: { signale, ersetzen (Plan leeren) | sonst unterhalb anfügen, vorschlag (analyse-Ergebnis, ggf. editiert) }.
 * Liefert { gebaut, ids (Set), mPerUnit }.
 */
export function baue(plan, fpIn, opts = {}) {
  const fp = normalizeFahrplan(fpIn), sig = opts.signale !== false, rows = opts.vorschlag || analyse(fp);
  if (!rows.length) return { gebaut: 0, ids: new Set() };
  if (opts.ersetzen) { plan.nodes = {}; plan.edges = {}; plan.objects = {}; plan.seq = 0; }
  const ids = new Set(), reg = (o) => { ids.add(o.id); return o; };
  const bb = Object.keys(plan.nodes).length ? planBounds(plan) : null;
  const y0 = bb ? Math.ceil((bb.y1 + 240) / 8) * 8 : 0, x0 = bb ? Math.floor(bb.x0 / 8) * 8 : 0;
  const width = (r) => (r.gleise >= 2 ? Math.max(BF_LEN, 160 + 2 * (r.gleise - 2) * 64 + 2 * 24 + 40 + 80) : r.halte ? HP_LEN : DU_LEN);
  const totalKm = Math.max(0.001, rows[rows.length - 1].km - rows[0].km);
  const m = opts.mPerUnit || nice(Math.max(1, (totalKm * 1000) / 20000));   // Maßstab der Anordnung; die km-Anker an den Betriebsstellen halten die Kilometrierung richtig
  if (!bb) plan.settings.mPerUnit = m;       // nur bei leerem Plan (sonst ändern sich die km des vorhandenen Plans)
  const sec = [];
  let x = x0;
  const stat = rows.map((r, i) => {
    const w = width(r), b = { r, x, w, y: y0 };
    let P0, P1, long = null;
    if (r.gleise >= 2) {
      const C = harfe(plan, x, y0, { gleise: r.gleise, laenge: w, signale: sig }); C.forEach((id) => ids.add(id));
      [P0, P1] = C.ends; long = C.long; b.w = C.len;
      const ps = (e, side, name) => reg(placeObject(plan, 'platform', e.id, null, side, { t0: 0.3, t1: 0.7, props: { name } }));
      if (r.halte) ps(long[0], 1, nextName(plan, 'Bstg ', (q) => q.type === 'platform'));
      if (r.halte && r.gleise >= 3 && r.art !== 'durch') ps(long[r.gleise - 1], -1, nextName(plan, 'Bstg ', (q) => q.type === 'platform'));
    } else {
      P0 = reg(addNode(plan, 'point', x, y0, { props: { anschluss: true } })); P1 = reg(addNode(plan, 'point', x + b.w, y0, { props: { anschluss: true } }));
      const e = reg(addEdge(plan, { n: P0.id, p: 'a' }, { n: P1.id, p: 'a' }, { trackClass: 'haupt' }));
      if (r.halte) reg(placeObject(plan, 'platform', e.id, null, 1, { t0: 0.2, t1: 0.8, props: { name: nextName(plan, 'Bstg ', (q) => q.type === 'platform') } }));
    }
    P0.props.km = Math.round(r.km * 1000) / 1000;   // Kilometer-Anker: die Strecke dazwischen wird daraus berechnet
    const lab = reg(addNode(plan, 'label', x + b.w / 2, y0 - (r.gleise >= 2 ? 16 * (r.gleise - 1) + 40 : 40), { props: { text: `${r.name}\n${ART[r.art]}`, size: 10, km: Math.round(r.km * 1000) / 1000 } }));
    b.P0 = P0; b.P1 = P1; b.lab = lab;
    const next = rows[i + 1];
    x += b.w + (next ? Math.max(GAP, Math.round(((next.km - r.km) * 1000) / m) - b.w) : 0);
    return b;
  });
  const vmax = fp.settings.streckeVmax > 0 ? String(fp.settings.streckeVmax) : null;
  for (let i = 0; i + 1 < stat.length; i++) {
    const e = reg(addEdge(plan, { n: stat[i].P1.id, p: 'a' }, { n: stat[i + 1].P0.id, p: 'a' }, { trackClass: 'haupt' }));
    const s = fp.sections[sectionKey(stat[i].r.id, stat[i + 1].r.id)], v = s?.vmax > 0 ? String(s.vmax) : vmax; if (v) e.props.vmax = v;
  }
  stat.forEach((b, i) => { if (!b.r.kopf) return; const end = i === 0 ? b.P0 : b.P1; if (convertToBuffer(plan, end.id)) end.props.art = 'fest'; });   // Streckenanfang/-ende: Gleisende mit Prellbock
  autoLabel(plan, { only: ids });
  const f = stat[0];   // Blickfeld: erste Betriebsstelle samt Streckenanfang (alles zeigt „Einpassen“)
  const fokus = { x0: f.x - 60, x1: f.x + f.w + 240, y0: y0 - 16 * f.r.gleise - 90, y1: y0 + 90 };
  return { gebaut: stat.length, ids, mPerUnit: m, fokus };
}
