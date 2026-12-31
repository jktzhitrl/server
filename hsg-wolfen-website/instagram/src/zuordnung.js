// Zuordnung von Instagram-Beiträgen zu den Mannschaften der HSG Wolfen 2000.
//
// Ein Beitrag wird anhand seiner Beschreibung (Text + Hashtags) zugeordnet.
// Am zuverlässigsten sind die Kurz-Hashtags (#1maenner, #wjd, #mjc2 …) – siehe README.
// Passt die Automatik einmal nicht, hilft die Liste MANUELL ganz unten.

/** Alle Mannschaften. `seite` = es gibt eine Teamseite auf der Website (slug = #team-<slug>). */
export const TEAMS = [
  { slug: '1-maenner', label: '1. Männer', seite: true },
  { slug: '2-maenner', label: '2. Männer', seite: true },
  { slug: 'frauen', label: 'Frauen', seite: true },
  { slug: 'maennliche-a-jugend', label: 'männl. A-Jugend', seite: true },
  { slug: 'maennliche-b-jugend', label: 'männl. B-Jugend', seite: false },
  { slug: 'maennliche-c-jugend', label: 'männl. C-Jugend', seite: true },
  { slug: 'maennliche-c-jugend-2', label: 'männl. C-Jugend II', seite: true },
  { slug: 'maennliche-d-jugend', label: 'männl. D-Jugend', seite: false },
  { slug: 'maennliche-e-jugend', label: 'männl. E-Jugend', seite: true },
  { slug: 'weibliche-c-jugend', label: 'weibl. C-Jugend', seite: true },
  { slug: 'weibliche-d-jugend', label: 'weibl. D-Jugend', seite: true },
  { slug: 'weibliche-e-jugend', label: 'weibl. E-Jugend', seite: true },
  { slug: 'f-jugend', label: 'F-Jugend', seite: true },
  { slug: 'bambinis', label: 'Bambinis', seite: true },
];

/**
 * Handarbeit: Beitrags-Kürzel (aus dem Link instagram.com/p/<KÜRZEL>/ oder /reel/<KÜRZEL>/)
 *   → Liste von Team-Slugs   (ersetzt die automatische Zuordnung)
 *   → []                     (keinem Team zuordnen, nur unter News zeigen)
 *   → 'ausblenden'           (gar nicht auf der Website zeigen)
 * Beispiel:
 *   'C1a2B3c4D5e': ['frauen'],
 *   'DAbCdEfGhIj': ['maennliche-c-jugend', 'maennliche-c-jugend-2'],
 *   'Cxyz0987654': 'ausblenden',
 */
export const MANUELL = {
};

// ---------------------------------------------------------------------------

/** Kleinbuchstaben, Umlaute ausgeschrieben, Gedankenstriche vereinheitlicht. */
export function normalisieren(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[–—‑]/g, '-')
    .replace(/\s+/g, ' ');
}

const JUGEND_M = ['a', 'b', 'c', 'd', 'e'];
const JUGEND_W = ['c', 'd', 'e'];

// „männliche C-Jugend“, „männl. C-Jugend“, „mJC“, „#mjc“
const maennlich = (b) => [
  new RegExp(`maennl(?:ich(?:e[nrs]?)?|\\.)?\\s*${b}[\\s-]*jugend`),
  new RegExp(`(?:^|[^a-z0-9])#?mj${b}(?![a-z])`),
];
// „weibliche D-Jugend“, „weibl. D-Jugend“, „wJD“, „#wjd“, „D-Mädchen“/„D-Mädels“
const weiblich = (b) => [
  new RegExp(`weibl(?:ich(?:e[nrs]?)?|\\.)?\\s*${b}[\\s-]*jugend`),
  new RegExp(`(?:^|[^a-z0-9])#?wj${b}(?![a-z])`),
  new RegExp(`(?:^|[^a-z0-9])${b}[\\s-]*(?:maedchen|maedels)`),
];

const C2 = [/(?:^|[^a-z0-9])#?mjc\s?(?:2|ii)(?![a-z0-9])/, /c[\s-]*jugend\s*(?:ii|2)(?![a-z0-9])/, /zweite[n]?\s+c[\s-]*jugend/];

const HINWEIS_W = /maedels|maedchen|woelfinnen|spielerinnen|torhueterinnen/;
const HINWEIS_M = /(?:^|[^a-z])(?:jungs|jungen|woelfe|spieler)(?![a-z])/;

const ERSTE = [
  /(?:^|[^0-9a-z])1\.?\s*(?:maenner|herren)/, /erste[nr]?\s+(?:maenner|herren)/,
  /#(?:1maenner|1herren|ersteherren|erstemaenner)/, /maenner[\s-]*oberliga|oberliga[\s-]*(?:maenner|herren)/,
];
const ZWEITE = [/(?:^|[^0-9a-z])2\.?\s*(?:maenner|herren)/, /zweite[nr]?\s+(?:maenner|herren)/, /#(?:2maenner|2herren)/];
const FRAUEN_KLAR = [/frauenmannschaft|damenmannschaft/, /#(?:frauen|damen|1frauen)(?![a-z])/, /(?:^|[^0-9a-z])1\.?\s*frauen/];
const FRAUEN = [/(?:^|[^a-z])(?:frauen|damen)(?![a-z])/];
const MAENNER_ALLGEMEIN = /(?:^|[^a-z])(?:maenner|herren)(?:mannschaft)?(?![a-z])/;
const F_JUGEND = [/(?:^|[^a-z])f[\s-]*jugend/, /#fjugend|#minis(?![a-z])|(?:^|[^a-z])minis(?![a-z])/];
const BAMBINIS = [/bambini/];

const passt = (muster, n) => muster.some((m) => m.test(n));

/** Automatische Zuordnung: Text → Liste von Team-Slugs (Reihenfolge wie TEAMS). */
export function teamsErkennen(text) {
  const n = normalisieren(text);
  const treffer = new Set();

  for (const b of JUGEND_M) if (passt(maennlich(b), n)) treffer.add(`maennliche-${b}-jugend`);
  for (const b of JUGEND_W) if (passt(weiblich(b), n)) treffer.add(`weibliche-${b}-jugend`);
  if (passt(C2, n)) {
    treffer.add('maennliche-c-jugend-2');
    // „C-Jugend II“ allein meint nicht die 1. C-Jugend
    if (!/maennl(?:ich(?:e[nrs]?)?|\.)?\s*c[\s-]*jugend(?!\s*(?:ii|2))|#?mjc(?!\s?(?:2|ii))/.test(n)) treffer.delete('maennliche-c-jugend');
  }

  // „C-Jugend“ ohne männlich/weiblich: über Hinweise wie „Jungs“/„Mädels“ entscheiden
  for (const m of n.matchAll(/(?:^|[^a-z])([a-f])[\s-]*jugend/g)) {
    const b = m[1];
    if (b === 'f') continue;
    const schon = [...treffer].some((s) => s.endsWith(`-${b}-jugend`) || (b === 'c' && s === 'maennliche-c-jugend-2'));
    if (schon) continue;
    const w = HINWEIS_W.test(n), mm = HINWEIS_M.test(n);
    if (w && !mm && JUGEND_W.includes(b)) treffer.add(`weibliche-${b}-jugend`);
    else if (mm && !w && JUGEND_M.includes(b)) treffer.add(`maennliche-${b}-jugend`);
    else if (!JUGEND_W.includes(b) && JUGEND_M.includes(b)) treffer.add(`maennliche-${b}-jugend`); // A/B/D gibt es nur männlich
  }

  if (passt(F_JUGEND, n)) treffer.add('f-jugend');
  if (passt(BAMBINIS, n)) treffer.add('bambinis');

  const jugend = treffer.size > 0;
  if (passt(ERSTE, n)) treffer.add('1-maenner');
  if (passt(ZWEITE, n)) treffer.add('2-maenner');
  if (passt(FRAUEN_KLAR, n) || (!jugend && passt(FRAUEN, n))) treffer.add('frauen');
  // „unsere Männer“ ohne Nummer und ohne Jugend → 1. Männer
  if (!jugend && !treffer.has('1-maenner') && !treffer.has('2-maenner') && MAENNER_ALLGEMEIN.test(n)) treffer.add('1-maenner');

  return TEAMS.map((t) => t.slug).filter((s) => treffer.has(s));
}

/** Endgültige Zuordnung inkl. Handarbeit. Gibt null zurück, wenn der Beitrag ausgeblendet werden soll. */
export function zuordnen(kuerzel, text, manuell = MANUELL) {
  if (kuerzel && Object.prototype.hasOwnProperty.call(manuell, kuerzel)) {
    const m = manuell[kuerzel];
    if (m === 'ausblenden') return null;
    const gueltig = new Set(TEAMS.map((t) => t.slug));
    return (Array.isArray(m) ? m : [m]).filter((s) => gueltig.has(s));
  }
  return teamsErkennen(text);
}
