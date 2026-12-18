// Zeichnet das Gleisbild auf ein Canvas. Weltkoordinaten = Gitter der Daten.
import { lage } from './game.js';

const F = {
  grund: '#1b2320', raster: '#222c28', gleis: '#7f8c86', fs: '#3fd46e', dw: '#2c8a4c', belegt: '#ff4f40',
  text: '#dfe7e3', leise: '#93a29b', bahnsteig: '#3a4742', wasser: '#1f4f6e', gebaeude: '#4a5650',
  rot: '#ff4f40', gruen: '#3fd46e', wahl: '#ffd23f', zug: '#f4f7f5', zugText: '#14201b',
};

export class Bild {
  constructor(canvas, spiel) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.s = spiel;
    this.cam = { x: 22, y: 4, z: 30 }; // Mitte in Gitter, Pixel pro Einheit
    this.auswahl = null; this.ziele = new Map(); this.puls = 0;
    this.groesse();
    this.passe();
  }
  groesse() {
    const r = this.c.getBoundingClientRect(), d = devicePixelRatio || 1;
    this.w = r.width; this.h = r.height; this.dpr = d;
    this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d);
  }
  passe() {
    const ns = Object.values(this.s.netz.nodes);
    const x0 = Math.min(...ns.map(n => n.x)) - 4.5, x1 = Math.max(...ns.map(n => n.x)) + 8;
    const y0 = Math.min(...ns.map(n => n.y)) - 3, y1 = Math.max(...ns.map(n => n.y)) + 3;
    this.cam.x = (x0 + x1) / 2; this.cam.y = (y0 + y1) / 2;
    this.cam.z = Math.max(8, Math.min(this.w / (x1 - x0), this.h / (y1 - y0)));
  }
  zuBild([gx, gy]) { return [(gx - this.cam.x) * this.cam.z + this.w / 2, (gy - this.cam.y) * this.cam.z + this.h / 2]; }
  zuWelt(px, py) { return [(px - this.w / 2) / this.cam.z + this.cam.x, (py - this.h / 2) / this.cam.z + this.cam.y]; }
  zoom(f, px, py) {
    const [wx, wy] = this.zuWelt(px, py);
    this.cam.z = Math.max(8, Math.min(140, this.cam.z * f));
    const [nx, ny] = this.zuWelt(px, py);
    this.cam.x += wx - nx; this.cam.y += wy - ny;
  }
  schiebe(dx, dy) { this.cam.x -= dx / this.cam.z; this.cam.y -= dy / this.cam.z; }

  // Signale stehen rechts vom Gleis in Fahrtrichtung und sind wie im Lageplan abgeklappt:
  // Mast vom Gleis weg, Schirm am Ende. Maße in Gittereinheiten entlang dieser Achse.
  static MASS = { fuss: 0.16, mast: 0.3, schirm: 0.78, breite: 0.44, ziffer: 0.3 };
  signalPos(sig) {
    const n = sig.n, M = Bild.MASS, k = this.ikon();
    return [n.x, n.y + sig.dir * (M.fuss + M.mast + M.schirm / 2) * k];
  }
  // Maßstab der Signalbilder: beim Herauszoomen nicht kleiner als lesbar
  ikon() { return Math.max(1, 20 / this.cam.z); }

  // Trefferprüfung: Signal, Grenze, Gleis (Bahnsteig) oder Weiche
  treffer(px, py) {
    const r = Math.max(22, this.cam.z * 0.45);
    const nah = (p) => { const [x, y] = this.zuBild(p); return Math.hypot(x - px, y - py); };
    let best = null;
    const nimm = (d, t) => { if (d < r && (!best || d < best.d)) best = { d, ...t }; };
    for (const s of Object.values(this.s.netz.signale)) nimm(nah(this.signalPos(s)), { art: 'sig', id: s.id });
    for (const g of Object.values(this.s.netz.grenzen)) if (g.aus) nimm(nah(this.grenzPos(g)), { art: 'grenze', id: g.id });
    for (const n of Object.values(this.s.netz.nodes)) if (n.weiche) nimm(nah([n.x, n.y]) * 1.25, { art: 'weiche', id: n.id });
    if (best) return best;
    for (const g of Object.values(this.s.netz.gleise)) {
      const e = g.e, [ax, ay] = this.zuBild([e.a.x, e.a.y]), [bx] = this.zuBild([e.b.x, e.b.y]);
      if (px > ax && px < bx && Math.abs(py - ay) < Math.max(26, this.cam.z * 0.8)) return { art: 'gleis', id: g.nr };
    }
    return null;
  }
  grenzPos(g) { return [g.n.x + (g.n.x < 5 ? -0.2 : 0.2), g.n.y]; }

  male(t) {
    const x = this.x, s = this.s, z = this.cam.z;
    this.puls = (Math.sin(t / 180) + 1) / 2;
    x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    x.fillStyle = F.grund; x.fillRect(0, 0, this.w, this.h);
    const L = (p, q) => { const a = this.zuBild(p), b = this.zuBild(q); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); };

    // Elbe und Gebäude
    const dk = s.d.deko;
    if (dk?.elbe) {
      const [a] = this.zuBild([dk.elbe[0], 0]), [b] = this.zuBild([dk.elbe[1], 0]);
      x.fillStyle = F.wasser; x.fillRect(a, 0, b - a, this.h);
      this.text('Elbe', [(dk.elbe[0] + dk.elbe[1]) / 2, 7.4], F.leise, 0.42, 'center');
    }
    for (const g of Object.values(s.netz.gleise)) {
      const e = g.e, y = e.a.y + g.seite * 0.62;
      const [ax, ay] = this.zuBild([e.a.x + 0.4, y - 0.17]), [bx, by] = this.zuBild([e.b.x - 0.4, y + 0.17]);
      x.fillStyle = F.bahnsteig; x.fillRect(ax, ay, bx - ax, by - ay);
      this.text('Gleis ' + g.nr, [(e.a.x + e.b.x) / 2, e.a.y + g.seite * 1.25], F.text, 0.42, 'center');
    }
    if (dk?.gebaeude) {
      const [ax, ay] = this.zuBild([dk.gebaeude[0], 5.75]), [bx, by] = this.zuBild([dk.gebaeude[1], 6.55]);
      x.fillStyle = F.gebaeude; x.fillRect(ax, ay, bx - ax, by - ay);
      this.text('Empfangsgebäude', [(dk.gebaeude[0] + dk.gebaeude[1]) / 2, 6.15], F.text, 0.34, 'center');
    }
    this.text(s.d.name, [18, -0.7], F.text, 0.7, 'center', true);

    // Gleise
    x.lineCap = 'round';
    const breit = Math.max(3, z * 0.16);
    for (const e of Object.values(s.netz.edges)) {
      let a = [e.a.x, e.a.y], b = [e.b.x, e.b.y];
      // Weichen: abliegender Strang mit Lücke
      const kurz = (n, p, q) => {
        if (!n.weiche || !n.weiche.opts.includes(e) || n.weiche.lage === e) return p;
        const f = 0.35 / Math.hypot(q[0] - p[0], q[1] - p[1]);
        return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      };
      const a2 = kurz(e.a, a, b), b2 = kurz(e.b, b, a);
      let farbe = F.gleis;
      if (e.belegt) farbe = F.belegt;
      else if (e.lock?.art === 'fs') farbe = F.fs;
      else if (e.lock?.art === 'dw') farbe = F.dw;
      x.strokeStyle = farbe; x.lineWidth = breit;
      if (e.strecke) x.setLineDash([z * 0.5, z * 0.25]);
      x.beginPath(); L(a2, b2); x.stroke(); x.setLineDash([]);
    }
    // Weichen in Bewegung blinken, Weichen markieren
    for (const n of Object.values(s.netz.nodes)) {
      if (!n.weiche) continue;
      const [px, py] = this.zuBild([n.x, n.y]);
      const laeuft = s.zeit < n.weiche.bisZeit;
      if (laeuft && this.puls > 0.5) { x.fillStyle = F.wahl; x.beginPath(); x.arc(px, py, breit * 0.9, 0, 7); x.fill(); }
      if (n.weiche.sperre.size) { x.fillStyle = F.grund; x.beginPath(); x.arc(px, py, breit * 0.35, 0, 7); x.fill(); }
      if (z > 26) this.text(n.id.replace(/^[XY]/, 'W'), [n.x, n.y + (n.y > 3 ? 0.62 : -0.45)], F.leise, 0.3, 'center');
    }

    // Grenzen
    for (const g of Object.values(s.netz.grenzen)) {
      const links = g.n.x < 5;
      const p = [g.n.x + (links ? -0.3 : 0.3), g.n.y + 0.13];
      const pfeil = g.aus && g.ein ? '⇄ ' : g.aus ? (links ? '← ' : '→ ') : (links ? '→ ' : '← ');
      const ziel = this.ziele.has(g.id);
      this.text(links ? g.name + ' ' + pfeil.trim() : pfeil + g.name, p, ziel ? F.wahl : F.leise, 0.4, links ? 'right' : 'left', ziel);
      if (ziel) this.ring(this.grenzPos(g));
    }

    // Signale
    for (const sig of Object.values(s.netz.signale)) this.signal(sig, breit);
    // Bahnsteig als Ziel markiert
    for (const g of Object.values(s.netz.gleise)) {
      const sigZiel = this.zielGleis?.get(g.nr);
      if (!sigZiel) continue;
      const e = g.e;
      const [ax, ay] = this.zuBild([e.a.x + 0.4, e.a.y - 0.35]), [bx, by] = this.zuBild([e.b.x - 0.4, e.a.y + 0.35]);
      x.strokeStyle = F.wahl; x.globalAlpha = 0.4 + this.puls * 0.6; x.lineWidth = 2; x.strokeRect(ax, ay, bx - ax, by - ay); x.globalAlpha = 1;
    }

    // Züge: Körper und Zugnummernfeld
    for (const zg of s.zuege) {
      const pts = [];
      const schritt = Math.max(5, zg.len / 12);
      for (let p = zg.kopf - zg.len; p <= zg.kopf; p += schritt) pts.push(this.zuBild(s.punkt(zg, Math.max(p, zg.segs[0].s0))));
      pts.push(this.zuBild(s.punkt(zg, zg.kopf)));
      x.strokeStyle = F.zug; x.lineWidth = breit * 0.55; x.beginPath();
      pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke();
      const [hx, hy] = pts.at(-1);
      const fs = Math.max(11, z * 0.34);
      x.font = `600 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      const tw = x.measureText(zg.zn).width + fs * 0.6, th = fs * 1.35;
      const oben = zg.dir > 0 ? (zg.segs.at(-1).e.a.y >= 4) : (zg.segs.at(-1).e.a.y > 2.5);
      const bx = hx - (zg.dir > 0 ? tw : 0), by = hy + (oben ? breit + 3 : -th - breit - 3);
      x.fillStyle = zg.zustand === 'entgleist' ? F.rot : zg.v < 0.1 && zg.zustand !== 'halt' ? F.wahl : F.zug;
      x.fillRect(bx, by, tw, th);
      x.fillStyle = F.zugText; x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillText(zg.zn, bx + fs * 0.3, by + th / 2 + 1);
    }
  }

  // Ks-Hauptsignal: Mast mit Mastschild, schwarzer Schirm mit Lampen, Zs 3 am Schirmende, Zs 3v zum Mast hin
  signal(sig, breit) {
    const x = this.x, s = this.s, z = this.cam.z, M = Bild.MASS, u = z * this.ikon(), d = sig.dir;
    const bg = s.begriff(sig);
    const [nx, ny] = this.zuBild([sig.n.x, sig.n.y]);
    const y = t => ny + d * t * u; // Punkt in Abstand t (Einheiten) vom Gleis
    // Standort am Gleis
    x.strokeStyle = '#c9d3ce'; x.lineWidth = Math.max(2, z * 0.07);
    x.beginPath(); x.moveTo(nx, ny - breit * 1.1); x.lineTo(nx, ny + breit * 1.1); x.stroke();
    // Mast
    const s0 = M.fuss + M.mast, s1 = s0 + M.schirm;
    x.strokeStyle = '#8e9a94'; x.lineWidth = Math.max(2, u * 0.07);
    x.beginPath(); x.moveTo(nx, y(M.fuss * 0.5)); x.lineTo(nx, y(s0)); x.stroke();
    // Mastschild weiß-rot-weiß-rot-weiß
    const mw = u * 0.18, m0 = y(M.fuss + 0.02), m1 = y(s0 - 0.03);
    const mo = Math.min(m0, m1), mh = Math.abs(m1 - m0);
    x.fillStyle = '#f2f2ee'; x.fillRect(nx - mw / 2, mo, mw, mh);
    x.fillStyle = '#d8332a'; for (const f of [0.2, 0.6]) x.fillRect(nx - mw / 2, mo + mh * f, mw, mh * 0.2);
    // Schirm
    const w = u * M.breite, top = Math.min(y(s0), y(s1)), h = Math.abs(y(s1) - y(s0));
    x.fillStyle = '#0b0f0d'; x.strokeStyle = '#56635c'; x.lineWidth = 1;
    rund(x, nx - w / 2, top, w, h, u * 0.08); x.fill(); x.stroke();
    const r = u * 0.085;
    const lampe = (farbe, t, licht) => {
      if (licht) { x.fillStyle = farbe; x.shadowColor = farbe; x.shadowBlur = u * 0.35; }
      else x.fillStyle = '#28322e';
      x.beginPath(); x.arc(nx, y(t), r, 0, 7); x.fill(); x.shadowBlur = 0;
    };
    const blinkAus = bg.blink && this.puls < 0.5;
    lampe('#ff3b30', s0 + M.schirm * 0.22, bg.b === 'Hp0' && !(bg.stellt && this.puls > 0.5));
    lampe('#ffc21a', s0 + M.schirm * 0.5, bg.b === 'Ks2');
    lampe('#47e07a', s0 + M.schirm * 0.78, bg.b === 'Ks1' && !blinkAus);
    // Zusatzanzeiger
    const ziffer = (zahl, t, farbe) => {
      const q = u * M.ziffer, ym = y(t);
      x.fillStyle = '#0b0f0d'; x.fillRect(nx - q / 2, ym - q / 2, q, q);
      x.fillStyle = farbe; x.font = `700 ${q * 0.95}px "Barlow Condensed", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(zahl), nx, ym + 1);
    };
    if (bg.zs3) ziffer(bg.zs3, s1 + M.ziffer * 0.55, '#ffffff');
    if (bg.zs3v) ziffer(bg.zs3v, M.fuss + M.mast * 0.5, '#ffc21a');
    // Name neben dem Schirm, entgegen der Fahrtrichtung
    x.font = `700 ${Math.max(12, u * 0.34)}px "Barlow Condensed", sans-serif`;
    x.fillStyle = '#e6ece9'; x.textAlign = d > 0 ? 'right' : 'left'; x.textBaseline = 'middle';
    x.fillText(sig.id, nx - d * (w / 2 + u * 0.1), y((s0 + s1) / 2));
    if (this.auswahl === sig.id) this.ring(this.signalPos(sig), true);
    else if (this.ziele.has(sig.id)) this.ring(this.signalPos(sig));
  }

  ring(p, fest) {
    const [px, py] = this.zuBild(p), x = this.x;
    x.strokeStyle = F.wahl; x.lineWidth = 3;
    x.globalAlpha = fest ? 1 : 0.35 + this.puls * 0.65;
    x.beginPath(); x.arc(px, py, Math.max(18, this.cam.z * this.ikon() * 0.7), 0, 7); x.stroke(); x.globalAlpha = 1;
  }

  text(t, p, farbe, groesse, ausr = 'left', fett = false) {
    const x = this.x, [px, py] = this.zuBild(p);
    const fs = Math.max(11, this.cam.z * groesse);
    x.font = `${fett ? 700 : 500} ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    x.fillStyle = farbe; x.textAlign = ausr; x.textBaseline = 'middle';
    x.fillText(t, px, py);
  }
}

export { lage };

function rund(x, a, b, w, h, r) {
  x.beginPath();
  x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
