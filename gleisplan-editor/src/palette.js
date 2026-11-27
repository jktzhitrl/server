// Symbol-Palette: Katalog aller platzierbaren Elemente + Miniaturen (mit dem echten Renderer gezeichnet).
// Rein, ohne DOM – testbar. Ein Eintrag = Werkzeug + Variante (v), die beim Platzieren verwendet wird.
import { newPlan, buildIndex, SIGNAL_KINDS, BUFFER_ARTEN, LINIEN } from './model.js';
import { addNode, addEdge, placeObject, addLine, addDep } from './ops.js';
import { renderPlan } from './renderer.js';

const sig = (kinds) => kinds.map((k) => ({ id: 'sig-' + k, label: SIGNAL_KINDS[k].label, tool: 'signal', v: { signalKind: k } }));
const ALL = Object.keys(SIGNAL_KINDS);
const SIG_A = ['Hp', 'Vr', 'Ms', 'Ls', 'Sh2', 'Zds', 'Ne5', 'Ne14'], SIG_B = ['Gs', 'AZ', 'PZB', 'Balise'];

export const PALETTE = [
  { group: 'Bearbeiten', items: [{ id: 'select', label: 'Auswählen / Verschieben', key: 'V', tool: 'select', tip: 'Elemente anklicken, ziehen, ändern. Leerraum ziehen = Schwenken.' }] },
  { group: 'Gleise', items: [
    { id: 'track-haupt', label: 'Hauptgleis', key: 'T', tool: 'track', v: { trackClass: 'haupt' }, tip: 'Klick = Start, Klick = Ende. Rastet an freien Anschlüssen ein.' },
    { id: 'track-neben', label: 'Nebengleis', tool: 'track', v: { trackClass: 'neben' }, tip: 'Wie Hauptgleis, aber dünn dargestellt.' },
    ...Object.entries(BUFFER_ARTEN).map(([a, l]) => ({ id: 'buf-' + a, label: l, key: a === 'fest' ? 'B' : undefined, tool: 'buffer', v: { bufferArt: a }, tip: 'Klick auf ein offenes Gleisende oder frei setzen.' })),
  ] },
  { group: 'Weichen & Kreuzungen', items: [
    { id: 'sw', label: 'Weiche (gerade)', key: 'W', tool: 'switch', v: { nodeProps: { form: 'gerade' } }, tip: 'Klick auf ein Gleis fügt die Weiche ein. R = drehen, F = spiegeln.' },
    { id: 'sw-bogen', label: 'Bogenweiche', tool: 'switch', v: { nodeProps: { form: 'bogen' } }, tip: 'Weiche mit Kreis am Weichenanfang.' },
    { id: 'ekw', label: 'Einfache Kreuzungsweiche (EKW)', key: 'X', tool: 'crossing', v: { nodeProps: {} }, tip: 'Flaches X mit Zungen, ein Abzweig.' },
    { id: 'dkw', label: 'Doppelte Kreuzungsweiche (DKW)', key: 'D', tool: 'dkw', v: { nodeProps: {} }, tip: 'Alle vier Fahrwege befahrbar.' },
    { id: 'flach', label: 'Flachkreuzung', tool: 'crossing', v: { nodeProps: { flach: true } }, tip: 'Kreuzung ohne Zungen.' },
  ] },
  { group: 'Signale', items: sig(SIG_A).map((i) => (i.id === 'sig-Hp' ? { ...i, key: 'S', tip: 'Klick auf ein Gleis; Seite = Mausseite, Alt = Gegenrichtung.' } : i)) },
  { group: 'Gleiseinrichtungen', items: sig(SIG_B) },
  { group: 'Tafeln & Zeichen', items: sig(ALL.filter((k) => !SIG_A.includes(k) && !SIG_B.includes(k))) },
  { group: 'Plan', items: [
    { id: 'platform', label: 'Bahnsteig', key: 'P', tool: 'platform', tip: 'Klick auf ein Gleis; Seite = Mausseite.' },
    ...[['allgemein', 'Gebäude'], ['estwA', 'ESTW-A'], ['estwZ', 'ESTW-Z'], ['estwUZ', 'ESTW-UZ']].map(([a, l], i) => ({ id: 'bld-' + a, label: l, key: i ? undefined : 'G', tool: 'building', v: { bArt: a } })),
    { id: 'key', label: 'Schlüsselsperre', key: 'K', tool: 'key' },
    { id: 'text', label: 'Text / Betriebsstelle', key: 'L', tool: 'text' },
    ...Object.entries(LINIEN).map(([s, l], i) => ({ id: 'line-' + s, label: l, key: i ? undefined : 'I', tool: 'line', v: { lineStyle: s }, tip: 'Zwei Klicks setzen Anfang und Ende.' })),
    { id: 'dep', label: 'Folgeabhängigkeit', key: 'A', tool: 'dep', tip: 'Erst Element A, dann Element B anklicken.' },
  ] },
];
export const ITEMS = PALETTE.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));

/** Miniatur eines Palette-Eintrags als SVG-Markup (w × h Pixel). */
export function thumb(item, w = 60, h = 34) {
  const p = newPlan(); let vb = [-4, -22, 80, 40];
  const pt = (x, y) => addNode(p, 'point', x, y, { props: { anschluss: true } });
  const track = (x1 = 72) => { const a = pt(0, 0), b = pt(x1, 0); return addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' }, { trackClass: item.v?.trackClass || 'haupt' }); };
  const v = item.v || {};
  switch (item.tool) {
    case 'select': return `<svg viewBox="0 0 24 24" width="${h - 6}" height="${h - 6}"><path d="M5 3l12 8-5.2 1.2L9.5 18z" fill="#fff" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    case 'track': track(); vb = [-4, -8, 80, 16]; break;
    case 'buffer': { const a = pt(0, 0), b = addNode(p, 'buffer', 54, 0, { props: { art: v.bufferArt, text: 'Art' } }); addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' }, { trackClass: 'haupt' }); vb = [-4, -13, 80, 26]; break; }
    case 'switch': addNode(p, 'switch', 36, 0, { props: { ...v.nodeProps, name: '' } }); vb = [-4, -22, 80, 44]; break;
    case 'crossing': case 'dkw': addNode(p, item.tool, 36, 0, { props: { ...v.nodeProps, name: '' } }); vb = [-4, -22, 80, 44]; break;
    case 'signal': { const e = track(); placeObject(p, 'signal', e.id, 0.22, -1, { kind: v.signalKind, dir: 1, props: { name: '', zahl: '6', zahl2: '' } }); vb = [-4, -26, 80, 36]; break; }
    case 'platform': { const e = track(); placeObject(p, 'platform', e.id, null, 1, { t0: 0.08, t1: 0.92, props: { name: '' } }); vb = [-4, -10, 80, 46]; break; }
    case 'building': addNode(p, 'building', 0, 0, { props: { art: v.bArt, w: 44, h: 26, name: '' } }); vb = [-30, -20, 60, 40]; break;
    case 'key': addNode(p, 'schluessel', 0, 0, { props: { lage: 'aussen' } }); vb = [-14, -12, 28, 30]; break;
    case 'text': addNode(p, 'label', 0, 0, { props: { text: 'Text', size: 14 } }); vb = [-26, -12, 52, 24]; break;
    case 'line': addLine(p, 0, 0, 72, 0, v.lineStyle); vb = [-4, -6, 80, 12]; break;
    case 'dep': { const a = addNode(p, 'schluessel', 8, 8, { props: { lage: 'aussen' } }), b = addNode(p, 'schluessel', 56, 8, { props: { lage: 'innen' } }); addDep(p, a.id, b.id); vb = [-6, -34, 76, 56]; break; }
    default: break;
  }
  const px = vb[2] / w;
  return `<svg viewBox="${vb.join(' ')}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet">${renderPlan(p, { px, idx: buildIndex(p) })}</svg>`;
}
