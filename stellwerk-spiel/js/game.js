// Spiellogik: Gleisnetz, Fahrstraßen, Züge, Wertung. Ohne Bildschirm testbar.

export const MODI = {
  einfach: { name: 'Einfach', umstellzeit: 2, durchrutschweg: false, kette: true },
  bahnnah: { name: 'Bahnnah', umstellzeit: 5, durchrutschweg: true, kette: false },
};

const kmh = v => v / 3.6;
export const zeitZuSek = t => { const [h, m] = t.split(':').map(Number); return h * 3600 + m * 60; };
export const uhr = (s, sek = false) => {
  s = Math.max(0, Math.floor(s));
  const p = n => String(n).padStart(2, '0');
  return p(Math.floor(s / 3600) % 24) + ':' + p(Math.floor(s / 60) % 60) + (sek ? ':' + p(s % 60) : '');
};

// ---------- Gleisnetz ----------
export function baueNetz(d) {
  const nodes = {};
  for (const [id, [x, y]] of Object.entries(d.nodes)) nodes[id] = { id, x, y, edges: [] };
  const edges = {};
  for (const [a0, b0, laenge] of d.edges) {
    let a = nodes[a0], b = nodes[b0];
    if (a.x > b.x) [a, b] = [b, a];
    const dx = b.x - a.x, dy = b.y - a.y;
    const diag = dy !== 0;
    const e = {
      id: a.id + '-' + b.id, a, b,
      len: laenge || Math.round(Math.hypot(dx, dy) * d.massstab),
      vmax: kmh(diag ? 60 : 120), diag, strecke: !!laenge,
      lock: null, belegt: null,
    };
    edges[e.id] = e; a.edges.push(e); b.edges.push(e);
  }
  // Weichen: Knoten mit drei Kanten; die Seite mit zwei Kanten ist die Spitze.
  for (const n of Object.values(nodes)) {
    if (n.edges.length !== 3) continue;
    const re = n.edges.filter(e => e.a === n), li = n.edges.filter(e => e.b === n);
    const opts = re.length === 2 ? re : li;
    const gerade = opts.find(e => !e.diag) || opts[0];
    n.weiche = { opts, lage: gerade, gerade, bisZeit: 0, sperre: new Set(), name: 'W' + n.id };
  }
  const signale = {};
  for (const s of d.signals) {
    const n = nodes[s.node];
    signale[s.id] = { ...s, n, fs: null };
    (n.signale ||= {})[s.dir] = signale[s.id];
  }
  const grenzen = {};
  for (const g of d.grenzen) { const n = nodes[g.node]; grenzen[g.id] = { ...g, n }; n.grenze = grenzen[g.id]; }
  const gleise = {};
  for (const g of d.gleise) {
    const e = edges[g.edge[0] + '-' + g.edge[1]] || edges[g.edge[1] + '-' + g.edge[0]];
    gleise[g.nr] = { ...g, e }; e.gleis = g.nr;
  }
  return { nodes, edges, signale, grenzen, gleise };
}

const ende = (e, dir) => (dir > 0 ? e.b : e.a);
// Kanten, die von Knoten n in Richtung dir weiterführen
const vorwaerts = (n, dir) => n.edges.filter(e => (dir > 0 ? e.a === n : e.b === n));

// Kante, die ein Zug bei aktueller Weichenlage nimmt (null = Ende, false = Weiche falsch)
function naechsteKante(n, dir, kommtVon) {
  const v = vorwaerts(n, dir);
  if (!v.length) return null;
  if (v.length === 2) return n.weiche.lage;
  if (n.weiche && kommtVon && n.weiche.opts.includes(kommtVon) && n.weiche.lage !== kommtVon) return false;
  return v[0];
}

// ---------- Fahrstraßen ----------
// Alle Fahrwege von einem Startsignal bis zum nächsten gleichgerichteten Signal oder zu einer Ausfahrgrenze.
export function fahrwege(netz, sig) {
  const out = [];
  const lauf = (n, pfad) => {
    for (const e of vorwaerts(n, sig.dir)) {
      const m = ende(e, sig.dir);
      const p = [...pfad, e];
      if (m.signale?.[sig.dir]) out.push({ start: sig, ziel: { art: 'sig', id: m.signale[sig.dir].id, n: m }, pfad: p });
      else if (m.grenze) { if (m.grenze.aus === sig.dir) out.push({ start: sig, ziel: { art: 'grenze', id: m.grenze.id, n: m }, pfad: p }); }
      else if (p.length < 30) lauf(m, p);
    }
  };
  lauf(sig.n, []);
  for (const w of out) {
    w.dir = sig.dir;
    w.weichen = weichenFuer(sig.n, w.pfad, sig.dir);
    w.abzweig = w.pfad.some(e => e.diag);
    w.laenge = w.pfad.reduce((s, e) => s + e.len, 0);
  }
  return out.sort((a, b) => a.abzweig - b.abzweig || a.laenge - b.laenge);
}

function weichenFuer(n0, pfad, dir) {
  const w = new Map();
  let n = n0, vorher = null;
  for (const e of pfad) {
    if (n.weiche) {
      if (n.weiche.opts.includes(e)) w.set(n, e);
      else if (vorher && n.weiche.opts.includes(vorher)) w.set(n, vorher);
    }
    vorher = e; n = ende(e, dir);
  }
  if (n.weiche && vorher && n.weiche.opts.includes(vorher)) w.set(n, vorher);
  return w;
}

// Durchrutschweg: eine Kante hinter dem Zielsignal, Weiche bevorzugt in gerader Lage.
function durchrutschweg(w) {
  if (w.ziel.art !== 'sig') return null;
  const n = w.ziel.n, v = vorwaerts(n, w.dir);
  if (!v.length) return null;
  const kandidaten = n.weiche && v.length === 2 ? [n.weiche.lage, ...v.filter(e => e !== n.weiche.lage)] : v;
  return kandidaten.map(e => ({ pfad: [e], weichen: weichenFuer(n, [e], w.dir) }));
}

export class Spiel {
  constructor(daten, modus = 'einfach') {
    this.d = daten;
    this.modus = modus;
    this.m = MODI[modus];
    this.netz = baueNetz(daten);
    this.zeit = zeitZuSek(daten.start);
    this.fs = new Set();
    this.zuege = [];
    this.meldungen = [];
    this.punkte = 0;
    this.fertig = [];
    this.nr = 0;
    this.plan = daten.fahrplan.map((f, i) => {
      const art = daten.zugarten[f.art];
      const halt = !f.durch;
      const t = zeitZuSek(halt ? f.an : f.durch);
      return {
        i, ...f, halt, art, tAn: t, tAb: halt ? zeitZuSek(f.ab) : t,
        tEin: t - (halt ? 170 : 120), status: 'erwartet', zug: null,
      };
    });
    this.ende = Math.max(...this.plan.map(p => p.tAb)) + 600;
  }

  melde(text, art = 'info') {
    this.meldungen.unshift({ t: this.zeit, text, art });
    if (this.meldungen.length > 60) this.meldungen.pop();
  }

  // ----- Fahrstraßen -----
  ziele(sig) {
    // Erreichbare Ziele mit gültigem Fahrweg (einfach: auch über mehrere Signale)
    const res = new Map();
    const tiefe = this.m.kette ? 4 : 1;
    const lauf = (s, kette, t) => {
      for (const w of fahrwege(this.netz, s)) {
        const k = [...kette, w];
        if (!res.has(w.ziel.id)) res.set(w.ziel.id, k);
        if (w.ziel.art === 'sig' && t > 1) lauf(this.netz.signale[w.ziel.id], k, t - 1);
      }
    };
    lauf(sig, [], tiefe);
    return res;
  }

  pruefe(w, eigene = new Set()) {
    // Gibt null zurück, wenn der Fahrweg eingestellt werden kann, sonst den Grund.
    const frei = (e, uebernahme) => {
      if (e.belegt) return `Gleis ${this.kname(e)} ist besetzt (${e.belegt.zn})`;
      if (e.lock && !eigene.has(e.lock.fs) && !(uebernahme && e.lock.art === 'dw' && e.lock.fs.ziel.id === w.start.id))
        return `Gleis ${this.kname(e)} gehört schon zu einer anderen Fahrstraße`;
      return null;
    };
    if (w.start.fs && !eigene.has(w.start.fs)) return `Signal ${w.start.id} hat schon eine Fahrstraße`;
    for (const e of w.pfad) { const g = frei(e, true); if (g) return g; }
    for (const [n, e] of w.weichen) {
      if (n.weiche.lage === e) continue;
      if ([...n.weiche.sperre].some(fs => !eigene.has(fs) && !(fs.ziel.id === w.start.id && fs.dwWeichen?.has(n) && !fs.weichen.has(n))))
        return `Weiche ${n.id} ist in einer anderen Fahrstraße verschlossen`;
      if (n.edges.some(k => k.belegt)) return `Weiche ${n.id} ist besetzt`;
    }
    return null;
  }

  stelleFahrstrasse(startId, zielId) {
    const sig = this.netz.signale[startId];
    const kette = this.ziele(sig).get(zielId);
    if (!kette) return `Von ${startId} gibt es keinen Fahrweg nach ${this.zielName(zielId)}.`;
    // jeden Teil mit allen möglichen Fahrwegen probieren
    const gesetzt = [];
    let fehler = null;
    for (const teil of kette) {
      const alle = fahrwege(this.netz, teil.start).filter(w => w.ziel.id === teil.ziel.id);
      let ok = null;
      for (const w of alle) {
        const g = this.pruefe(w);
        if (g) { fehler ||= g; continue; }
        let dw = null;
        if (this.m.durchrutschweg) {
          const opts = durchrutschweg(w);
          if (opts) {
            dw = opts.find(o => !this.pruefe({ ...w, pfad: o.pfad, weichen: o.weichen }));
            if (!dw) { fehler = `Durchrutschweg hinter Signal ${w.ziel.id} ist nicht frei`; continue; }
          }
        }
        ok = { w, dw }; break;
      }
      if (!ok) { gesetzt.forEach(fs => this.loese(fs, true)); return fehler || 'Fahrstraße nicht möglich.'; }
      gesetzt.push(this.lege(ok.w, ok.dw));
      fehler = null;
    }
    const z = gesetzt.at(-1).ziel;
    this.melde(`Fahrstraße ${startId} → ${z.art === 'sig' ? 'Signal ' + z.id : this.zielName(z.id)} eingestellt`, 'ok');
    return null;
  }

  lege(w, dw) {
    const fs = { id: ++this.nr, ...w, dw: dw?.pfad || [], dwWeichen: dw?.weichen || new Map(), zustand: 'stellt', befahren: false };
    let umstellen = false;
    for (const e of fs.pfad) e.lock = { fs, art: 'fs' };
    for (const e of fs.dw) e.lock = { fs, art: 'dw' };
    for (const [n, e] of [...fs.weichen, ...fs.dwWeichen]) {
      for (const alt of n.weiche.sperre) if (alt.ziel.id === fs.start.id) { alt.dwWeichen.delete(n); n.weiche.sperre.delete(alt); }
      n.weiche.sperre.add(fs);
      if (n.weiche.lage !== e) { n.weiche.lage = e; n.weiche.bisZeit = this.zeit + this.m.umstellzeit; umstellen = true; }
    }
    fs.bereit = this.zeit + (umstellen ? this.m.umstellzeit : 1);
    fs.start.fs = fs;
    this.fs.add(fs);
    return fs;
  }

  loese(fs, sofort = false) {
    for (const e of [...fs.pfad, ...fs.dw]) if (e.lock?.fs === fs) e.lock = null;
    for (const [n] of [...fs.weichen, ...fs.dwWeichen]) n.weiche.sperre.delete(fs);
    if (fs.start.fs === fs) fs.start.fs = null;
    this.fs.delete(fs);
  }

  // Fahrstraße von Hand auflösen
  aufloesen(sigId) {
    const sig = this.netz.signale[sigId];
    const fs = sig.fs;
    if (!fs) return 'Keine Fahrstraße an diesem Signal.';
    if (fs.pfad.some(e => e.belegt)) return 'Die Fahrstraße ist schon befahren.';
    const naht = this.zuege.find(z => z.naechstesSignal === sig && z.v > 1);
    if (naht && this.modus === 'bahnnah') {
      sig.fs = null; // Signal sofort auf Halt
      fs.aufloesenUm = this.zeit + 60;
      this.melde(`Signal ${sig.id} auf Halt. Fahrstraße löst sich in 60 s auf (Zug ${naht.zn} nähert sich).`, 'warn');
      return null;
    }
    this.loese(fs);
    this.melde(`Fahrstraße ab ${sig.id} aufgelöst`);
    return null;
  }

  stelleWeiche(nodeId) {
    const n = this.netz.nodes[nodeId];
    if (!n?.weiche) return 'Das ist keine Weiche.';
    if (n.weiche.sperre.size) return `Weiche ${n.id} ist in einer Fahrstraße verschlossen.`;
    if (n.edges.some(e => e.belegt)) return `Weiche ${n.id} ist besetzt.`;
    n.weiche.lage = n.weiche.opts.find(e => e !== n.weiche.lage);
    n.weiche.bisZeit = this.zeit + this.m.umstellzeit;
    return null;
  }

  signalFahrt(sig) {
    const fs = sig.fs;
    return !!(fs && fs.zustand === 'frei' && !fs.befahren);
  }

  // Signalbegriff nach Ks-System: Hp 0, Ks 1, Ks 2, dazu Zs 3 (Geschwindigkeit) und Zs 3v (Ankündigung)
  begriff(sig) {
    const fs = sig.fs;
    if (!fs || fs.befahren) return { b: 'Hp0' };
    if (fs.zustand === 'stellt') return { b: 'Hp0', stellt: true };
    const zs3 = fs.abzweig ? 6 : null;
    if (fs.ziel.art !== 'sig') return { b: 'Ks1', zs3 };
    const naechstes = this.netz.signale[fs.ziel.id];
    if (!this.signalFahrt(naechstes)) return { b: 'Ks2', zs3 };
    const zs3v = naechstes.fs.abzweig ? 6 : null;
    return { b: 'Ks1', zs3, zs3v, blink: !!zs3v };
  }

  zielName(id) {
    const g = this.netz.grenzen[id];
    return g ? g.name : 'Signal ' + id;
  }
  kname(e) { return e.gleis ? e.gleis : e.id.replace('-', '–'); }

  // ----- Züge -----
  setzeZug(p) {
    const g = this.netz.grenzen[p.von];
    const e = vorwaerts(g.n, g.ein)[0];
    if (e.belegt || (e.lock && e.lock.fs.dir !== g.ein)) return false;
    const a = p.art;
    const z = {
      zn: p.zn, art: p.art, plan: p, dir: g.ein, len: a.laenge, vmax: kmh(a.vmax), acc: a.acc, dec: a.dec,
      segs: [{ e, dir: g.ein, s0: 0 }], kopf: a.laenge + 5, v: kmh(80),
      halt: p.halt, zustand: 'fahrt', warteRot: 0, wartetMeldung: false, naechstesSignal: null, imBahnhof: false,
    };
    this.zuege.push(z);
    p.zug = z; p.status = 'unterwegs';
    p.verspEin = Math.max(0, this.zeit - p.tEin);
    return true;
  }

  // Blick nach vorn: Abstand zum nächsten Halt und Geschwindigkeitsbegrenzungen
  vorschau(z) {
    const letzt = z.segs.at(-1);
    let rest = letzt.s0 + letzt.e.len - z.kopf;
    let e = letzt.e, n = ende(e, z.dir), dist = rest;
    let halt = Infinity, grenzen = [];
    z.naechstesSignal = null;
    if (z.halt && e.gleis) halt = Math.min(halt, dist - 20);
    for (let i = 0; i < 25 && dist < 3000; i++) {
      const s = n.signale?.[z.dir];
      if (s && !z.naechstesSignal) z.naechstesSignal = s;
      if (s && !this.signalFahrt(s)) { halt = Math.min(halt, dist - 10); break; }
      if (n.grenze && n.grenze.aus === z.dir) break;
      const k = naechsteKante(n, z.dir, e);
      if (!k) { halt = Math.min(halt, dist - 5); break; }
      grenzen.push([dist, k.vmax]);
      if (z.halt && k.gleis) halt = Math.min(halt, dist + k.len - 20);
      e = k; dist += k.len; n = ende(k, z.dir);
    }
    return { halt, grenzen };
  }

  schrittZug(z, dt) {
    if (z.zustand === 'halt') {
      if (this.zeit >= z.abfahrt) {
        z.zustand = 'fahrt'; z.halt = false;
      } else return;
    }
    const { halt, grenzen } = this.vorschau(z);
    let vz = z.vmax;
    for (const s of z.segs) vz = Math.min(vz, s.e.vmax);
    for (const [d, vl] of grenzen) vz = Math.min(vz, Math.sqrt(vl * vl + 2 * z.dec * Math.max(0, d)));
    if (halt < Infinity) vz = Math.min(vz, Math.sqrt(2 * z.dec * Math.max(0, halt)));
    if (z.v < vz) z.v = Math.min(vz, z.v + z.acc * dt);
    else z.v = Math.max(vz, z.v - z.dec * 1.6 * dt);
    let ds = z.v * dt;
    if (halt < Infinity) ds = Math.min(ds, Math.max(0, halt));
    if (halt < 1 && z.v < 0.6) { z.v = 0; ds = 0; }

    if (ds === 0 && z.v === 0) {
      const letzt = z.segs.at(-1);
      if (z.halt && letzt.e.gleis && halt < 2) {
        z.zustand = 'halt'; z.gleis = letzt.e.gleis;
        z.abfahrt = Math.max(this.zeit + 30, z.plan.tAb);
        z.plan.ankunft = this.zeit;
        if (z.gleis !== z.plan.gleis) { this.punkte -= 2; this.melde(`${z.zn} hält auf Gleis ${z.gleis} statt ${z.plan.gleis} (Gleiswechsel, −2)`, 'warn'); }
        return;
      }
      z.warteRot += dt;
      if (z.naechstesSignal && z.warteRot > 3 && !z.wartetMeldung) {
        z.wartetMeldung = true;
        const s = z.naechstesSignal;
        const text = s.art === 'aus' ? `${z.zn} ist abfahrbereit an Signal ${s.id}` : `${z.zn} wartet vor Signal ${s.id}`;
        this.melde(text, s.art === 'aus' ? 'info' : 'warn');
      }
      const min = Math.floor(z.warteRot / 60);
      if (z.naechstesSignal?.art === 'ein' && min > (z.strafMin || 0)) { z.strafMin = min; this.punkte -= 1; }
      return;
    }
    if (z.v > 0.5) z.wartetMeldung = false;
    this.bewege(z, ds);
  }

  bewege(z, ds) {
    z.kopf += ds;
    for (;;) {
      const letzt = z.segs.at(-1);
      const endeS = letzt.s0 + letzt.e.len;
      if (z.kopf <= endeS) break;
      const n = ende(letzt.e, z.dir);
      // Signal passiert
      const s = n.signale?.[z.dir];
      if (s) this.signalPassiert(z, s);
      if (n.grenze && n.grenze.aus === z.dir) { this.zugAus(z); return; }
      const k = naechsteKante(n, z.dir, letzt.e);
      if (k === false) { this.entgleist(z, n); return; }
      if (!k) { z.kopf = endeS; z.v = 0; return; }
      z.segs.push({ e: k, dir: z.dir, s0: endeS });
    }
    // Zugschluss: geräumte Kanten freigeben
    const schluss = z.kopf - z.len;
    while (z.segs.length > 1 && z.segs[0].s0 + z.segs[0].e.len < schluss) {
      const alt = z.segs.shift();
      this.raeume(alt.e);
    }
  }

  signalPassiert(z, s) {
    const fs = s.fs;
    if (fs) { fs.befahren = true; s.fs = null; }
    if (s.art === 'aus' && !z.ausGemessen) {
      z.ausGemessen = true;
      const versp = this.zeit - z.plan.tAb;
      z.plan.versp = Math.max(0, versp);
      const min = versp / 60;
      const p = min <= 1 ? 10 : min <= 3 ? 6 : min <= 5 ? 3 : 0;
      this.punkte += p;
      z.plan.punkte = p;
      if (min > 1) this.melde(`${z.zn} fährt mit ${Math.round(min)} min Verspätung ab`, 'warn');
    }
  }

  raeume(e) {
    const l = e.lock;
    if (l && l.fs.befahren) {
      const fs = l.fs;
      e.lock = null;
      for (const [n] of fs.weichen) if (!n.edges.some(k => k.lock?.fs === fs && k.lock.art === 'fs')) n.weiche.sperre.delete(fs);
      if (!fs.pfad.some(k => k.lock?.fs === fs)) this.loese(fs);
    }
  }

  zugAus(z) {
    for (const s of z.segs) this.raeume(s.e);
    this.zuege = this.zuege.filter(x => x !== z);
    z.plan.status = 'fertig';
    if (!z.ausGemessen) { z.plan.versp = Math.max(0, this.zeit - z.plan.tAb - 120); }
    this.fertig.push(z.plan);
  }

  entgleist(z, n) {
    z.v = 0; z.zustand = 'entgleist';
    this.punkte -= 50;
    this.melde(`${z.zn} hat Weiche ${n.id} aufgefahren! (−50)`, 'fehler');
  }

  schritt(dt) {
    this.zeit += dt;
    for (const fs of this.fs) {
      if (fs.zustand === 'stellt' && this.zeit >= fs.bereit) fs.zustand = 'frei';
      if (fs.aufloesenUm && this.zeit >= fs.aufloesenUm && !fs.pfad.some(e => e.belegt)) { this.loese(fs); this.melde('Fahrstraße aufgelöst'); }
    }
    for (const p of this.plan) if (p.status === 'erwartet' && this.zeit >= p.tEin) this.setzeZug(p);
    for (const z of this.zuege) if (z.zustand !== 'entgleist') this.schrittZug(z, dt);
    // Belegung neu berechnen
    for (const e of Object.values(this.netz.edges)) e.belegt = null;
    for (const z of this.zuege) for (const s of z.segs) s.e.belegt = z;
  }

  get vorbei() { return this.plan.every(p => p.status === 'fertig') || this.zeit > this.ende; }

  bilanz() {
    const f = this.fertig;
    const puenktlich = f.filter(p => (p.versp || 0) <= 180).length;
    return { zuege: f.length, gesamt: this.plan.length, puenktlich, quote: f.length ? Math.round(puenktlich / f.length * 100) : 0, punkte: this.punkte };
  }

  // Lage eines Punktes s auf Zug z als Gitterkoordinaten
  punkt(z, s) {
    for (const g of z.segs) {
      if (s >= g.s0 - 0.01 && s <= g.s0 + g.e.len + 0.01) return lage(g.e, (s - g.s0) / g.e.len, g.dir);
    }
    const g = s < z.segs[0].s0 ? z.segs[0] : z.segs.at(-1);
    return lage(g.e, s < g.s0 ? 0 : 1, g.dir);
  }
}

// Bei Streckenkanten (lang, aber kurz gezeichnet) liegt der sichtbare Teil am Bahnhofsende.
export function lage(e, f, dir) {
  f = Math.min(1, Math.max(0, f));
  let t = dir > 0 ? f : 1 - f; // Anteil von a nach b
  if (e.strecke) {
    const sicht = 600 / e.len;
    const amBahnhofB = !e.a.grenze;
    t = amBahnhofB ? Math.max(0, (t - (1 - sicht)) / sicht) : Math.min(1, t / sicht);
  }
  return [e.a.x + (e.b.x - e.a.x) * t, e.a.y + (e.b.y - e.a.y) * t];
}
