import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPlan } from '../src/demo.js';
import { validate } from '../src/validator.js';
import { normalizePlan, newPlan, buildIndex, computeKm, fmtKm } from '../src/model.js';
import { addNode, addEdge, placeSwitchOnEdge, deleteIds, placeObject, convertToBuffer } from '../src/ops.js';

test('Demo: erwartete Regelverstöße', () => {
  const rules = validate(demoPlan()).issues.map((i) => i.rule).sort();
  assert.deepEqual(rules, ['R01', 'R04', 'R05', 'R10', 'R10']);   // R10: Zs 3 am Hauptsignal A und Zs 3v am Vorsignal Va fehlen
});
test('JSON-Roundtrip bleibt gültig', () => {
  const p = demoPlan(), q = normalizePlan(JSON.parse(JSON.stringify(p)));
  assert.equal(validate(q).issues.length, validate(p).issues.length);
});
test('Weiche in Kante einfügen teilt die Kante und hängt Signale um', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0, { props: { anschluss: true } }), b = addNode(p, 'point', 400, 0, { props: { anschluss: true } });
  const e = addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' });
  const s = placeObject(p, 'signal', e.id, 0.9, 1, { kind: 'Hp', dir: 1, props: {} });
  const sw = placeSwitchOnEdge(p, e.id, [200, 3], {});
  assert.ok(sw);
  assert.equal(Object.keys(p.edges).length, 2);
  assert.notEqual(p.objects[s.id].edge, e.id);            // Signal liegt hinter der Weiche
  assert.ok(p.objects[s.id].t >= 0 && p.objects[s.id].t <= 1);
  assert.equal(placeSwitchOnEdge(p, e.id, [10, 0], {}) !== null, true);   // passt noch (wird verschoben)
});
test('Löschen räumt verwaiste Punkte und Objekte auf', () => {
  const p = demoPlan(); const before = Object.keys(p.nodes).length;
  const e = Object.values(p.edges)[0];
  deleteIds(p, [e.id]);
  assert.ok(!Object.values(p.objects).some((o) => o.edge === e.id));
  assert.ok(Object.keys(p.nodes).length < before);
});
test('Kilometrierung wird vom Anker propagiert', () => {
  const p = demoPlan(), idx = buildIndex(p), km = computeKm(p, idx);
  const P1 = Object.values(p.nodes).find((n) => n.kind === 'point' && n.x === 600);
  assert.equal(fmtKm(km.get(P1.id + ':a')), '12,900');
});
test('Prellbock-Umwandlung', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0), b = addNode(p, 'point', 100, 0);
  addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' });
  assert.ok(convertToBuffer(p, b.id)); assert.equal(p.nodes[b.id].kind, 'buffer');
});

import { autoLabel } from '../src/autolabel.js';
test('Auto-Beschriftung nach Ril 819.9001', () => {
  const p = demoPlan();
  for (const n of Object.values(p.nodes)) delete n.props.name;
  for (const o of Object.values(p.objects)) o.props.name = '';
  for (const e of Object.values(p.edges)) e.props.name = '';
  assert.ok(autoLabel(p) > 0);
  // Weichen: nur Ziffern, fortlaufend in km-Richtung (nach x)
  const sw = Object.values(p.nodes).filter((n) => n.kind === 'switch').sort((a, b) => a.x - b.x).map((n) => n.props.name);
  assert.deepEqual(sw, ['1', '2', '3']);
  // Gleise: unten (größtes y) = 1
  const gl = Object.values(p.edges).find((e) => p.nodes[e.a.n].y === 0 && p.nodes[e.b.n].y !== undefined && e.props.trackClass === 'haupt');
  assert.equal(gl.props.name, '1');
  assert.deepEqual([...new Set(Object.values(p.edges).map((e) => e.props.name))].sort(), ['1', '2', '3']);
  // Signale: Einfahrsignal A, Ausfahrsignal N1, Vorsignal Va, Ls gegen km auf Gleis 2 = 2Y
  const by = (k) => Object.values(p.objects).filter((o) => o.kind === k).map((o) => o.props.name).sort();
  assert.deepEqual(by('Hp'), ['A', 'N1']); assert.deepEqual(by('Vr'), ['Va']); assert.deepEqual(by('Ls'), ['2Y']);
  assert.equal(autoLabel(p), 0);                    // idempotent ohne overwrite
  assert.deepEqual(validate(p).issues.map((i) => i.rule).sort(), ['R01', 'R04', 'R05', 'R10', 'R10']);   // keine R09-Verstöße
});
test('R09: Bezeichnungsregeln', () => {
  const p = demoPlan(); Object.values(p.nodes).find((n) => n.kind === 'switch').props.name = 'W01';
  assert.ok(validate(p).issues.some((i) => i.rule === 'R09'));
});

import { linksOf, PORT_DEFS } from '../src/model.js';
test('EKW/DKW: Fahrwege und Validierung', () => {
  assert.deepEqual(linksOf({ kind: 'crossing' }, 'w1'), ['e2']);
  assert.deepEqual(linksOf({ kind: 'dkw' }, 'w1').sort(), ['e1', 'e2']);
  assert.deepEqual(linksOf({ kind: 'dkw' }, 'e2').sort(), ['w1', 'w2']);
  const p = newPlan(); addNode(p, 'dkw', 200, 0, { props: { name: '5' } });
  assert.ok(validate(p).issues.some((i) => i.rule === 'R02' && /Doppelte Kreuzungsweiche/.test(i.msg)));
  assert.equal(Object.keys(PORT_DEFS.dkw).length, 4);
});

import { addLine, addDep } from '../src/ops.js';
import { planBounds } from '../src/export.js';
test('Flachkreuzung: nur Kreuzungsfahrwege; Linien/Abhängigkeiten überleben JSON und Löschen', () => {
  assert.deepEqual(linksOf({ kind: 'crossing', props: { flach: true } }, 'w2'), ['e1']);
  assert.deepEqual(linksOf({ kind: 'crossing', props: {} }, 'w2').sort(), ['e1', 'e2']);
  const p = demoPlan(), key1 = addNode(p, 'schluessel', 10, -60, { props: { name: 'W1L' } }), sw = Object.values(p.nodes).find((n) => n.kind === 'switch');
  const ln = addLine(p, 0, 100, 500, 100, 'nahstell'), dep = addDep(p, key1.id, sw.id);
  assert.ok(dep && !addDep(p, sw.id, key1.id));                       // keine doppelte Abhängigkeit
  const q = normalizePlan(JSON.parse(JSON.stringify(p)));
  assert.ok(q.objects[ln.id] && q.objects[dep.id] && q.nodes[key1.id]);
  deleteIds(q, [key1.id]); assert.ok(!q.objects[dep.id]);              // Abhängigkeit fällt mit dem Schloss weg
  assert.ok(planBounds(p).y0 < -60);                                   // Elemente ohne Ports zählen für Ausschnitt/Export
  assert.deepEqual(validate(q).issues.map((i) => i.rule).sort(), ['R01', 'R04', 'R05', 'R10', 'R10']);
});
test('Auto-Beschriftung: Blockkennzeichen, Vorsignalwiederholer, ETCS-Halt-Tafel', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0, { props: { anschluss: true } }), b = addNode(p, 'point', 600, 0, { props: { anschluss: true } });
  const e = addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' }, { trackClass: 'haupt' });
  const s = (t, dir, kind, props = {}) => placeObject(p, 'signal', e.id, t, 1, { kind, dir, props });
  const bk = s(0.2, 1, 'Bkz'), bk2 = s(0.4, 1, 'Bkz'), bk3 = s(0.5, -1, 'Bkz'), hp = s(0.9, 1, 'Hp'), vr = s(0.3, 1, 'Vr'), vw = s(0.6, 1, 'Vr', { wiederholer: true });
  autoLabel(p);
  assert.deepEqual([bk, bk2, bk3].map((o) => o.props.name), ['1', '3', '2']);
  assert.equal(hp.props.name, '5');                                   // Strecke ohne Weichen = Blocksignal (ungerade)
  assert.equal(vr.props.name, 'V5'); assert.equal(vw.props.name, 'VW5');
});

import { PALETTE, ITEMS, thumb } from '../src/palette.js';
test('Palette: jeder Eintrag hat eine Miniatur; Tastenkürzel eindeutig', () => {
  assert.ok(ITEMS.length > 40);
  for (const it of ITEMS) assert.match(thumb(it), /^<svg /, it.id);
  const keys = ITEMS.filter((i) => i.key).map((i) => i.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  for (const k of Object.keys(PALETTE.flatMap((g) => g.items).reduce((m, i) => (i.tool === 'signal' ? { ...m, [i.v.signalKind]: 1 } : m), {}))) assert.ok(k);
});

import * as FP from '../src/fahrplan.js';
test('Fahrplan: Zeitformat', () => {
  assert.equal(FP.fmtT(585), '09:45'); assert.equal(FP.fmtT(585.5), '09:45½'); assert.equal(FP.parseT('9:45'), 585); assert.equal(FP.parseT('09:45½'), 585.5); assert.equal(FP.parseT('25:99'), null);
});
test('Fahrplan: Zugerzeugung aus Linien, Zeiten monoton, Halte/Durchfahrten', () => {
  const fp = FP.demoFahrplan();
  assert.ok(fp.trains.length > 30);
  for (const z of fp.trains) {
    for (let i = 0; i < z.times.length; i++) { const t = z.times[i]; assert.ok(t.ab >= t.an, z.name); if (i) assert.ok(t.an > z.times[i - 1].ab, z.name + ' Fahrzeit > 0'); }
    assert.equal(z.times.length, 6);
  }
  const re = fp.trains.find((z) => z.typ === 'RE' && z.dir === 1), mid = re.times[1];          // Bergheim: Durchfahrt
  assert.equal(mid.an, mid.ab); assert.ok(!(mid.halt && mid.ab > mid.an));
  const ic = fp.trains.find((z) => z.typ === 'IC' && z.dir === 1);
  assert.ok(ic.times[5].an - ic.times[0].ab < re.times[5].an - re.times[0].ab);               // IC schneller als RE
  const dirs = new Set(fp.trains.map((z) => z.dir)); assert.equal(dirs.size, 2);
});
test('Fahrplan: Konflikte (Gegenzug auf eingleisiger Strecke, Überholung, Belegung)', () => {
  const fp = FP.demoFahrplan(), c = FP.checkFahrplan(fp), kinds = new Set(c.map((x) => x.kind));
  assert.ok(kinds.has('gegenzug') || kinds.has('ueberholung') || kinds.has('folge'));
  // zwei Gegenzüge, eingleisig, gleichzeitig → Konflikt; zweigleisig → keiner
  const q = FP.newFahrplan(); const a = FP.addStation(q, { name: 'A', km: 0, gleise: 2 }), b = FP.addStation(q, { name: 'B', km: 10, gleise: 2 });
  const L = FP.addLine(q, { typ: 'RB', halte: [a.id, b.id], takt: 600, erste: 360, letzte: 360, versatz: 0, richtung: 'beide' });
  FP.generateTrains(q); assert.equal(q.trains.length, 2);
  assert.ok(FP.checkFahrplan(q).some((x) => x.kind === 'gegenzug'));
  q.sections[FP.sectionKey(a.id, b.id)] = { gleise: 2 }; assert.ok(!FP.checkFahrplan(q).some((x) => x.kind === 'gegenzug'));
});
test('Fahrplan: Höchstgeschwindigkeit aus dem Gleisplan verlängert die Fahrzeit; Betriebsstellen aus Textelementen', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0, { props: { anschluss: true, km: 10 } }), b = addNode(p, 'point', 20000, 0, { props: { anschluss: true } });
  p.settings.mPerUnit = 1;   // 20 000 Einheiten = 20 km
  addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' }, { trackClass: 'haupt', name: '1', vmax: 60 });
  addNode(p, 'label', 0, -30, { props: { text: 'Nord\nKz 1' } }); addNode(p, 'label', 20000, -30, { props: { text: 'Süd' } });
  const km = validate(p).km, found = FP.stationsFromPlan(p, km);
  assert.deepEqual(found.map((f) => [f.name, f.km]), [['Nord', 10], ['Süd', 30]]);
  const fp = FP.newFahrplan(); fp.settings.streckeVmax = 0; for (const f of found) FP.addStation(fp, f);   // keine Streckenbegrenzung: nur v_max aus dem Gleisplan
  const L = FP.addLine(fp, { typ: 'RE', halte: fp.stations.map((s) => s.id), takt: 600, erste: 360, letzte: 360, richtung: 'hin' });
  FP.generateTrains(fp); const fast = fp.trains[0].times[1].an - fp.trains[0].times[0].ab;
  FP.generateTrains(fp, p, km); const slow = fp.trains[0].times[1].an - fp.trains[0].times[0].ab;
  assert.ok(slow > fast * 2, `${slow} vs ${fast}`);                    // 60 statt 160 km/h
});

import { renderBild, bildSheet, bildSvg, tableHtml } from '../src/bildfahrplan.js';
test('Bildfahrplan: SVG, A3-Blatt und Tabelle', () => {
  const fp = FP.demoFahrplan(), r = renderBild(fp, { conflicts: FP.checkFahrplan(fp), sel: fp.trains[0].id });
  assert.ok(r.svg.includes('<polyline') && r.svg.includes('Aldorf') && r.w > 500 && r.h > 300);
  assert.match(bildSheet(fp, { title: 'T' }), /^<svg [^>]*width="(297|420)mm"/); assert.match(bildSvg(fp), /<\/svg>$/);
  assert.ok(tableHtml(fp, fp.trains.slice(0, 3).map((z) => z.id)).includes('<table'));
  fp.settings.massstab = 'gleich'; assert.ok(renderBild(fp).h > 300);
});

test('Fahrplan: Schnelleingabe, Streckengeschwindigkeit, Mindesthalt je Ort, manuelle Fahrzeit', () => {
  assert.deepEqual(FP.stationsFromText('Süd; 30,5; nein\nNord 10\nMitte;20;ja\n\nkaputt'), [{ name: 'Nord', km: 10, halt: true }, { name: 'Mitte', km: 20, halt: true }, { name: 'Süd', km: 30.5, halt: false }]);
  const fp = FP.newFahrplan(), r = FP.quickSetup(fp, { orte: 'A; 0\nB; 30; nein\nC; 60', streckeVmax: 100, typ: 'RE', takt: 120, erste: 360, letzte: 360, haltzeit: 2 });
  assert.equal(r.stations, 3); assert.equal(fp.settings.streckeVmax, 100); assert.deepEqual(r.line.halte.length, 2);   // B = Durchfahrt
  FP.generateTrains(fp);
  const z = fp.trains.find((q) => q.dir === 1), ab = z.times[0].ab, an = z.times[2].an;
  assert.ok(Math.abs((an - ab) - (60 / 100) * 60 * 1.03 - fp.settings.zuschlagHalt) < 1.0, `Fahrzeit ${an - ab}`);   // 60 km bei 100 km/h
  // schnellere Strecke → kürzere Fahrzeit; Mindesthalt je Ort
  fp.settings.streckeVmax = 160; FP.generateTrains(fp); const z2 = fp.trains.find((q) => q.dir === 1); assert.ok(z2.times[2].an - z2.times[0].ab < an - ab);
  const mid = FP.addStation(fp, { name: 'M', km: 45, gleise: 2 }); r.line.halte.push(mid.id); r.line.haltezeiten = { [mid.id]: 5 }; FP.generateTrains(fp);
  const t = fp.trains.find((q) => q.dir === 1).times.find((q) => q.st === mid.id); assert.equal(t.ab - t.an, 5);
  // manuelle Fahrzeit für einen Abschnitt überschreibt die Rechnung
  const prev = FP.linePreview(fp, null, null, r.line), first = prev[0]; assert.ok(first.auto);
  r.line.fahrzeiten = { [first.key]: 40 }; FP.generateTrains(fp); const z3 = fp.trains.find((q) => q.dir === 1); assert.equal(z3.times[1].an - z3.times[0].ab, 40);
  assert.equal(FP.linePreview(fp, null, null, r.line)[0].auto, false);
});

test('Bildfahrplan: senkrecht (Zeit links/rechts/beidseitig), waagerecht, Blatt im Hoch-/Querformat, Tabelle Orte oben/links', () => {
  const fp = FP.demoFahrplan(), svg = (a) => { fp.settings.achse = a; return renderBild(fp, { conflicts: FP.checkFahrplan(fp) }); };
  const l = svg('senkrecht-links'), r = svg('senkrecht-rechts'), b = svg('senkrecht-beide'), h = svg('waagerecht');
  assert.ok(l.vertical && l.svg.includes('bf-sy') && l.svg.includes('data-side="l"') && !l.svg.includes('data-side="r"'));
  assert.ok(r.svg.includes('data-side="r"') && !r.svg.includes('data-side="l"') && b.svg.includes('data-side="l"') && b.svg.includes('data-side="r"'));
  assert.ok(!h.vertical && !h.svg.includes('bf-sy'));
  assert.ok(l.h > l.w && h.w > h.h);                                              // senkrecht = hoch, waagerecht = breit
  fp.settings.achse = 'senkrecht-links'; assert.match(bildSheet(fp, {}), /width="297mm" height="420mm"/);
  fp.settings.achse = 'waagerecht'; assert.match(bildSheet(fp, {}), /width="420mm" height="297mm"/);
  const oben = tableHtml(fp, fp.trains.slice(0, 2).map((z) => z.id), 'oben'), links = tableHtml(fp, fp.trains.slice(0, 2).map((z) => z.id), 'links');
  assert.ok(/<thead><tr><th>Zug<\/th><th>Abfahrt<\/th><th>Aldorf/.test(oben) && /<thead><tr><th>Betriebsstelle<\/th>/.test(links));
});

// Gegenrichtung 5 min später: Begegnung auf offener Strecke
test('Schnelleingabe: Strecke standardmäßig zweigleisig, keine Gegenzugkonflikte; eingleisig auf Wunsch', () => {
  const mk = (gl) => { const fp = FP.newFahrplan(); FP.quickSetup(fp, { orte: 'A; 0\nB; 20\nC; 40', typ: 'RB', takt: 60, erste: 360, letzte: 600, versatz: 5, streckeGleise: gl }); FP.generateTrains(fp); return FP.checkFahrplan(fp); };
  assert.ok(!mk(undefined).some((c) => c.kind === 'gegenzug')); assert.ok(mk(1).some((c) => c.kind === 'gegenzug'));
});

import { BAUSTEINE, insertBaustein, previewSvg, defaults } from '../src/bausteine.js';
import { fixesFor, autoFixAll } from '../src/fixes.js';
import { reportHtml, elementLabel } from '../src/report.js';
import { RULE_INFO } from '../src/validator.js';

test('Bausteine: jeder Baustein ist regelkonform, Namen vergeben, Vorschau vorhanden', () => {
  for (const b of BAUSTEINE) {
    const p = newPlan(), ids = insertBaustein(p, b.id, 0, 0, defaults(b));
    assert.deepEqual(validate(p).issues.map((i) => i.rule), [], b.id);
    assert.ok(ids.size > 5); assert.match(previewSvg(b.id, defaults(b)), /^<svg /);
    const sw = Object.values(p.nodes).filter((n) => n.kind === 'switch').map((n) => n.props.name);
    assert.ok(sw.every((n) => /^[1-9]\d{0,2}$/.test(n)) || b.id === 'verbindung', b.id);
  }
  const p = newPlan(); insertBaustein(p, 'harfe', 0, 0, { gleise: 5 });
  assert.equal(Object.values(p.nodes).filter((n) => n.kind === 'switch').length, 8);                       // 2 × (5-1) Weichen
  assert.deepEqual([...new Set(Object.values(p.edges).map((e) => e.props.name))].sort(), ['1', '2', '3', '4', '5']);
  const q = newPlan(); insertBaustein(q, 'harfe', 0, 0, { gleise: 3, signale: false }); assert.ok(validate(q).issues.every((i) => i.rule === 'R05'));
  const d = newPlan(); insertBaustein(d, 'verbindung', 0, 0, { art: 'dkw' }); assert.equal(Object.values(d.nodes).filter((n) => n.kind === 'dkw').length, 1);
});
test('Fehler beheben: Vorschläge je Regel, sichere Behebungen räumen auf', () => {
  const p = newPlan(); insertBaustein(p, 'harfe', 0, 0, { gleise: 3, signale: false });                      // R05 ×2
  const a = addNode(p, 'point', 900, 300), b = addNode(p, 'point', 1000, 300); addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' }, { name: 'Gl. 9' });   // R01 ×2 + R09
  const sw = addNode(p, 'switch', 2000, 0, { props: { name: '1' } });                                       // R02 (3 Schenkel) + R08 (Nummer doppelt)
  const before = validate(p).issues, rules = new Set(before.map((i) => i.rule));
  for (const r of ['R01', 'R02', 'R05', 'R08', 'R09']) assert.ok(rules.has(r), r);
  assert.ok(before.every((i) => i.rule === 'R06' || fixesFor(p, i).length > 0));
  const res = autoFixAll(p);
  assert.ok(res.fixed >= 6, 'behoben: ' + res.fixed);
  assert.deepEqual(res.remaining.map((i) => i.rule), [], JSON.stringify(res.remaining.map((i) => i.msg)));
  assert.ok(Object.values(p.nodes).some((n) => n.kind === 'buffer'));
});
test('Fehler beheben: unsichere Vorschläge (D-Weg, Radius, Zwischengerade) verändern gezielt', () => {
  const p = demoPlan();
  const r4 = validate(p).issues.find((i) => i.rule === 'R04'), before = p.objects[r4.targets[0]].t, fx = fixesFor(p, r4).find((f) => f.id === 'zurueck');
  assert.ok(r4.data.need > r4.data.have && fx.safe === false); assert.ok(fx.run(p)); assert.ok(p.objects[r4.targets[0]].t < before);
  assert.ok(validate(p).issues.every((i) => i.rule !== 'R04' || i.data.have > r4.data.have));
  const e = Object.values(p.edges)[0]; e.props.radius = 100; e.props.trackClass = 'haupt';
  const r7 = validate(p).issues.find((i) => i.rule === 'R07'); fixesFor(p, r7)[0].run(p); assert.equal(e.props.radius, 300);
  // Gegenbogen: zwei Weichen Zweig an Zweig, zu kurze Zwischengerade -> Verschieben verlängert
  const q = newPlan(), A = addNode(q, 'switch', 0, 0, { props: { name: '1' } }), Bn = addNode(q, 'switch', 54, 0, { rot: 180, mirror: true, props: { name: '2' } });   // Zweig an Zweig, nur 6 m Zwischengerade
  addEdge(q, { n: A.id, p: 'branch' }, { n: Bn.id, p: 'branch' }, {});
  const r3 = validate(q).issues.find((i) => i.rule === 'R03'); assert.ok(r3); assert.ok(fixesFor(q, r3)[0].run(q));
  assert.ok(!validate(q).issues.some((i) => i.rule === 'R03'));
});
test('Prüfbericht: Inhalt, Regeln, Meldungen, Fahrplan', () => {
  const p = demoPlan(), res = validate(p), html = reportHtml(p, res);
  assert.match(html, /^<!doctype html>/); assert.ok(html.includes('Prüfbericht Gleisplan') && html.includes(p.meta.title));
  for (const r of Object.keys(RULE_INFO)) assert.ok(html.includes(RULE_INFO[r].title), r);
  assert.ok(html.includes('Durchrutschweg') && html.includes('Fahrplan') && html.includes('Konflikt') && html.includes('Hinweis'));
  assert.ok(html.includes(`${res.issues.length} Warnung`) || html.includes('Warnungen'));
  const clean = newPlan(); insertBaustein(clean, 'harfe', 0, 0, { gleise: 2 }); assert.ok(reportHtml(clean, validate(clean)).includes('Keine Verstöße'));
  assert.equal(elementLabel(p, Object.values(p.nodes).find((n) => n.kind === 'switch').id).startsWith('Weiche'), true);
});

import * as SY from '../src/symbols.js';
import { SIGNAL_KINDS } from '../src/model.js';
import { renderPlan } from '../src/renderer.js';
test('Zeichenbibliothek: Glyphen, Symbole, Gebäude, Zusätze und Befestigungen liefern gültige Primitive', () => {
  const ok = (list) => Array.isArray(list) && list.every((q) => ['r', 'c', 'p', 'l', 'pl', 't'].includes(q.k));
  for (const [k, g] of Object.entries(SY.GLYPHS)) assert.ok(ok(g({ props: { baken: 5, anzahl: 4, zszahl: '8', km: '1', variante: 'so16' } })), k);
  for (const [k, s] of Object.entries(SY.SYMS)) assert.ok(ok(s.g({ props: {} })) && s.label, k);
  for (const z of Object.keys(SY.ZUSATZ).filter(Boolean)) assert.ok(ok(SY.zusatzGlyph({ props: { zs: z } })).valueOf() && SY.zusatzGlyph({ props: { zs: z } }).length > 0, z);
  for (const a of Object.keys(SY.SCHLUESSEL_ARTEN)) for (const open of [false, true]) assert.ok(ok(SY.schluesselPrims(a, open)), a);
  for (const k of Object.keys(SY.ONTRACK)) assert.ok(ok(SY.ONTRACK[k]({ props: { anzahl: 3, art: 'tf' } })), k);
  assert.ok(Object.keys(SY.BEFESTIGUNG).length >= 13 && Object.keys(SY.BUILDINGS).length >= 15);
  for (const k of Object.keys(SIGNAL_KINDS)) if (SIGNAL_KINDS[k].mast && !['Hp', 'Vr', 'Ms', 'Ls', 'Sh2', 'Zds', 'Ne5', 'Ne14', 'Bkz', 'Trapez', 'Vtafel', 'Rht', 'Wz', 'Abf', 'LfA', 'LfE', 'LfB', 'Lfs', 'GAnk', 'GTafel', 'LZB', 'ZBS', 'PZBBU', 'OB'].includes(k)) assert.ok(SY.GLYPHS[k], 'Glyph fehlt: ' + k);
});
test('Renderer: alle Signalarten × Befestigungen × Zusatzanzeiger, Weichen-Stellarten, neue Knoten', () => {
  const p = newPlan(), a = addNode(p, 'point', 0, 0), b = addNode(p, 'point', 400, 0), e = addEdge(p, { n: a.id, p: 'a' }, { n: b.id, p: 'a' }, { trackClass: 'haupt' });
  for (const k of Object.keys(SIGNAL_KINDS)) for (const bf of Object.keys(SY.BEFESTIGUNG)) placeObject(p, 'signal', e.id, 0.5, -1, { kind: k, dir: 1, props: { befestigung: bf, zs: 'geschw', pfeil: 'rechts', zuordnung: 'beide', gnt: 'beide', classb: true, art: 'tf', freq: '1/2', grund: 'ab', gssig: true } });
  assert.doesNotThrow(() => renderPlan(p, { px: 1, idx: buildIndex(p), ui: true }));
  const out = (art, extra = {}) => { const q = newPlan(); addNode(q, 'switch', 0, 0, { props: { antrieb: art, ...extra } }); return renderPlan(q, { px: 1, idx: buildIndex(q) }); };
  assert.ok(out('mech').includes('gp-hatch') && out('eow').includes('gp-cross') && out('rf').includes('gp-hatch'));
  assert.ok(out('still').match(/<line/g).length > out('sonst').match(/<line/g).length);                       // X-Markierungen bei stillgelegter Weiche
  assert.ok(out('fern', { zprk: true, name: '2', lage: 'R', klammer: true }).includes('Zprk') && out('fern', { name: '2', lage: 'R', klammer: true }).includes('(2 R)'));
  const q = newPlan(); for (const art of Object.keys(SY.SYMS)) addNode(q, 'sym', 0, 0, { rot: 90, props: { art } }); for (const art of Object.keys(SY.BUILDINGS)) addNode(q, 'building', 0, 0, { props: { art } }); for (const art of Object.keys(SY.SCHLUESSEL_ARTEN)) addNode(q, 'schluessel', 0, 0, { props: { art, zustand: 'aufgeschlossen' } });
  assert.doesNotThrow(() => renderPlan(q, { px: 1, idx: buildIndex(q) }));
  assert.doesNotThrow(() => normalizePlan(JSON.parse(JSON.stringify(q))));
});
test('Rückwärtskompatibilität: alte Pläne (lage, mech, estwZ) werden weiter gezeichnet', () => {
  const q = newPlan(); addNode(q, 'schluessel', 0, 0, { props: { lage: 'innen' } }); addNode(q, 'building', 0, 0, { props: { art: 'estwUZ' } }); addNode(q, 'switch', 0, 0, { props: { antrieb: 'mech' } });
  assert.ok(renderPlan(q, { px: 1, idx: buildIndex(q) }).includes('gp-hatch'));
});

// ---- PWA / Desktop-Hülle: alle referenzierten Dateien müssen existieren ----
import fsx from 'node:fs'; import pathx from 'node:path';
const rootDir = pathx.resolve(import.meta.dirname, '..');
test('PWA: Manifest-Icons und Service-Worker-Dateiliste existieren', () => {
  const man = JSON.parse(fsx.readFileSync(pathx.join(rootDir, 'manifest.webmanifest'), 'utf8'));
  for (const i of man.icons) assert.ok(fsx.existsSync(pathx.join(rootDir, i.src)), 'Icon fehlt: ' + i.src);
  const sw = fsx.readFileSync(pathx.join(rootDir, 'sw.js'), 'utf8');
  const files = JSON.parse(/const FILES = (\[[\s\S]*?\]);/.exec(sw)[1].replace(/'/g, '"'));
  for (const f of files) if (f !== './') assert.ok(fsx.existsSync(pathx.join(rootDir, f)), 'SW-Datei fehlt: ' + f);
  for (const f of fsx.readdirSync(pathx.join(rootDir, 'src'))) assert.ok(files.includes('src/' + f), 'nicht im SW-Cache: ' + f);
});

// ---- Betriebsstellen aus dem Fahrplan (bauplan.js) ----
import { analyse as bpAnalyse, baue as bpBaue } from '../src/bauplan.js';
import { demoFahrplan as bpDemo, newFahrplan as bpNew, addStation as bpSt, addLine as bpLine, generateTrains as bpGen, sectionKey as bpKey } from '../src/fahrplan.js';
import { newPlan as bpNewPlan, buildIndex as bpIdx } from '../src/model.js';
import { validate as bpValidate } from '../src/validator.js';

test('Bauplan: Analyse – Kreuzung auf eingleisiger Strecke, Endpunkte, Haltepunkt', () => {
  const r = bpAnalyse(bpDemo()), by = Object.fromEntries(r.map((x) => [x.name, x]));
  assert.equal(r.length, 6);
  assert.equal(by.Aldorf.art, 'end'); assert.ok(by.Aldorf.kopf); assert.equal(by.Falkenau.art, 'end');
  assert.equal(by.Cranach.gleise, 2); assert.equal(by.Cranach.art, 'kreuz');     // Cranach–Dornau eingleisig, Gegenzüge
  assert.equal(by.Bergheim.gleise, 2); assert.equal(by.Bergheim.art, 'hp');   // zweigleisige Strecke: beide Richtungsgleise führen durch
  assert.equal(by.Cranach.bl, 2); assert.equal(by.Cranach.br, 1);
});
test('Bauplan: Plan wird zusammenhängend aufgebaut, km-Anker gesetzt, ohne Prüffehler', () => {
  const fp = bpDemo(), p = bpNewPlan(), res = bpBaue(p, fp, { ersetzen: true });
  assert.equal(res.gebaut, 6);
  const labels = Object.values(p.nodes).filter((n) => n.kind === 'label');
  assert.equal(labels.length, 6); assert.deepEqual(labels.map((l) => l.props.km).sort((a, b) => a - b), [0, 8.5, 17, 29.5, 41, 55]);
  assert.equal(Object.values(p.nodes).filter((n) => n.kind === 'buffer').length, 2);          // Anfang + Ende der Strecke
  // zusammenhängend: alle Gleisknoten erreichbar
  const idx = bpIdx(p), ids = Object.keys(p.nodes).filter((i) => p.nodes[i].kind !== 'label'), seen = new Set([ids[0]]), q = [ids[0]];
  while (q.length) { const n = q.shift(); for (const e of Object.values(p.edges)) { const o = e.a.n === n ? e.b.n : e.b.n === n ? e.a.n : null; if (o && !seen.has(o)) { seen.add(o); q.push(o); } } }
  assert.equal(seen.size, ids.length);
  assert.equal(bpValidate(p).issues.filter((i) => i.sev === 'error').length, 0);
});
test('Bauplan: weitere Aufrufe fügen unterhalb an, Ersetzen leert', () => {
  const fp = bpDemo(), p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true }); const n1 = Object.keys(p.nodes).length;
  bpBaue(p, fp, {}); assert.equal(Object.keys(p.nodes).length, n1 * 2);
  bpBaue(p, fp, { ersetzen: true }); assert.equal(Object.keys(p.nodes).length, n1);
});
test('Bauplan: gleichzeitig haltende Linien und Überholung erzwingen zusätzliche Gleise', () => {
  const fp = bpNew(); const a = bpSt(fp, { name: 'A', km: 0 }), b = bpSt(fp, { name: 'B', km: 10 }), c = bpSt(fp, { name: 'C', km: 20 });
  for (const [x, y] of [[a, b], [b, c]]) fp.sections[bpKey(x.id, y.id)] = { gleise: 2 };
  bpLine(fp, { name: 'RB', typ: 'RB', halte: [a.id, b.id, c.id], takt: 60, haltzeit: 6 });      // lange Halte in B
  bpLine(fp, { name: 'IC', typ: 'IC', halte: [a.id, c.id], takt: 60, versatz: 0, erste: 366 });  // fährt in B durch, während die RB dort hält
  bpGen(fp); const r = Object.fromEntries(bpAnalyse(fp).map((x) => [x.name, x]));
  assert.ok(r.B.gleise >= 2, 'B braucht Überholmöglichkeit');
});

test('Bauplan: Nebenbahn eingleisig, Hauptbahn zweigleisig, abschnittsweise', async () => {
  const { setSectionRange } = await import('../src/fahrplan.js');
  const fp = bpDemo(), st = Object.values(fp.stations).sort((a, b) => a.km - b.km);
  assert.equal(setSectionRange(fp, st[0].id, st[5].id, 1), 5);                       // alles Nebenbahn
  assert.ok(Object.values(fp.sections).every((x) => x.gleise === 1));
  const r1 = bpAnalyse(fp); assert.ok(r1.every((x) => x.bl < 2 && x.br < 2));
  assert.equal(r1.find((x) => x.name === 'Bergheim').art, 'kreuz');                  // dichter Fahrplan auf eingleisiger Strecke: Kreuzungsbahnhof nötig
  assert.equal(setSectionRange(fp, st[1].id, st[3].id, 2), 2);                        // Etappe Bergheim–Dornau zweigleisig
  assert.equal(fp.sections[bpKey(st[1].id, st[2].id)].gleise, 2); assert.equal(fp.sections[bpKey(st[3].id, st[4].id)].gleise, 1);
  const r2 = Object.fromEntries(bpAnalyse(fp).map((x) => [x.name, x]));
  assert.equal(r2.Bergheim.bl, 1); assert.equal(r2.Bergheim.br, 2); assert.ok(r2.Bergheim.gleise >= 2);   // Übergang ein-/zweigleisig
  assert.equal(r2.Cranach.gleise, 2); assert.equal(r2.Dornau.br, 1);
  // Aufbau: zweigleisige Etappe = zwei Streckengleise, sonst eines; Plan bleibt zusammenhängend und fehlerfrei
  const p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true, gleiswechsel: false });
  const per = {}; for (const e of Object.values(p.edges)) if (e.props.vmax) { const k = Math.round(Math.min(p.nodes[e.a.n].x, p.nodes[e.b.n].x)); per[k] = (per[k] || 0) + 1; }   // Streckenkanten tragen v_max
  const counts = Object.values(per).sort(); assert.deepEqual(counts, [1, 1, 1, 2, 2]);                  // 5 Streckenabschnitte: 2 davon zweigleisig (Bergheim–Cranach–Dornau)
  assert.equal(bpValidate(p).issues.filter((i) => i.sev === 'error').length, 0);
  const ids = Object.keys(p.nodes).filter((i) => p.nodes[i].kind !== 'label'), seen = new Set([ids[0]]), q = [ids[0]];
  while (q.length) { const n = q.shift(); for (const e of Object.values(p.edges)) { const o = e.a.n === n ? e.b.n : e.b.n === n ? e.a.n : null; if (o && !seen.has(o)) { seen.add(o); q.push(o); } } }
  assert.equal(seen.size, ids.length);
});

// ---- Zusatzanzeiger (zusatz.js) ----
import { zusatzVorschlaege, ergaenzeZusatz, routesFrom } from '../src/zusatz.js';
test('Zusatzanzeiger: Zs 3 am Hauptsignal vor abzweigender Weiche, Zs 3v am Vorsignal', () => {
  const p = demoPlan(), v = zusatzVorschlaege(p), by = Object.fromEntries(v.map((x) => [x.sig.props.name, x]));
  assert.equal(v.length, 2);
  assert.equal(by.A.zs, 'geschw'); assert.equal(by.A.zahl, '4');        // EW 1:9-190: 40 km/h
  assert.equal(by.Va.zs, 'geschwvor'); assert.equal(by.Va.zahl, '4');
  const n = ergaenzeZusatz(p); assert.equal(n, 2);
  const A = Object.values(p.objects).find((o) => o.props.name === 'A');
  assert.equal(A.props.zs, 'geschw'); assert.equal(A.props.zszahl, '4'); assert.equal(A.props.zslicht, true);
  assert.equal(zusatzVorschlaege(p).length, 0);                          // idempotent
  assert.ok(!validate(p).issues.some((i) => i.rule === 'R10'));
});
test('Zusatzanzeiger: kein Vorschlag ohne abzweigenden Fahrweg; Schwelle einstellbar; belegte Plätze bleiben', () => {
  const p = demoPlan(); p.settings.rules.zsRef = 30;                     // 40 km/h liegt nicht unter 30
  assert.equal(zusatzVorschlaege(p).length, 0);
  p.settings.rules.zsRef = 100;
  const A = Object.values(p.objects).find((o) => o.props.name === 'A'); A.props.zs = 'ersatz';   // Zs 1 belegt Platz 1: Zs 3 kommt auf Platz 2
  const v = zusatzVorschlaege(p).find((x) => x.sig.id === A.id); assert.equal(v.slot, 'zs2');
  ergaenzeZusatz(p); assert.equal(A.props.zs, 'ersatz'); assert.equal(A.props.zs2, 'geschw');
});
test('Zusatzanzeiger: Behebung über „Fehler beheben“, Routen enthalten Zweig', () => {
  const p = demoPlan(), idx = buildIndex(p), A = Object.values(p.objects).find((o) => o.props.name === 'A');
  const r = routesFrom(p, idx, A); assert.ok(r.some((x) => x.div && x.v === 40) && r.some((x) => !x.div));
  const is = validate(p).issues.find((i) => i.rule === 'R10'); const fx = fixesFor(p, is).find((f) => f.safe); assert.ok(fx && fx.run(p));
  assert.equal(validate(p).issues.filter((i) => i.rule === 'R10').length, 1);
  const res = autoFixAll(p); assert.ok(!res.remaining.some((i) => i.rule === 'R10'));
});
test('Bauplan: Hauptsignale an Weichen erhalten Zs 3 (Option)', () => {
  const fp = bpDemo(), p = bpNewPlan(), r = bpBaue(p, fp, { ersetzen: true });
  assert.ok(r.zusatz > 0);
  const zs = Object.values(p.objects).filter((o) => o.props.zs === 'geschw'); assert.ok(zs.length >= 2); assert.ok(zs.every((o) => o.props.zszahl === '4'));
  const q = bpNewPlan(); assert.equal(bpBaue(q, fp, { ersetzen: true, zusatz: false }).zusatz, 0);
  assert.ok(!Object.values(q.objects).some((o) => o.props.zs));
});
test('Bauplan: freie Strecke ohne Gleisnummer, Nummern je Betriebsstelle ab 1', () => {
  const p = bpNewPlan(); bpBaue(p, bpDemo(), { ersetzen: true });
  const st = new Map(); for (const e of Object.values(p.edges)) { const a = p.nodes[e.a.n], b = p.nodes[e.b.n]; if (a.kind === 'point' && b.kind === 'point') st.set(e.id, e); }
  const nummern = new Set(Object.values(p.edges).map((e) => e.props.name).filter(Boolean));
  assert.ok([...nummern].every((n) => +n >= 1 && +n <= 4), 'Gleisnummern bleiben klein: ' + [...nummern]);
  const frei = Object.values(p.edges).filter((e) => e.props.vmax);
  assert.ok(frei.length > 0 && frei.every((e) => !e.props.name), 'freie Strecke ohne Gleisnummer');
});
test('Bauplan: Blocksignale auf langer Strecke, Blockstellen im Bildfahrplan', () => {
  const fp = bpDemo(), p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true });
  const blk = Object.values(p.objects).filter((o) => o.type === 'signal' && o.props.block);
  assert.ok(blk.length >= 10 && blk.every((o) => o.kind === 'Hp' && o.props.name));
  const q = bpNewPlan(); bpBaue(q, fp, { ersetzen: true, block: false }); assert.ok(!Object.values(q.objects).some((o) => o.props.block));
  const km = computeKm(p, buildIndex(p)), bs = FP.blockstellenFromPlan(p, km);
  assert.ok(bs.length >= 5 && bs.every((b, i) => i === 0 || b.km >= bs[i - 1].km));
  fp.blockstellen = bs; assert.match(bildSvg(fp, {}), /Bk /);
  fp.settings.zeigeBlock = false; assert.ok(!/Bk /.test(bildSvg(fp, {})));
  assert.equal(bpBaue(bpNewPlan(), fp, { ersetzen: true }).gebaut, bpDemo().stations.length);
});
test('Bauplan: Abzweigstelle (Güterbahnhof) mit Weiche, Anschluss und Zs 3', () => {
  const fp = bpDemo(), a = bpSt(fp, { name: 'Abzw Nord', km: 23, gleise: 1 }); a.abzw = 'Güterbahnhof';
  const r = bpAnalyse(fp).find((x) => x.name === 'Abzw Nord'); assert.equal(r.art, 'abzw'); assert.equal(r.abzw, 'Güterbahnhof');
  const p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true });
  const lab = Object.values(p.nodes).find((n) => n.kind === 'label' && /Abzw Nord/.test(n.props.text)); assert.match(lab.props.text, /Güterbahnhof/);
  assert.ok(Object.values(p.nodes).some((n) => n.kind === 'point' && n.props.anschluss && Math.abs(n.x - lab.x) < 200));
  assert.equal(validate(p).issues.filter((i) => i.sev === 'error').length, 0);
});
test('Bauplan: Einfahrsignale haben Vorsignale (R11), Blocksignale stehen außen, Ausfahrsignale über Weichen erhalten Zs 3', () => {
  const p = bpNewPlan(), r = bpBaue(p, bpDemo(), { ersetzen: true });
  assert.ok(r.vorsignale > 0); assert.equal(validate(p).issues.filter((i) => i.rule === 'R11').length, 0);
  const sigs = Object.values(p.objects).filter((o) => o.type === 'signal');
  const vr = sigs.filter((o) => o.kind === 'Vr'); assert.ok(vr.length > 0 && vr.every((o) => o.props.name));
  const yOf = (e) => p.nodes[e.a.n].y, frei = Object.values(p.edges).filter((e) => e.props.vmax); let geprueft = 0;
  for (const o of sigs.filter((q) => q.props.block)) {
    const e = p.edges[o.edge], xr = (q) => [Math.min(p.nodes[q.a.n].x, p.nodes[q.b.n].x), Math.max(p.nodes[q.a.n].x, p.nodes[q.b.n].x)], par = frei.find((f) => f !== e && yOf(f) !== yOf(e) && Math.abs(yOf(f) - yOf(e)) < 40 && xr(f)[0] < xr(e)[1] && xr(f)[1] > xr(e)[0]);
    if (par) { geprueft++; assert.equal(o.side, yOf(e) > yOf(par) ? 1 : -1, 'zweigleisig: Blocksignal außen'); }
  }
  assert.ok(geprueft > 0);
  const aus = sigs.filter((o) => o.props.ausfahr); assert.ok(aus.some((o) => o.props.zs === 'geschw'));
  // Vorsignal entfernen → R11 → Behebung
  const v0 = vr[0]; delete p.objects[v0.id];
  const is = validate(p).issues.find((i) => i.rule === 'R11'); assert.ok(is);
  const fx = fixesFor(p, is).find((f) => f.safe); assert.ok(fx && fx.run(p)); assert.equal(validate(p).issues.filter((i) => i.rule === 'R11').length, 0);
});
test('Bauplan: Haltepunkte nur mit Haltepunkttafeln, keine Zwischensignale je Gleis', () => {
  const fp = bpDemo(), rows = bpAnalyse(fp); rows[2].gleise = 3;
  const p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true, vorschlag: rows });
  const sigs = Object.values(p.objects).filter((o) => o.type === 'signal');
  assert.equal(sigs.filter((o) => o.kind === 'Ne6').length, 4);                       // zwei Haltepunkte × zwei Richtungen
  assert.ok(!sigs.some((o) => o.props.einfahr && o.props.zwischen));
  assert.equal(sigs.filter((o) => o.props.zwischen && !o.props.gwb).length, 0);          // Einfahrsignal nur eins je Richtung, keine Signale je Gleis
  assert.equal(validate(p).issues.filter((i) => i.sev === 'error').length, 0);
});
test('Bauplan: Ausfahrsignale in beide Richtungen, Ne 6 vor dem Haltepunkt (Rechtsfahren)', () => {
  const fp = bpDemo(), p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true });
  const sigs = Object.values(p.objects).filter((o) => o.type === 'signal');
  const bf = Object.values(p.nodes).filter((n) => n.kind === 'label' && /Bahnhof|Kreuzung|Endbahnhof/.test(n.props.text));
  assert.ok(bf.length >= 4);
  for (const l of bf) {
    const hier = sigs.filter((o) => { const n = p.nodes[p.edges[o.edge].a.n]; return Math.abs(n.x - l.x) < 880; });
    assert.ok(hier.some((o) => o.props.ausfahr && o.dir > 0) && hier.some((o) => o.props.ausfahr && o.dir < 0), 'Ausfahrsignale beide Richtungen: ' + l.props.text);
    assert.ok(hier.some((o) => o.props.einfahr && o.dir > 0) && hier.some((o) => o.props.einfahr && o.dir < 0), 'Einfahrsignale beide Richtungen');
  }
  // Ne 6 steht auf freier Strecke (nicht am Bahnsteig), in Fahrtrichtung rechts: Gleis unten nach rechts (side 1), Gleis oben nach links (side −1)
  const ne6 = sigs.filter((o) => o.kind === 'Ne6'); assert.equal(ne6.length, 4);
  assert.ok(ne6.every((o) => p.edges[o.edge].props.vmax && (o.dir > 0 ? o.side === 1 : o.side === -1)));
  const nahe = ne6.map((o) => { const e = p.edges[o.edge], g = Math.abs((o.dir > 0 ? 1 - o.t : o.t)) * 0; return (o.dir > 0 ? 1 - o.t : o.t); });
  assert.ok(nahe.every((x) => x > 0.005 && x <= 0.91));
});
test('Gleiswechselbetrieb: Überleitungen zwischen den Hauptgleisen zweigleisiger Strecken, Signale in beiden Richtungen', () => {
  const p = bpNewPlan(); bpBaue(p, bpDemo(), { ersetzen: true });
  const gw = Object.values(p.objects).filter((o) => o.type === 'signal' && o.props.gwb);
  assert.ok(gw.length >= 4 && gw.length % 4 === 0);                                   // je Gleiswechsel 2 Gleise × 2 Richtungen
  assert.ok(gw.some((o) => o.props.gegenrichtung) && gw.every((o) => ['Ms', 'Hp'].includes(o.kind)));
  assert.ok(gw.some((o) => o.kind === 'Hp'), 'Zwischensignal hinter dem Gleiswechsel im Bahnhof');
  assert.equal(validate(p).issues.length, 0);
  const q = bpNewPlan(); bpBaue(q, bpDemo(), { ersetzen: true, gleiswechsel: false });
  assert.equal(Object.values(q.objects).filter((o) => o.props.gwb).length, 0);
  const dsw = Object.keys(p.nodes).filter((id) => p.nodes[id].kind === 'switch').length - Object.keys(q.nodes).filter((id) => q.nodes[id].kind === 'switch').length;
  assert.ok(dsw > 0 && dsw % 4 === 0);                                                  // 4 Weichen je Gleiswechsel
  assert.ok(Object.values(p.nodes).some((n) => n.kind === 'dkw' && n.props.kz === '01'), 'Gleiswechsel (DKW) auch im Bahnhofskopf');
});
test('Prüfung R12: Vorsignal im verkürzten Abstand', () => {
  const p = bpNewPlan(); bpBaue(p, bpDemo(), { ersetzen: true });
  assert.equal(validate(p).issues.filter((i) => i.rule === 'R12').length, 0);   // gebaut wird im Regelabstand
  p.settings.rules.bremsweg = 4000; assert.ok(validate(p).issues.some((i) => i.rule === 'R12'));
});
test('Signalnamen je Betriebsstelle (Kennzahl): A, F, N1 …; Vorsignale klein', () => {
  const p = bpNewPlan(); bpBaue(p, bpDemo(), { ersetzen: true });
  const sigs = Object.values(p.objects).filter((o) => o.type === 'signal' && o.props.kz);
  const kzs = new Set(sigs.map((o) => o.props.kz)); assert.ok(kzs.size >= 4);
  const je = (kz) => sigs.filter((o) => o.props.kz === kz).map((o) => o.props.name);
  const cranach = je('03'); assert.ok(['A', 'F', 'N1', 'P1'].every((n) => cranach.includes(n)), cranach.join());
  assert.ok(sigs.some((o) => o.kind === 'Vr' && /^V[a-z]+\d?$/.test(o.props.name)));
  assert.equal(validate(p).issues.filter((i) => i.rule === 'R08').length, 0);
  const lab = Object.values(p.nodes).find((n) => n.kind === 'label' && /Cranach/.test(n.props.text)); assert.match(lab.props.text, /Kz 03/);
});
test('Bauplan: Bahnsteig an jedem Gleis; Knotenbahnhof mit Zusatzstrecken', () => {
  const fp = bpDemo(), rows = bpAnalyse(fp); rows[2].gleise = 6;
  const p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true, vorschlag: rows });
  const lab = Object.values(p.nodes).find((n) => n.kind === 'label' && /Cranach/.test(n.props.text));
  const nahe = Object.values(p.objects).filter((o) => o.type === 'platform').filter((o) => Math.abs(p.nodes[p.edges[o.edge].a.n].x - lab.x) < 900 && Math.abs(p.nodes[p.edges[o.edge].b.n].x - lab.x) < 900);
  assert.equal(new Set(nahe.map((o) => o.edge)).size, 6, 'je Gleis ein Bahnsteig');
  const fp2 = bpDemo(); fp2.stations[2].strecken = 4;
  const r = bpAnalyse(fp2).find((x) => x.name === 'Cranach'); assert.equal(r.extra, 2);
  const q = bpNewPlan(); bpBaue(q, fp2, { ersetzen: true, gleiswechsel: false });
  const anschl = Object.values(q.nodes).filter((n) => n.kind === 'point' && n.props.anschluss && q.edges && Object.values(q.edges).some((e) => (e.a.n === n.id || e.b.n === n.id) && e.props.name === undefined));
  const plain = bpNewPlan(); bpBaue(plain, bpDemo(), { ersetzen: true, gleiswechsel: false });
  assert.ok(Object.values(q.nodes).filter((n) => n.kind === 'switch').length === Object.values(plain.nodes).filter((n) => n.kind === 'switch').length + 2, 'zwei Abzweigweichen mehr');
  assert.equal(validate(q).issues.filter((i) => i.sev === 'error' || i.rule === 'R08' || i.rule === 'R11').length, 0);
});
test('Bauplan: Bahnhof mit zwei durchgehenden Hauptgleisen, Zusatzgleise unten und oben', async () => {
  const { edgeGeom } = await import('../src/model.js');
  for (const g of [3, 4, 5, 6]) {
    const fp = bpDemo(), rows = bpAnalyse(fp); rows[2].gleise = g;
    const p = bpNewPlan(); bpBaue(p, fp, { ersetzen: true, vorschlag: rows });
    const y0 = Math.max(...Object.values(p.nodes).filter((n) => n.props.kz === '01' && n.kind === 'point').map((n) => n.y));   // Hauptgleis unten = Linie der Strecke
    const ys = Object.values(p.edges).filter((e) => e.props.kz === '03').flatMap((e) => { const q = edgeGeom(p, e); return [q.a[1], q.b[1]]; });
    const oben = ys.some((y) => y < y0 - 16 - 1), unten = ys.some((y) => y > y0 + 1);
    assert.ok(oben, g + ' Gleise: Zusatzgleis oberhalb der Hauptgleise'); assert.equal(unten, g >= 4, g + ' Gleise: Zusatzgleis unterhalb erst ab 4');
    assert.equal(validate(p).issues.filter((i) => i.sev === 'error' || ['R08', 'R11', 'R12'].includes(i.rule)).length, 0);
  }
});

test('Bauplan: Haltepunkt mit Gleisharfe (≥3 Gleise) erhält Ein-/Ausfahrsignale und Flankenschutz', () => {
  const fp = bpDemo(), p = bpNewPlan(), rows = bpAnalyse(fp, { mitEingabeGleise: true });
  const r = rows.find((x) => x.art === 'hp'); r.gleise = 4; r.art = 'hp';
  bpBaue(p, fp, { ersetzen: true, vorschlag: rows });
  const sigs = Object.values(p.objects).filter((o) => o.type === 'signal' && o.props.kz === String(rows.indexOf(r) + 1).padStart(2, '0'));
  assert.ok(sigs.some((o) => o.props.einfahr) && sigs.some((o) => o.props.ausfahr));
  assert.equal(validate(p).issues.filter((i) => i.rule === 'R05').length, 0);
});
