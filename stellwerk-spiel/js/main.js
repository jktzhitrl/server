// Bedienung: Start, Spielschleife, Maus/Touch, Zugliste, Meldungen.
import { Spiel, MODI, uhr } from './game.js';
import { Bild } from './render.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const merk = (k, v) => { try { if (v === undefined) return localStorage.getItem('stw-' + k); localStorage.setItem('stw-' + k, v); } catch (e) { return null; } };

let daten, spiel, bild, tempo = 1, letzte = 0, wahl = null, laeuft = false;

async function lade() {
  const r = await fetch('data/rosslau.json');
  daten = await r.json();
  $('hinweis').textContent = daten.hinweis;
  const m = merk('modus') || 'einfach';
  document.querySelector(`input[name=modus][value=${m}]`).checked = true;
}

function starte() {
  const modus = document.querySelector('input[name=modus]:checked').value;
  merk('modus', modus);
  spiel = new Spiel(daten, modus);
  if (!bild) bild = new Bild($('bild'), spiel); else { bild.s = spiel; bild.passe(); }
  $('modus').textContent = MODI[modus].name;
  wahl = null; zeigeWahl();
  setzeTempo(1);
  $('start').hidden = true; $('ende').hidden = true;
  laeuft = true;
  spiel.melde(`Dienstbeginn im Stellwerk ${daten.name}. Modus: ${MODI[modus].name}.`);
}

function setzeTempo(t) {
  tempo = t;
  for (const b of document.querySelectorAll('#tempo button')) b.setAttribute('aria-pressed', String(+b.dataset.t === t));
}

// ---------- Auswahl von Start und Ziel ----------
function waehleStart(sigId) {
  const sig = spiel.netz.signale[sigId];
  wahl = { sig: sigId, ziele: spiel.ziele(sig) };
  zeigeWahl();
}

function zeigeWahl(text) {
  const leiste = $('wahl');
  bild && (bild.auswahl = wahl?.sig || null, bild.ziele = wahl?.ziele || new Map(), bild.zielGleis = new Map());
  if (wahl && bild) {
    const sig = spiel.netz.signale[wahl.sig];
    for (const g of Object.values(spiel.netz.gleise)) {
      const zielSig = (sig.dir > 0 ? g.e.b : g.e.a).signale?.[sig.dir];
      if (zielSig && wahl.ziele.has(zielSig.id)) bild.zielGleis.set(g.nr, zielSig.id);
    }
  }
  if (!wahl) { leiste.hidden = !text; $('wahlText').textContent = text || ''; $('fsAus').hidden = true; return; }
  const sig = spiel.netz.signale[wahl.sig];
  leiste.hidden = false;
  if (sig.fs) {
    $('wahlText').textContent = `Signal ${sig.id}: Fahrstraße steht.`;
    $('fsAus').hidden = false;
  } else {
    $('fsAus').hidden = true;
    $('wahlText').textContent = wahl.ziele.size
      ? `Start: Signal ${sig.id}. Jetzt Ziel antippen (gelb markiert).`
      : `Von Signal ${sig.id} gibt es gerade kein Ziel.`;
  }
}

function tippe(t) {
  if (!spiel) return;
  if (!t) { wahl = null; zeigeWahl(); return; }
  if (t.art === 'weiche') {
    const f = spiel.stelleWeiche(t.id);
    zeigeWahl(f || `Weiche ${t.id} wird umgestellt.`);
    return;
  }
  if (wahl && !spiel.netz.signale[wahl.sig].fs) {
    let ziel = null;
    if ((t.art === 'sig' || t.art === 'grenze') && wahl.ziele.has(t.id)) ziel = t.id;
    if (t.art === 'gleis') ziel = bild.zielGleis.get(t.id) || null;
    if (ziel) {
      const f = spiel.stelleFahrstrasse(wahl.sig, ziel);
      wahl = null;
      zeigeWahl(f || '');
      if (f) spiel.melde(f, 'warn');
      return;
    }
  }
  if (t.art === 'sig') {
    if (wahl?.sig === t.id) { wahl = null; zeigeWahl(); return; }
    waehleStart(t.id);
    return;
  }
  wahl = null; zeigeWahl();
}

// ---------- Zeiger: tippen, ziehen, zwei Finger zoomen ----------
function zeiger() {
  const c = $('bild');
  const p = new Map();
  let bewegt = 0, abstand = 0;
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId);
    p.set(e.pointerId, [e.offsetX, e.offsetY]);
    bewegt = 0;
    if (p.size === 2) { const [a, b] = [...p.values()]; abstand = Math.hypot(a[0] - b[0], a[1] - b[1]); }
  });
  c.addEventListener('pointermove', e => {
    if (!p.has(e.pointerId) || !bild) return;
    const alt = p.get(e.pointerId), neu = [e.offsetX, e.offsetY];
    p.set(e.pointerId, neu);
    if (p.size === 1) {
      bewegt += Math.abs(neu[0] - alt[0]) + Math.abs(neu[1] - alt[1]);
      if (bewegt > 8) bild.schiebe(neu[0] - alt[0], neu[1] - alt[1]);
    } else if (p.size === 2) {
      bewegt = 99;
      const [a, b] = [...p.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (abstand) bild.zoom(d / abstand, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      abstand = d;
    }
  });
  const los = e => {
    if (!p.has(e.pointerId)) return;
    p.delete(e.pointerId);
    if (p.size === 0 && bewegt <= 8 && bild && e.type === 'pointerup') tippe(bild.treffer(e.offsetX, e.offsetY));
    if (p.size < 2) abstand = 0;
  };
  c.addEventListener('pointerup', los);
  c.addEventListener('pointercancel', los);
  c.addEventListener('wheel', e => { e.preventDefault(); bild?.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.offsetX, e.offsetY); }, { passive: false });
}

// ---------- Seitenleiste ----------
function status(p) {
  const z = p.zug;
  if (p.status === 'erwartet') return spiel.zeit >= p.tEin ? ['Strecke belegt, wartet', 'warn'] : ['erwartet', ''];
  if (p.status === 'fertig') {
    const v = Math.round((p.versp || 0) / 60);
    return [v > 1 ? `ausgefahren, +${v} min` : 'ausgefahren, pünktlich', v > 3 ? 'warn' : 'ok'];
  }
  if (!z) return ['', ''];
  if (z.zustand === 'entgleist') return ['entgleist', 'fehler'];
  if (z.zustand === 'halt') return [`hält auf Gleis ${z.gleis}, ab ${uhr(z.abfahrt)}`, 'ok'];
  if (z.v < 0.1 && z.naechstesSignal) return [z.naechstesSignal.art === 'aus' ? `abfahrbereit an ${z.naechstesSignal.id}` : `wartet vor ${z.naechstesSignal.id}`, 'warn'];
  return [`fährt, ${Math.round(z.v * 3.6)} km/h`, ''];
}

let listeTakt = 0;
function liste() {
  const sichtbar = spiel.plan.filter(p => p.status !== 'fertig' || spiel.zeit - (p.fertigUm ||= spiel.zeit) < 120)
    .sort((a, b) => a.tAn - b.tAn).slice(0, 12);
  $('zuege').innerHTML = sichtbar.map(p => {
    const [st, art] = status(p);
    const ziel = spiel.zielName(p.nach), von = spiel.zielName(p.von);
    const zeit = p.halt ? `an ${uhr(p.tAn)} · ab ${uhr(p.tAb)}` : `durch ${uhr(p.tAn)}`;
    const klickbar = p.zug && p.zug.naechstesSignal && !p.zug.naechstesSignal.fs && p.zug.zustand !== 'entgleist';
    return `<li class="${art}"><button type="button" ${klickbar ? `data-sig="${esc(p.zug.naechstesSignal.id)}"` : 'disabled'}>
<span class="zn"><b class="art ${esc(p.zn.split(' ')[0].toLowerCase())}">${esc(p.zn.split(' ')[0])}</b> ${esc(p.zn.split(' ')[1])}</span>
<span class="weg">${esc(von)} → ${esc(ziel)}</span>
<span class="plan">Gleis ${esc(p.gleis)} · ${zeit}</span>
<span class="st">${esc(st)}</span></button></li>`;
  }).join('');
  $('meldungen').innerHTML = spiel.meldungen.slice(0, 14).map(m => `<li class="${m.art}"><time>${uhr(m.t)}</time> ${esc(m.text)}</li>`).join('');
  const b = spiel.bilanz();
  $('punkte').textContent = b.punkte;
  $('quote').textContent = b.zuege ? b.quote + ' %' : '–';
}

// ---------- Schleife ----------
function takt(t) {
  const dt = Math.min(0.25, (t - letzte) / 1000 || 0);
  letzte = t;
  if (spiel && laeuft) {
    let rest = dt * tempo;
    while (rest > 0) { const h = Math.min(0.1, rest); spiel.schritt(h); rest -= h; }
    $('uhr').textContent = uhr(spiel.zeit, true);
    if ((listeTakt += dt) > 0.4) { listeTakt = 0; liste(); if (wahl) { wahl.ziele = spiel.ziele(spiel.netz.signale[wahl.sig]); zeigeWahl(); } }
    if (spiel.vorbei) zeigeEnde();
  }
  if (bild) bild.male(t);
  requestAnimationFrame(takt);
}

function zeigeEnde() {
  laeuft = false;
  liste();
  const b = spiel.bilanz();
  $('endeText').innerHTML = `<b>${b.punkte}</b> Punkte · ${b.puenktlich} von ${b.zuege} Zügen pünktlich (höchstens 3 min) · ${b.quote} %`;
  $('ende').hidden = false;
}

// ---------- Start ----------
addEventListener('DOMContentLoaded', async () => {
  zeiger();
  new ResizeObserver(() => bild && bild.groesse()).observe($('bild'));
  $('los').addEventListener('click', starte);
  $('nochmal').addEventListener('click', () => { $('ende').hidden = true; $('start').hidden = false; });
  $('menue').addEventListener('click', () => { laeuft = false; $('start').hidden = false; $('los').textContent = 'Neu starten'; $('weiter').hidden = !spiel; });
  $('weiter').addEventListener('click', () => { $('start').hidden = true; laeuft = true; });
  $('hilfeKnopf').addEventListener('click', () => { $('hilfe').hidden = false; });
  $('hilfeZu').addEventListener('click', () => { $('hilfe').hidden = true; });
  $('tempo').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setzeTempo(+b.dataset.t); });
  $('fsAus').addEventListener('click', () => { const f = spiel.aufloesen(wahl.sig); wahl = null; zeigeWahl(f || ''); });
  $('wahlZu').addEventListener('click', () => { wahl = null; zeigeWahl(); });
  $('mitte').addEventListener('click', () => bild?.passe());
  $('plus').addEventListener('click', () => bild?.zoom(1.25, bild.w / 2, bild.h / 2));
  $('minus').addEventListener('click', () => bild?.zoom(0.8, bild.w / 2, bild.h / 2));
  $('leisteKnopf').addEventListener('click', () => document.body.classList.toggle('leiste-offen'));
  $('zuege').addEventListener('click', e => { const b = e.target.closest('button[data-sig]'); if (b) { waehleStart(b.dataset.sig); document.body.classList.remove('leiste-offen'); } });
  addEventListener('keydown', e => {
    if (e.target.closest('input,button') && e.key === ' ') return;
    if (e.key === 'Escape') { wahl = null; zeigeWahl(); }
    if (e.key === ' ') { e.preventDefault(); setzeTempo(tempo ? 0 : 1); }
    if ('1248'.includes(e.key) && e.key) setzeTempo(+e.key);
  });
  await lade();
  window.__stw = () => ({ bild, spiel, wahl }); // für automatische Tests
  window.__bildPunkt = (gx, gy) => bild ? bild.zuBild([gx, gy]) : null;
  requestAnimationFrame(takt);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
});
