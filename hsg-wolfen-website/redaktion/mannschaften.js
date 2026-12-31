// Reiter „Mannschaften“: Teamseiten pflegen (Kopf, Trainingszeiten, Trainerteam, Mannschaftsfoto, Kader).
// Speichert inhalte/mannschaften.json und neue Fotos in inhalte/bilder/ – in einem Commit.

import { dateiLesen, committen, verkleinern, bildUrl, bildMerken, meldung } from './github.js';

const DATEI = 'inhalte/mannschaften.json';
const BILDORDNER = 'inhalte/bilder';
const ANGABEN = ['Position', 'Größe', 'Im Verein seit'];

const $ = (id) => document.getElementById(id);
let alle = null;          // ganze Datei { hinweis, teams }
let slug = '';            // gewählte Mannschaft
let entwurf = null;       // Arbeitskopie der gewählten Mannschaft
let neueBilder = new Map(); // pfad → Blob (noch nicht gespeichert)
let geaendert = false;
let zaehler = 0;

const kopie = (x) => JSON.parse(JSON.stringify(x));
function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = String(text);
  return e;
}
function knopf(text, titel, aktion, { aus = false, klasse = '' } = {}) {
  const k = el('button', klasse, text);
  k.type = 'button'; k.title = titel; k.disabled = aus;
  k.addEventListener('click', aktion);
  return k;
}
function markieren(wert = true) {
  geaendert = wert;
  $('m-geaendert').hidden = !wert;
}
function feld(beschriftung, wert, setzen, { mehrzeilig = false, platzhalter = '', hilfe = '' } = {}) {
  const w = el('div');
  const id = 'mf-' + (++zaehler);
  const l = el('label', null, beschriftung); l.htmlFor = id;
  if (hilfe) l.append(' ', el('small', null, hilfe));
  const i = el(mehrzeilig ? 'textarea' : 'input');
  if (!mehrzeilig) i.type = 'text';
  if (mehrzeilig) i.style.minHeight = '80px';
  i.id = id; i.value = wert || ''; i.placeholder = platzhalter;
  i.addEventListener('input', () => { setzen(i.value); markieren(); });
  w.append(l, i);
  return w;
}

// ------------------------------------------------------------------ Bausteine

/** Bild auswählen / entfernen. wert = Pfad im Repository ('' = kein Bild). */
function bildFeld(wert, setzen, { klein = false, maxBreite = 1600, leerText = 'kein Foto', name = 'foto' } = {}) {
  const box = el('div', 'bildfeld' + (klein ? ' klein' : ''));
  const zeigen = (pfad) => {
    box.replaceChildren();
    if (pfad) {
      const img = el('img'); img.alt = '';
      if (neueBilder.has(pfad)) img.src = URL.createObjectURL(neueBilder.get(pfad));
      else bildUrl(pfad).then((u) => { img.src = u; });
      box.append(img);
    } else box.append(el('div', 'leer-bild', leerText));
    const datei = el('input'); datei.type = 'file'; datei.accept = 'image/*'; datei.hidden = true;
    datei.addEventListener('change', async () => {
      const f = datei.files[0]; if (!f) return;
      try {
        const blob = await verkleinern(f, maxBreite);
        const neu = `${BILDORDNER}/${slug}-${name}-${Date.now().toString(36)}.jpg`;
        neueBilder.set(neu, blob);
        setzen(neu); markieren(); zeigen(neu);
      } catch (e) { meldung('m-meldung', 'fehler', e.message); }
    });
    const spalte = el('div', 'reihe');
    spalte.append(datei, knopf(pfad ? 'Anderes Foto' : 'Foto wählen', 'Foto auswählen', () => datei.click(), { klasse: 'klein' }));
    if (pfad) spalte.append(knopf('Entfernen', 'Foto entfernen', () => { setzen(''); markieren(); zeigen(''); }, { klasse: 'klein gefahr' }));
    box.append(spalte);
  };
  zeigen(wert);
  return box;
}

/** Liste mit Zeilen (z. B. Trainingszeiten): Felder bearbeiten, verschieben, löschen, hinzufügen. */
function listenEditor(liste, felder, neu, hinzuText) {
  const box = el('div');
  const zeichnen = () => {
    box.replaceChildren();
    liste.forEach((eintrag, i) => {
      const z = el('div', 'zeile');
      z.style.gridTemplateColumns = felder.map((f) => f.breite || '1fr').join(' ') + ' auto';
      felder.forEach((f) => {
        const inp = el('input'); inp.type = 'text'; inp.value = eintrag[f.key] || ''; inp.placeholder = f.platzhalter || '';
        inp.setAttribute('aria-label', f.platzhalter || f.key);
        inp.addEventListener('input', () => { eintrag[f.key] = inp.value; markieren(); });
        z.append(inp);
      });
      const pf = el('div', 'pfeile');
      pf.append(
        knopf('↑', 'nach oben', () => { [liste[i - 1], liste[i]] = [liste[i], liste[i - 1]]; markieren(); zeichnen(); }, { aus: i === 0 }),
        knopf('↓', 'nach unten', () => { [liste[i + 1], liste[i]] = [liste[i], liste[i + 1]]; markieren(); zeichnen(); }, { aus: i === liste.length - 1 }),
        knopf('✕', 'entfernen', () => { liste.splice(i, 1); markieren(); zeichnen(); }, { klasse: 'gefahr' }),
      );
      z.append(pf);
      box.append(z);
    });
    box.append(knopf('+ ' + hinzuText, hinzuText, () => { liste.push(neu()); markieren(); zeichnen(); box.querySelector('.zeile:last-of-type input')?.focus(); }, { klasse: 'klein' }));
  };
  zeichnen();
  return box;
}

function abschnitt(titel, hilfe) {
  const s = el('section');
  s.append(el('h2', null, titel));
  if (hilfe) s.append(el('p', 'hilfe', hilfe));
  return s;
}

// ------------------------------------------------------------------ Kader

const angabe = (p, k) => ((p.angaben || []).find((x) => x.k === k) || {}).v || '';
function angabeSetzen(p, k, v) {
  const rest = (p.angaben || []).filter((x) => x.k !== k && !ANGABEN.includes(x.k));
  const werte = Object.fromEntries(ANGABEN.map((a) => [a, a === k ? v : angabe(p, a)]));
  p.angaben = [...ANGABEN.filter((a) => werte[a]).map((a) => ({ k: a, v: werte[a] })), ...rest];
}

function kaderEditor() {
  const box = el('div');
  const gruppen = entwurf.kader;
  const zeichnen = () => {
    box.replaceChildren();
    gruppen.forEach((g, gi) => {
      const gb = el('div', 'gruppe-box');
      const kopf = el('div', 'gruppenkopf');
      const name = el('input'); name.type = 'text'; name.value = g.gruppe || ''; name.placeholder = 'Gruppe, z. B. Torhüter';
      name.setAttribute('aria-label', 'Name der Gruppe');
      name.addEventListener('input', () => { g.gruppe = name.value; markieren(); });
      const pf = el('div', 'pfeile');
      pf.append(
        knopf('↑', 'Gruppe nach oben', () => { [gruppen[gi - 1], gruppen[gi]] = [gruppen[gi], gruppen[gi - 1]]; markieren(); zeichnen(); }, { aus: gi === 0 }),
        knopf('↓', 'Gruppe nach unten', () => { [gruppen[gi + 1], gruppen[gi]] = [gruppen[gi], gruppen[gi + 1]]; markieren(); zeichnen(); }, { aus: gi === gruppen.length - 1 }),
        knopf('✕', 'Gruppe löschen', () => {
          if (g.personen.length && !confirm(`Gruppe „${g.gruppe}“ mit ${g.personen.length} Personen löschen?`)) return;
          gruppen.splice(gi, 1); markieren(); zeichnen();
        }, { klasse: 'gefahr' }),
      );
      kopf.append(name, pf);
      gb.append(kopf);
      g.personen.forEach((p, pi) => {
        const zeile = el('div', 'person');
        zeile.append(bildFeld(p.foto, (v) => { p.foto = v; }, { klein: true, maxBreite: 600, leerText: 'Wappen', name: 'spieler' }));
        const felder = el('div', 'felder');
        const eingabe = (titel, wert, setzen, klasse = '') => {
          const w = el('label', klasse); w.style.margin = '0'; w.style.fontWeight = '400';
          const t = el('span', 'feld-titel', titel);
          const i = el('input'); i.type = 'text'; i.value = wert || '';
          i.addEventListener('input', () => { setzen(i.value); markieren(); });
          w.append(t, i); return w;
        };
        felder.append(
          eingabe('Name', p.name, (v) => { p.name = v; }),
          eingabe('Nr.', p.nummer, (v) => { p.nummer = v; }),
          eingabe('Position', angabe(p, 'Position'), (v) => angabeSetzen(p, 'Position', v)),
          eingabe('Größe', angabe(p, 'Größe'), (v) => angabeSetzen(p, 'Größe', v)),
          eingabe('Im Verein seit', angabe(p, 'Im Verein seit'), (v) => angabeSetzen(p, 'Im Verein seit', v)),
          eingabe('Zusatz über dem Namen (optional, z. B. „Kapitän“)', p.hinweis, (v) => { p.hinweis = v; }, 'breit'),
        );
        const ppf = el('div', 'pfeile');
        ppf.append(
          knopf('↑', 'nach oben', () => { [g.personen[pi - 1], g.personen[pi]] = [g.personen[pi], g.personen[pi - 1]]; markieren(); zeichnen(); }, { aus: pi === 0 }),
          knopf('↓', 'nach unten', () => { [g.personen[pi + 1], g.personen[pi]] = [g.personen[pi], g.personen[pi + 1]]; markieren(); zeichnen(); }, { aus: pi === g.personen.length - 1 }),
          knopf('✕', 'Person entfernen', () => { g.personen.splice(pi, 1); markieren(); zeichnen(); }, { klasse: 'gefahr' }),
        );
        zeile.append(felder, ppf);
        gb.append(zeile);
      });
      gb.append(knopf('+ Person hinzufügen', 'Person hinzufügen', () => {
        g.personen.push({ name: '', nummer: '', foto: '', hinweis: '', angaben: [] }); markieren(); zeichnen();
        const alleZeilen = box.querySelectorAll('.gruppe-box')[gi].querySelectorAll('.person');
        alleZeilen[alleZeilen.length - 1]?.querySelector('input[type=text]')?.focus();
      }, { klasse: 'klein' }));
      box.append(gb);
    });
    box.append(knopf('+ Gruppe hinzufügen', 'Gruppe hinzufügen', () => { gruppen.push({ gruppe: '', personen: [] }); markieren(); zeichnen(); }, { klasse: 'klein' }));
  };
  zeichnen();
  return box;
}

// ------------------------------------------------------------------ Formular

function formularZeigen() {
  const ziel = $('m-formular');
  ziel.replaceChildren();
  const d = entwurf;

  const kopf = abschnitt('Kopf der Teamseite');
  kopf.append(
    feld('Name der Mannschaft', d.name, (v) => { d.name = v; }),
    feld('Liga / Untertitel', d.liga, (v) => { d.liga = v; }, { platzhalter: 'z. B. Männer Oberliga' }),
    feld('Kurztext', d.text, (v) => { d.text = v; }, { mehrzeilig: true }),
    feld('Hinweis-Kasten', d.hinweis, (v) => { d.hinweis = v; }, { mehrzeilig: true, hilfe: '(leer lassen = kein Hinweis; z. B. „Trainingszeiten werden gerade aktualisiert“)' }),
  );
  const fl = el('label', null, 'Großes Foto oben'); kopf.append(fl, bildFeld(d.foto, (v) => { d.foto = v; }, { name: 'kopf' }));
  ziel.append(kopf);

  const tr = abschnitt('Trainingszeiten', 'Leer = „Noch nicht eingetragen – bitte im Sportbüro erfragen.“');
  tr.append(listenEditor(d.training, [
    { key: 'tag', platzhalter: 'Tag, z. B. Montag', breite: '1fr' },
    { key: 'zeit', platzhalter: 'Uhrzeit, z. B. 18:30 – 20:00 Uhr', breite: '1.3fr' },
    { key: 'ort', platzhalter: 'Halle, z. B. Wolfen-Krondorf', breite: '1.6fr' },
  ], () => ({ tag: '', zeit: '', ort: '' }), 'Trainingszeit hinzufügen'));
  ziel.append(tr);

  const tt = abschnitt('Trainerteam');
  tt.append(listenEditor(d.trainer, [
    { key: 'rolle', platzhalter: 'Rolle, z. B. Trainer', breite: '1fr' },
    { key: 'name', platzhalter: 'Name', breite: '2fr' },
  ], () => ({ rolle: '', name: '' }), 'Person hinzufügen'));
  ziel.append(tt);

  const ms = abschnitt('Die Mannschaft', 'Mannschaftsfoto mit Aufstellung. Ohne Foto und ohne Reihen wird der Bereich nicht angezeigt.');
  const mf = el('label', null, 'Mannschaftsfoto');
  const mfBox = el('div');
  const mfZeigen = () => { mfBox.replaceChildren(bildFeld(d.mannschaftsfoto, (v) => { d.mannschaftsfoto = v; }, { name: 'mannschaft' })); };
  mfZeigen();
  const gleich = knopf('Gleiches Foto wie oben verwenden', 'Kopf-Foto übernehmen', () => { d.mannschaftsfoto = d.foto; markieren(); mfZeigen(); }, { klasse: 'klein' });
  gleich.style.marginTop = '8px';
  ms.append(mf, mfBox, gleich,
    feld('Fotonachweis', d.fotonachweis, (v) => { d.fotonachweis = v; }, { platzhalter: 'z. B. Foto: Max Mustermann' }));
  const rl = el('label', null, 'Aufstellung (von links nach rechts)');
  ms.append(rl, listenEditor(d.reihen, [
    { key: 'reihe', platzhalter: 'z. B. Hintere Reihe', breite: '1fr' },
    { key: 'namen', platzhalter: 'Namen, mit Komma getrennt', breite: '3fr' },
  ], () => ({ reihe: '', namen: '' }), 'Reihe hinzufügen'));
  ziel.append(ms);

  const kd = abschnitt('Kader', 'Spielerinnen und Spieler mit Foto, Rückennummer und Angaben, in Gruppen. Ohne Personen wird der Kader nicht angezeigt.');
  kd.append(kaderEditor());
  ziel.append(kd);
}

function teamWaehlen(neu) {
  if (geaendert && !confirm('Die Änderungen an dieser Mannschaft sind noch nicht gespeichert. Trotzdem wechseln?')) {
    $('m-team').value = slug; return;
  }
  slug = neu;
  const d = kopie(alle.teams[slug]);
  for (const k of ['training', 'trainer', 'reihen', 'kader']) if (!Array.isArray(d[k])) d[k] = [];
  d.kader.forEach((g) => { if (!Array.isArray(g.personen)) g.personen = []; });
  entwurf = d;
  neueBilder = new Map();
  markieren(false);
  meldung('m-meldung');
  formularZeigen();
}

// ------------------------------------------------------------------ Speichern

function bereinigt(d) {
  const t = (x) => String(x || '').trim();
  return {
    ...d,
    name: t(d.name), liga: t(d.liga), text: t(d.text), hinweis: t(d.hinweis), fotonachweis: t(d.fotonachweis),
    training: d.training.map((z) => ({ tag: t(z.tag), zeit: t(z.zeit), ort: t(z.ort) })).filter((z) => z.tag || z.zeit || z.ort),
    trainer: d.trainer.map((z) => ({ rolle: t(z.rolle), name: t(z.name) })).filter((z) => z.rolle || z.name),
    reihen: d.reihen.map((z) => ({ reihe: t(z.reihe), namen: t(z.namen) })).filter((z) => z.reihe || z.namen),
    kader: d.kader.map((g) => ({
      gruppe: t(g.gruppe),
      personen: g.personen.map((p) => ({ ...p, name: t(p.name), nummer: t(p.nummer), hinweis: t(p.hinweis),
        angaben: (p.angaben || []).map((x) => ({ k: t(x.k), v: t(x.v) })).filter((x) => x.k && x.v) })).filter((p) => p.name),
    })).filter((g) => g.gruppe || g.personen.length),
  };
}

const bilderVon = (d) => [d.foto, d.mannschaftsfoto, ...(d.kader || []).flatMap((g) => (g.personen || []).map((p) => p.foto))].filter(Boolean);

async function speichern() {
  const d = bereinigt(entwurf);
  if (!d.name) return meldung('m-meldung', 'fehler', 'Bitte einen Namen für die Mannschaft angeben.');
  const leereGruppe = d.kader.find((g) => g.personen.length && !g.gruppe);
  if (leereGruppe) return meldung('m-meldung', 'fehler', 'Bitte jeder Kader-Gruppe einen Namen geben (z. B. „Torhüter“).');
  const neu = { ...alle, teams: { ...alle.teams, [slug]: d } };
  const benutzt = new Set(Object.values(neu.teams).flatMap(bilderVon));
  const schreiben = [{ pfad: DATEI, text: JSON.stringify(neu, null, 1) + '\n' }];
  for (const [pfad, blob] of neueBilder) if (benutzt.has(pfad)) schreiben.push({ pfad, blob });
  // Fotos, die nach der Änderung nirgends mehr gebraucht werden, löschen
  const loeschen = bilderVon(alle.teams[slug]).filter((p) => !benutzt.has(p) && p.startsWith(BILDORDNER + '/'));
  $('m-speichern').disabled = true;
  meldung('m-meldung', 'info', 'Wird gespeichert …');
  try {
    await committen(`Mannschaft ${d.name} über die Redaktionsseite aktualisiert`, schreiben, loeschen);
    for (const s of schreiben) if (s.blob) bildMerken(s.pfad, s.blob);
    alle = neu;
    teamWaehlen(slug);
    meldung('m-meldung', 'ok', `Gespeichert! In ein paar Minuten ist die Teamseite „${d.name}“ auf der Website aktuell.`);
  } catch (e) {
    meldung('m-meldung', 'fehler', 'Nicht gespeichert: ' + e.message);
  } finally {
    $('m-speichern').disabled = false;
  }
}

// ------------------------------------------------------------------ Start

let gestartet = false;
export async function mannschaftenStarten() {
  const text = await dateiLesen(DATEI);
  if (!text) throw new Error('Die Datei mit den Mannschaftsdaten (inhalte/mannschaften.json) fehlt im Repository.');
  alle = JSON.parse(text);
  const auswahl = $('m-team');
  const vorher = slug;
  auswahl.replaceChildren(...Object.entries(alle.teams).map(([s, t]) => { const o = el('option', null, t.name || s); o.value = s; return o; }));
  geaendert = false;
  teamWaehlen(vorher && alle.teams[vorher] ? vorher : Object.keys(alle.teams)[0]);
  auswahl.value = slug;
  if (gestartet) return;
  gestartet = true;
  auswahl.addEventListener('change', () => teamWaehlen(auswahl.value));
  $('m-speichern').addEventListener('click', speichern);
  $('m-verwerfen').addEventListener('click', () => {
    if (!geaendert || confirm('Alle nicht gespeicherten Änderungen an dieser Mannschaft verwerfen?')) { geaendert = false; teamWaehlen(slug); }
  });
  window.addEventListener('beforeunload', (e) => { if (geaendert) { e.preventDefault(); e.returnValue = ''; } });
}
