// Datengetriebene Zeichenbibliothek (Ril 819.9002 und Anhang A01): Primitive in lokalen Koordinaten.
//  Signal-Glyphen:  u = in Fahrtrichtung ab Mastende, v = seitlich (+ = vom Gleis weg)
//  Symbol-Knoten:   Mitte = (0,0), Einheit = Planeinheit
// Füllungen: '#fff' | '#000' | 'none' | 'hatch' (Schraffur) | 'cross' (Kreuzschraffur). Rein, ohne DOM.
const R = (x, y, w, h, f = '#fff') => ({ k: 'r', x, y, w, h, f });
const C = (cx, cy, r, f = '#fff') => ({ k: 'c', cx, cy, r, f });
const P = (pts, f = '#fff') => ({ k: 'p', pts, f });
const L = (x1, y1, x2, y2, w = 1) => ({ k: 'l', x1, y1, x2, y2, w });
const T = (x, y, s, size = 5, anchor = 'middle') => ({ k: 't', x, y, s, size, anchor });
const PL = (pts, w = 1) => ({ k: 'pl', pts, w });                      // offener Linienzug
const X = (x, y, r, w = 1) => [L(x - r, y - r, x + r, y + r, w), L(x - r, y + r, x + r, y - r, w)];
const diamond = (cx, cy, r, f) => P([[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], f);
/** Pfeil in Richtung dir ('rechts' = +u, 'links' = -u, 'oben' = +v = vom Gleis weg, 'unten' = −v = zum Gleis) mit Mitte (cx,cy). */
export function arrow(dir, cx, cy, s, f = '#000') {
  const d = { rechts: [1, 0], links: [-1, 0], oben: [0, 1], unten: [0, -1] }[dir] || [0, -1], n = [-d[1], d[0]], pt = (a, b) => [cx + d[0] * a + n[0] * b, cy + d[1] * a + n[1] * b];
  return P([pt(s, 0), pt(0, s * 0.95), pt(0, s * 0.35), pt(-s, s * 0.35), pt(-s, -s * 0.35), pt(0, -s * 0.35), pt(0, -s * 0.95)], f);
}
const box = (w, h, f = '#fff', u = 0) => R(u, -h / 2, w, h, f);

// ---------- Signal-Glyphen: kind → (o) => Primitive ----------
const num = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const lic = (o) => !!o.props.zslicht;
export const GLYPHS = {
  // Nebensignale (Ne/So)
  Ne3: (o) => { const n = Math.max(1, Math.min(5, num(o.props.baken, 3))); return Array.from({ length: n }, (_, i) => R(i * 4.8, -4.8, 3.8, 9.6, i === 0 ? '#fff' : 'hatch')).concat(n ? [L(0, 4.8, 3.8, -4.8, 0.9)] : []); },
  Ne4: () => [R(0, -5, 6, 10), R(0, -5, 3, 5, '#000'), R(3, 0, 3, 5, '#000')],
  Ne6: () => [R(0, -2.6, 15, 5.2, 'hatch')],
  Ne12: () => [R(0, -6, 3.8, 12), R(0, -4.6, 3.8, 3, '#000'), R(0, 1.6, 3.8, 3, '#000')],
  Ne13: () => [R(0, -4.5, 8, 9), C(4, -0.4, 2.4), R(0, 3, 8, 1.5, '#000')],
  So1: () => [R(0, -4.5, 9, 9), L(0, -4.5, 9, 4.5, 1.6), L(0, 4.5, 9, -4.5, 1.6)],
  So19: (o) => { const n = Math.max(1, Math.min(3, num(o.props.baken, 3))); return Array.from({ length: n }, (_, i) => [R(i * 5, -5, 3.8, 10, '#000'), C(i * 5 + 1.9, 0, 1, '#fff')]).flat(); },
  So106: () => [P([[0, 0], [2.6, -4.4], [7.4, -4.4], [10, 0], [7.4, 4.4], [2.6, 4.4]]), ...X(5, 0, 2.6, 1.3)],
  // Zugpersonal, Orientierung, Rangier
  Bremsprobe: () => [R(0, -3, 16, 6), ...[2.7, 8, 13.3].flatMap((x) => X(x, 0, 1.7, 0.9))],
  Sigmelder: () => [box(8, 8), PL([[2, 2.4], [2, -2.4], [6, -2.4]], 1.1)],
  Fahrtanz: () => [box(8, 8), L(1.6, -3, 6.4, 3, 1)],
  Nachschieben: () => [box(8, 8), L(2, 2.2, 6, 2.2, 1), L(4, 2.2, 4, -2.4, 1)],
  WzSh: () => [PL([[0, 0], [8, -3], [3, 0], [8, 3]], 1), C(9, 3.4, 1, '#fff'), C(1, 0, 1, '#fff')],
  Sh1form: () => [C(4.4, 0, 4.4), L(0, 0, 8.8, 0, 1.8)],
  Sh1licht: (o) => [R(0, -5, 8, 10), R(0, -2.4, 8, 1.8, '#000'), R(0, 0.6, 8, 1.8, '#000'), ...(o.props.kennlicht ? [C(9.6, 5.4, 1.1, '#fff')] : [])],
  Wn12: () => [box(9, 9), ...[[2.4, -2.4], [6.6, -2.4], [2.4, 2.4], [6.6, 2.4]].map(([a, b]) => C(a, b, 1.2, '#000'))],
  Wn3456: () => [box(9, 9), ...[[2.4, -2.4], [6.6, -2.4], [2.4, 2.4], [6.6, 2.4]].map(([a, b]) => C(a, b, 1.2, '#fff')), C(4.5, 0, 1.2, '#fff')],
  // Zusatzsignale alleinstehend (Zs): Licht = gefüllt, Form = Umriss
  Zs2: () => [P([[0, -3.8], [0, 3.8], [5, 3.8], [7.8, 0], [5, -3.8]], '#000'), T(11, -5, '', 5)],
  Zs3: (o) => [P([[0, -4], [8, 0], [0, 4]], lic(o) ? '#000' : '#fff'), T(11, -5, o.props.zszahl || '4', 5)],
  Zs3v: (o) => [P([[8, -4], [0, 0], [8, 4]], lic(o) ? '#000' : '#fff'), T(11, -5, o.props.zszahl || '4', 5)],
  Zs6: (o) => [box(7, 7), P([[0, -3.5], [7, 3.5], [0, 3.5]], '#000')],
  // Bahnübergang (BÜ)
  BueUeb: (o) => { const v = o.props.variante || ''; return [...(v === 'wh' ? [C(2, 0, 2.1), L(4.1, 0, 5.4, 0)] : v === 'kurz' ? [P([[5.6, -3.6], [0, 0], [5.6, 3.6]])] : []), box(14, 10, '#fff', 6), C(10.5, v === 'so16' ? -2.2 : 0, 2.4, '#000'), C(15.8, v === 'so16' ? -2.2 : 0, 2.4), ...(v === 'so16' ? [C(10.5, 2.6, 1.2), C(15.8, 2.6, 1.2)] : [])]; },
  Raute: (o) => { const n = Math.max(1, Math.min(4, num(o.props.anzahl, 4))); return [R(0, -3.2, 17, 6.4, '#000'), ...Array.from({ length: n }, (_, i) => diamond(2.4 + i * 4.1 + (4 - n) * 2.05, 0, 1.7, '#fff'))]; },
  Merktafel: () => [R(0, -2.6, 17, 5.2), ...[3.4, 10.2].map((x) => R(x, -2.6, 3.4, 5.2, '#000'))],
  Merkpfahl: () => [R(0, -2.6, 14, 5.2), ...[2.8, 8.4].map((x) => R(x, -2.6, 2.8, 5.2, '#000'))],
  BueK: () => [box(9, 9), T(4.5, 1.8, 'K', 6.5)],
  BueA: (o) => [box(9, 9), T(4.5, 1.8, 'A', 6.5), ...(o.props.km ? [T(5, 9, String(o.props.km), 4.6)] : [])],
  BueB: () => [box(9, 9), T(4.5, 1.8, 'B', 6.5)],
  BueAWh: (o) => [C(2, 0, 2.1), L(4.1, 0, 5.4, 0), box(9, 9, '#fff', 5.4), T(9.9, 1.8, 'A', 6.5)],
  // Ortung / Zugeinwirkung (auf dem Gleis)
};
// Mast-Signale mit Orientierungspfeil (Blockkennzeichen neu / ETCS-Halt-Tafel): Pfeilrichtung per props.pfeil
export const pfeilGlyph = (o, black) => { const p = o.props.pfeil || 'unten'; return black ? [box(8.4, 8.4, '#000'), arrow(p, 4.2, 0, 3.2, '#fff')] : [box(8.4, 8.4), ...(p === 'keine' ? [] : [arrow(p, 4.2, 0, 3.2, '#000')])]; };
/** Zuordnungstafel (Richtungsbezug) neben einem Signal. */
export const zuordnung = (z) => { const a = (d, cx) => [box(7.5, 4, '#fff', cx - 3.75), arrow(d, cx, 0, 1.6, '#000')]; return z === 'links' ? a('links', 4) : z === 'rechts' ? a('rechts', 4) : z === 'beide' ? [box(7.5, 4, '#fff', 0), L(1, -0.7, 6.5, -0.7, 0.8), L(1, 0.7, 6.5, 0.7, 0.8)] : []; };
export const GLYPH_WIDTH = { Ne3: 24, Ne4: 6, Ne6: 15, Ne12: 4, Ne13: 8, So1: 9, So19: 15, So106: 10, Bremsprobe: 16, Sigmelder: 8, Fahrtanz: 8, Nachschieben: 8, WzSh: 10, Sh1form: 9, Sh1licht: 8, Wn12: 9, Wn3456: 9, Zs2: 8, Zs3: 8, Zs3v: 8, Zs6: 7, BueUeb: 20, Raute: 17, Merktafel: 17, Merkpfahl: 14, BueK: 9, BueA: 9, BueB: 9, BueAWh: 14 };

// ---------- Zusatzsignale an Ks-Signalen (ersetzen die frühere Liste) ----------
export const ZUSATZ = {
  '': '–', ersatz: 'Ersatzsignal (Zs 1)', zs8: 'Gegengleisfahrt-Ersatzsignal (Zs 8)', vorsicht: 'Vorsichtsignal (Zs 7)',
  geschw: 'Geschwindigkeitsanzeiger (Zs 3)', geschwvor: 'Geschwindigkeitsvoranzeiger (Zs 3v)', richtung: 'Richtungsanzeiger (Zs 2)', richtungvor: 'Richtungsvoranzeiger',
  gegengleis: 'Gegengleisanzeiger (Zs 6)', mtafel: 'M-Tafel', stumpf: 'Stumpfgleis-/Frühhaltanzeiger (Zs 13)',
};
export function zusatzGlyph(o) {
  const z = o.props.zs, licht = !!o.props.zslicht, f = licht ? '#000' : '#fff';
  switch (z) {
    case 'ersatz': return [P([[0, -3.6], [6, 0], [0, 3.6]], '#fff')];
    case 'zs8': return [PL([[0.5, -3.4], [6.5, 3.4]], 1.3), PL([[0.5, 3.4], [6.5, -3.4]], 1.3)];
    case 'vorsicht': return [PL([[6, -3.6], [0, 0], [6, 3.6]], 1)];
    case 'geschw': return [P([[0, -3.6], [6, 0], [0, 3.6]], f), T(9, -5, o.props.zszahl || '4', 5)];
    case 'geschwvor': return [P([[6, -3.6], [0, 0], [6, 3.6]], f), T(9, -5, o.props.zszahl || '4', 5)];
    case 'richtung': return [box(6.4, 6.4, '#000'), T(9.4, -5, o.props.zszeichen || 'R', 5)];
    case 'richtungvor': return [box(6.4, 6.4, '#fff'), T(9.4, -5, o.props.zszeichen || 'R', 5)];
    case 'gegengleis': return [box(6.4, 6.4, '#fff'), P([[0, -3.2], [6.4, 3.2], [0, 3.2]], '#000')];
    case 'mtafel': return [box(7, 7), R(1, -2.5, 5, 5, 'hatch')];
    case 'stumpf': return [box(7, 7), L(1.8, -1.4, 5.2, -1.4, 1), L(3.5, -1.4, 3.5, 2.2, 1)];
    default: return [];
  }
}

// ---------- Signalbefestigungen (Lageplan): Fuß/Mast je Art; Ausleger/Brücke separat ----------
export const BEFESTIGUNG = {
  mast: 'Mast (Standard)', zwei: 'Zwei oder mehr Masten', pfosten: 'Pfosten ohne separates Fundament', niedrig: 'Niedrige Befestigung',
  schiene: 'Am Schienenfuß', gleisabschluss: 'Am Gleisabschluss', decke: 'Deckenkonstruktion', wand: 'Wandkonstruktion', kettenwerk: 'Am Kettenwerk',
  ol: 'Andere Konstruktion (z. B. OL-Mast)', ausleger_l: 'Signalausleger, Stütze links', ausleger_m: 'Signalausleger, Stütze mittig', bruecke: 'Signalbrücke',
};

// ---------- Frei platzierbare Symbole ('sym'-Knoten) ----------
const TASTE = (t) => [C(0, 0, 5), ...(t === 'T' ? [L(-3, -2.4, 3, -2.4, 1.2), L(0, -2.4, 0, 3.4, 1.2)] : t === 'S' ? [T(0, 2, 'S', 7)] : [...X(0, 0, 3.4, 1)])];
const BUE_BAR = [L(-5, -5, -5, 5, 1.6), L(5, -5, 5, 5, 1.6)];
export const SYMS = {
  // Kabellageplan (819.9002 Abschn. 15)
  kabelschrank: { label: 'Kabelschrank', g: () => [R(-7, -4.5, 14, 9), L(-7, -4.5, 7, 4.5), L(-7, 4.5, 7, -4.5)] },
  schalthaus: { label: 'Schalthaus', g: () => [R(-9, -7, 18, 14), R(-7, -5, 14, 10), L(-7, -5, 7, 5), L(-7, 5, 7, -5)] },
  kabelverteiler: { label: 'Kabelverteiler / Gleisanschlussgehäuse', g: () => [C(0, 0, 4.4)] },
  kabelschacht: { label: 'Kabelschacht', g: () => [R(-3.4, -3.4, 6.8, 6.8)] },
  kabelmuffe: { label: 'Kabelmuffe', g: () => [L(-7, 0, 7, 0), R(-3.2, -1.6, 6.4, 3.2, '#000')] },
  weichensignal_x: { label: 'Weichensignal', g: () => [...X(0, -2, 4.4, 1.8), L(0, 2.4, 0, 7)] },
  weichenantrieb: { label: 'Weichenantrieb', g: () => [C(0, -3, 2.6), L(0, -0.4, 0, 6)] },
  // Bedieneinrichtungen (A01 Abschn. 2)
  saeule: { label: 'Örtliche Bedieneinrichtung (Säule)', g: () => [C(0, 0, 6.4), R(-3.8, -3.8, 7.6, 7.6)] },
  taster: { label: 'Taster (T)', g: () => TASTE('T') },
  schalter: { label: 'Schalter (S)', g: () => TASTE('S') },
  melder: { label: 'Melder', g: () => TASTE('X') },
  // Bahnübergang (Abschn. 20/21 und A01 Abschn. 12)
  bue_anlage: { label: 'BÜ-Anlage', g: () => [...BUE_BAR, L(-9, 0, 9, 0, 0.6)] },
  andreaskreuz: { label: 'Andreaskreuz am Mast', g: () => [C(0, -3, 1.8), L(-3.4, -0.4, 3.4, -0.4, 1), L(0, 0, 0, 6, 1)] },
  strassensignal: { label: 'Straßensignal (Lichtzeichen)', g: () => [C(0, -5, 2.1), P([[0, -2], [3, 6], [-3, 6]], '#000')] },
  strassensignal_pfeil: { label: 'Straßensignal mit Richtungspfeil', g: () => [C(0, -5, 2.1), P([[0, -2], [3, 6], [-3, 6]], '#000'), arrow('rechts', 2, 8.4, 3.2)] },
  schranke_rund: { label: 'Schrankenantrieb (rund, mit Gegengewichten)', g: () => [R(-6, -2.6, 4, 5.2), C(-2, 0, 0.1), R(-2, -0.8, 16, 1.6), R(-8, -2, 2, 4, '#000')] },
  schranke_eckig: { label: 'Schrankenantrieb (Rechteck)', g: () => [R(-6, -2.6, 4, 5.2), L(-2, 1.4, 14, 1.4, 1.6)] },
  fussgaengerakustik: { label: 'Fußgängerakustik', g: () => [C(2.4, 0, 2), P([[-5, 0], [0, -3.4], [0, 3.4]], '#fff')] },
  ruflautsprecher: { label: 'Ruf- und Lautsprechersäule', g: () => [C(-3, 0, 3), P([[2, 0], [8, -4], [8, 4]], '#fff')] },
  bue_schalthaus: { label: 'BÜ-/tReSi-Betonschalthaus', g: () => [R(-9, -7, 18, 14, 'hatch')] },
  bue_schaltschrank: { label: 'BÜ-Schaltschrank', g: () => [R(-7, -4.5, 14, 9), L(-7, -4.5, 7, 4.5), L(-7, 4.5, 7, -4.5)] },
  schutzgelaender: { label: 'Schutzgeländer', g: () => [L(-9, 0, 9, 0, 0.6), ...[-9, -3, 3, 9].map((x) => C(x, 0, 1.3, '#000'))] },
  // Ortung / Gefahrenmeldeanlagen (Abschn. 16)
  hoa: { label: 'Heißläufer-/Festbremsortungsanlage', g: () => [P([[-8, 0], [6, -3], [6, 3]], '#fff'), L(-10, 6, 10, 6, 1)] },
  windmelde: { label: 'Windmeldeanlage', g: () => [C(0, -7, 1.4), L(0, -5.6, 0, 5, 1), L(-5, 5, 5, 5, 1)] },
  luftstroemung: { label: 'Luftströmungsmeldeanlage', g: () => [R(-4, -4, 8, 8), arrow('unten', 0, 0, 3.4)] },
  flachstelle: { label: 'Flachstellenortungsanlage', g: () => [R(-6, -6, 12, 4), arrow('unten', -3, 2.6, 2.8), arrow('unten', 3, 2.6, 2.8)] },
  // GSM-R und Technik
  sendemast: { label: 'Sendemast (GSM-R, BTS)', g: () => [L(0, -2, 0, 7, 1.2), PL([[-3, -5], [-1.5, -3.6]], 0.9), PL([[3, -5], [1.5, -3.6]], 0.9), C(0, -3.4, 1)] },
  funk_anrm: { label: 'Funkanrückmelder', g: () => [C(0, 2, 2.6, '#000'), PL([[-2, -4], [0, -2.4], [2, -4]], 0.9)] },
  mast_punkt: { label: 'Technischer Punkt: Mast', g: () => [C(0, 0, 4, '#000')] },
  sonst_punkt: { label: 'Sonstiger technischer Punkt', g: () => [C(0, 0, 3.4)] },
  // LZB-Streckenübersicht (Abschn. 17)
  lzb_aus: { label: 'LZB-Ausschaltsignal', g: () => [diamond(0, 0, 7), R(-2.6, -3, 5.2, 1.6, '#000'), R(-2.6, 0, 5.2, 1.6, '#000')] },
  lzb_ein: { label: 'LZB-Einschaltsignal', g: () => [diamond(0, 0, 7), R(-2.6, -3, 5.2, 6, '#000'), R(-0.6, -1.2, 3.2, 2.4)] },
  linienleiterschleife: { label: 'Linienleiterschleife (Nummer)', g: () => [C(0, 0, 6)], text: true },
  speisegeraet: { label: 'Speisegerät', g: () => [R(-6, -6, 12, 12)] },
  verstaerker: { label: 'Verstärker', g: () => [R(-6, -6, 12, 12), PL([[-2, -4], [3, 0], [-2, 4]], 1)] },
  trennkasten: { label: 'Oberirdischer Trennkasten', g: () => [R(-5, -5, 10, 10)] },
  gleislaengenausgleich: { label: 'Gleislängen-Ausgleichsabschnitt', g: () => [P([[-6, -2], [6, -2], [5, 2], [3, 4], [0, 5], [-3, 4], [-5, 2]], '#fff')] },
  zaehlpfeile: { label: 'Zählpfeile', g: () => [arrow('rechts', -2, -3, 4), L(5, -3, 8, -3, 1), L(6.5, -4.5, 6.5, -1.5, 1), arrow('links', 2, 4, 4), L(-8, 4, -5, 4, 1)] },
  bereichskennungswechsel: { label: 'Bereichskennungswechsel', g: () => [L(-9, 0, -3, 0, 1), PL([[-3, -4], [-1, -4], [-1, 4], [-3, 4]], 1), PL([[3, -4], [1, -4], [1, 4], [3, 4]], 1), L(3, 0, 9, 0, 1)] },
  schleifenuebergang: { label: 'Schleifenübergang', g: () => [L(-8, -5, 8, -5, 1), L(-8, 5, 8, 5, 1), L(-5, 4, 5, -4, 1), L(-3, 0, 3, 0, 1)] },
};
// ---------- Gebäude und Stellwerks-Standorte (A01 Abschn. 2) ----------
export const BUILDINGS = {
  allgemein:  { label: 'Allgemeines Gebäude', fill: '#fff' },
  estwA:      { label: 'ESTW-A / elektr. Stellwerk ohne Bedieneinrichtung', fill: 'cross' },
  estwZ:      { label: 'ESTW-Z mit Bedienplatz', fill: 'cross', bar: true, dot: '#000' },
  estwUZ:     { label: 'ESTW-UZ mit Notbedienplatz', fill: 'cross', bar: true, dot: '#fff' },
  rstw:       { label: 'Relaisstellwerk mit Bedieneinrichtung (nicht fernsteuerbar)', fill: 'cross', bar: true, dot: '#000' },
  rstwFern:   { label: 'Relaisstellwerk mit Bedieneinrichtung (fernsteuerbar)', fill: 'cross', bar: true, dot: '#fff' },
  zeOhne:     { label: 'ESTW-Zentraleinheit ohne Bedienplatz (BPS abgesetzt)', fill: 'cross', slot: true },
  technik:    { label: 'Technik-Standort', fill: 'cross' },
  technikBed: { label: 'Technik-Standort am Bedien-Standort', fill: 'cross', bar: true, dot: '#000' },
  bedienStd:  { label: 'Bedien-Standort ohne Technik-Standort', fill: '#fff', bar: true, dot: '#000' },
  bedienTech: { label: 'Bedien-Standort am Technik-Standort', fill: 'cross', bar: true, dot: '#000' },
  bedienplatz: { label: 'Standard-Bedienplatz', fill: 'none', bar: true, dot: '#000', bare: true },
  notbedienplatz: { label: 'Not-Bedienplatz', fill: 'none', bar: true, dot: '#fff', bare: true },
  buesa:      { label: 'BÜSA-/tReSi-Schalteinrichtung', fill: 'cross', shape: 'oct', w: 14, h: 14 },
  objektcontroller: { label: 'Objektcontroller, Sonstige', fill: 'cross', w: 10, h: 10 },
};

// ---------- Schlösser und Schlüsselsperren (A01 Abschn. 10) ----------
const keyhole = (cx, cy, f) => [C(cx, cy - 1.6, 1.7, f), P([[cx - 1, cy - 0.6], [cx + 1, cy - 0.6], [cx + 2.2, cy + 4.6], [cx - 2.2, cy + 4.6]], f)];
export const SCHLUESSEL_ARTEN = { ssp_aussen: 'Schlüsselsperre außen (Betriebspersonal)', ssp_innen: 'Schlüsselsperre innen (LST-Personal)', schloss: 'Schloss', rhg: 'Gekuppeltes Riegelschloss (RHg)' };
export function schluesselPrims(art, aufgeschlossen) {
  const f = aufgeschlossen ? '#fff' : '#000';
  if (art === 'ssp_innen') return [R(-5, -7, 10, 14), ...keyhole(0, -0.8, f)];
  if (art === 'schloss') return keyhole(0, -1.4, f);
  if (art === 'rhg') return [...keyhole(-9, -1.4, '#fff'), R(-4.4, -6.5, 2.4, 13, '#000'), T(-0.2, 0.6, '(', 9), ...keyhole(4.6, -1.4, '#000'), T(9.4, 0.6, ')', 9)];
  return [C(0, 0, 6.6), ...keyhole(0, -0.8, f)];
}

// ---------- Ortung und Zugeinwirkung auf dem Gleis (A01 Abschn. 13; u = entlang, v = seitlich) ----------
export const ONTRACK = {
  Schienenkontakt: (o) => [P([[-2.8, 1], [2.8, 1], [0, 5.6]], '#000'), T(5.4, 5.4, o.props.name || '', 5, 'start')],
  IsolSchiene: (o) => [PL([[-5.4, -4], [-7.4, -4], [-7.4, 0]], 1.2), PL([[5.4, -4], [7.4, -4], [7.4, 0]], 1.2), P([[-2.8, 1], [2.8, 1], [0, 5.6]], '#000'), T(5.4, 5.4, o.props.name || '', 5, 'start')],
  GSK: (o) => (o.props.art === 'tf' ? [PL([[1.4, -5], [-1.4, -2.6], [-1.4, 2.6], [1.4, 5]], 1.5), C(-1.4, 0, 1.2, '#000'), T(0, 9.4, o.props.name || '', 5)] : [L(0, -5, 0, 5, 1.7), L(0, 4.2, 4.6, 4.2, 1.7), T(0, 9.4, o.props.name || '', 5)]),
  Schleife: (o) => { const n = Math.max(1, Math.min(3, num(o.props.anzahl, 1))), out = []; for (let i = 0; i < n; i++) { const cx = (i - (n - 1) / 2) * 9; out.push(R(cx - 4, -3.5, 8, 7), L(cx - 4, -3.5, cx + 4, 3.5, 0.9), L(cx - 4, 3.5, cx + 4, -3.5, 0.9)); } return [...out, T(0, 9, o.props.name || '', 5)]; },
};
