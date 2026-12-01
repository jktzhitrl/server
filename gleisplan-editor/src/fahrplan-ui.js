// Fahrplan-Oberfläche: Betriebsstellen, Abschnitte, Linien, Bildfahrplan, Konflikte, Tabelle. Hängt am Plan (plan.fahrplan).
import * as F from './fahrplan.js';
import { renderBild, bildSvg, bildSheet, tableHtml } from './bildfahrplan.js';
import { printPdf, toCsv, download } from './export.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND = { gegenzug: 'Gegenzug', ueberholung: 'Überholung', folge: 'Zugfolge', belegung: 'Belegung' };

export function initFahrplan(api) {
  const ui = { tab: 'zuege', sel: null, selLine: null, conflicts: [], scope: 'sel', qs: {}, open: { qs: true, st: true, sec: true, ln: true, set: false } };
  const hhmm = (m) => { const t = Math.floor(m); return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };   // für <input type=time>
  const plan = () => api.plan();
  const fp = () => (plan().fahrplan = F.normalizeFahrplan(plan().fahrplan));
  const km = () => api.km();

  function recompute(save = true) {
    const selName = fp().trains.find((z) => z.id === ui.sel)?.name;   // IDs werden neu vergeben, Auswahl über den Namen halten
    F.generateTrains(fp(), plan(), km()); ui.conflicts = F.checkFahrplan(fp());
    if (ui.sel && !fp().trains.some((z) => z.id === ui.sel)) ui.sel = (selName && fp().trains.find((z) => z.name === selName)?.id) || null;
    renderAll(); if (save) api.commit();
  }
  const keepFocus = (fn) => {
    const a = document.activeElement, sel = a?.dataset?.a ? ['a', 'id', 'p', 's', 'k'].map((k) => (a.dataset[k] != null ? `[data-${k}="${a.dataset[k]}"]` : '')).join('') : null;
    fn(); if (sel) { const n = document.querySelector('#fp ' + sel); if (n) { n.focus(); n.select?.(); } }
  };

  // ---------- Linke Spalte ----------
  const sec = (id, title, body) => `<details data-sec="${id}" ${ui.open[id] ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  const inp = (a, id, p, v, o = {}) => `<input data-a="${a}" ${id != null ? `data-id="${esc(id)}"` : ''} data-p="${p}" ${o.s ? `data-s="${o.s}"` : ''} ${o.k ? `data-k="${esc(o.k)}"` : ''} type="${o.type || 'text'}" ${o.ph != null ? `placeholder="${esc(o.ph)}"` : ''} value="${esc(v ?? '')}" ${o.step ? `step="${o.step}"` : ''} ${o.min != null ? `min="${o.min}"` : ''} ${o.w ? `style="width:${o.w}"` : ''}>`;
  function renderLeft() {
    const f = fp(), S = f.settings, st = F.sortedStations(f);
    const stBody = `<table class="fpe"><tr><th>Name</th><th>km</th><th>Gl.</th><th title="Anzahl der Strecken, die hier zusammenlaufen (Knotenbahnhof). Standard 2; jede weitere bekommt einen Abzweig mit Streckenanschluss.">Str.</th><th title="Abzweigstelle: Anschluss, z. B. Güterbahnhof oder Chemiewerk. Nur für Betriebsstellen ohne Halt.">Abzw. nach</th><th></th></tr>${st.map((s) => `<tr><td>${inp('st', s.id, 'name', s.name, { w: '100%' })}</td><td>${inp('st', s.id, 'km', String(s.km).replace('.', ','), { w: '58px' })}</td><td>${inp('st', s.id, 'gleise', s.gleise, { type: 'number', min: 1, w: '42px' })}</td><td>${inp('st', s.id, 'strecken', s.strecken || 2, { type: 'number', min: 2, w: '38px' })}</td><td>${inp('st', s.id, 'abzw', s.abzw || '', { w: '84px', ph: '–' })}</td><td><button data-do="del-st" data-id="${s.id}" title="Entfernen">✕</button></td></tr>`).join('')}</table>
      <div class="row-btn"><button data-do="add-st">+ Betriebsstelle</button><button data-do="from-plan" title="Textelemente des Gleisplans mit Kilometer übernehmen">Aus Gleisplan</button></div>
      <p class="note">Betriebsstellen aus dem Gleisplan: Textelement setzen (Werkzeug „Text“), Name in die 1. Zeile; Kilometer wird aus der Kilometrierung berechnet oder im Textelement eingegeben.</p>`;
    const q = ui.qs, qv = (k, d) => esc(q['qs-' + k] ?? d);
    const qsBody = `<label class="lb">Orte mit Kilometer <small>– eine Zeile je Ort: Name; km; Halt ja/nein</small></label>
      <textarea id="qs-orte" rows="6" placeholder="Nordstadt; 0&#10;Mitte; 12,5&#10;Durchfahrt; 20; nein&#10;Südhafen; 31">${esc(q['qs-orte'] ?? '')}</textarea>
      <div class="row"><label>Streckengeschw. [km/h]</label><input id="qs-v" type="number" min="0" value="${qv('v', S.streckeVmax)}"></div>
      <div class="row"><label>Gleise der Strecke</label><select id="qs-gl"><option value="2" ${(q['qs-gl'] ?? '2') === '2' ? 'selected' : ''}>zweigleisig</option><option value="1" ${q['qs-gl'] === '1' ? 'selected' : ''}>eingleisig</option></select></div>
      <div class="row"><label>Name der Linie</label><input id="qs-name" type="text" value="${qv('name', 'RB 1')}"></div>
      <div class="row"><label>Art der Linie</label><select id="qs-typ">${Object.entries(S.typen).map(([k, v]) => `<option value="${k}" ${(q['qs-typ'] ?? 'RB') === k ? 'selected' : ''}>${k} – ${esc(v.label)}</option>`).join('')}</select></div>
      <div class="row"><label>Takt [min]</label><input id="qs-takt" type="number" min="5" value="${qv('takt', 60)}"></div>
      <div class="row"><label>Erste / letzte Abfahrt</label><span class="two"><input id="qs-erste" type="time" value="${qv('erste', '06:00')}"><input id="qs-letzte" type="time" value="${qv('letzte', '20:00')}"></span></div>
      <div class="row"><label>Mindesthalt [min]</label><input id="qs-halt" type="number" min="0" step="0.5" value="${qv('halt', 1)}"></div>
      <div class="row-btn"><button data-do="quick" class="primary">Strecke und Linie erzeugen</button></div>
      <p class="note">Die Fahrzeiten werden aus Kilometer, Streckengeschwindigkeit, Zugart und Mindesthalt automatisch berechnet. Danach kannst du alles unten noch anpassen.</p>`;
    const srOpts = (v) => st.map((s) => `<option value="${s.id}" ${s.id === v ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    const sr = ui.sr || {}, srVon = st.some((s) => s.id === sr.von) ? sr.von : st[0]?.id, srBis = st.some((s) => s.id === sr.bis) ? sr.bis : st.at(-1)?.id;
    const nGl = st.slice(1).filter((b, i) => F.getSection(f, st[i].id, b.id).gleise >= 2).length;
    const secBody = `<div class="row"><label>Streckengeschw. [km/h]</label>${inp('set', null, 'streckeVmax', S.streckeVmax, { type: 'number', min: 0 })}</div>` + (st.length < 2 ? '<p class="note">Mindestens zwei Betriebsstellen anlegen.</p>' : `<div class="fp-new"><b>Ein- oder zweigleisig – auch abschnittsweise</b><p class="note" style="margin:2px 0 6px">Jetzt ${nGl} von ${st.length - 1} Abschnitten zweigleisig. Bereich wählen und festlegen: Hauptbahn zweigleisig, Nebenbahn eingleisig.</p><div class="row"><label>Von / bis</label><span class="two"><select id="sr-von">${srOpts(srVon)}</select><select id="sr-bis">${srOpts(srBis)}</select></span></div><div class="row-btn"><button data-do="sec-range" data-g="2">Bereich zweigleisig</button><button data-do="sec-range" data-g="1">Bereich eingleisig</button></div><div class="row-btn"><button data-do="sec-all" data-g="2">Alles zweigleisig</button><button data-do="sec-all" data-g="1">Alles eingleisig</button></div></div><table class="fpe"><tr><th>Abschnitt</th><th>Gleise</th><th>v max</th></tr>${st.slice(1).map((b, i) => { const a = st[i], k = F.sectionKey(a.id, b.id), c = F.getSection(f, a.id, b.id);
      return `<tr><td>${esc(a.name)} – ${esc(b.name)}<small> ${(b.km - a.km).toFixed(1).replace('.', ',')} km</small></td><td><select data-a="sec" data-k="${k}" data-p="gleise"><option value="1" ${c.gleise < 2 ? 'selected' : ''}>1</option><option value="2" ${c.gleise >= 2 ? 'selected' : ''}>2</option></select></td><td>${inp('sec', null, 'vmax', c.vmax || '', { k, type: 'number', min: 20, w: '54px' })}</td></tr>`; }).join('')}</table><p class="note">Streckengeschwindigkeit 0 = unbegrenzt. v max je Abschnitt leer = Wert aus Strecke, Gleisplan bzw. Zugart (es gilt jeweils der kleinste).</p>`);
    const lnBody = f.lines.map((l) => {
      const open = ui.selLine === l.id, ty = S.typen[l.typ] || {};
      let h = `<div class="fpl ${open ? 'on' : ''}"><div class="fpl-h" data-do="sel-line" data-id="${l.id}"><span class="sw" style="background:${ty.color}"></span><b>${esc(l.name)}</b> <small>${esc(l.typ)} · alle ${l.takt} min · ${l.halte.length} Halte</small></div>`;
      if (open) h += `<div class="fpl-b">
        <div class="row"><label>Name</label>${inp('ln', l.id, 'name', l.name)}</div>
        <div class="row"><label>Zugart</label><select data-a="ln" data-id="${l.id}" data-p="typ">${Object.entries(S.typen).map(([k, v]) => `<option value="${k}" ${k === l.typ ? 'selected' : ''}>${k} – ${esc(v.label)}</option>`).join('')}</select></div>
        <div class="row"><label>Takt [min]</label>${inp('ln', l.id, 'takt', l.takt, { type: 'number', min: 5 })}</div>
        <div class="row"><label>Erste Abfahrt</label>${inp('ln', l.id, 'erste', hhmm(l.erste), { type: 'time' })}</div>
        <div class="row"><label>Letzte Abfahrt</label>${inp('ln', l.id, 'letzte', hhmm(l.letzte), { type: 'time' })}</div>
        <div class="row"><label>Richtung</label><select data-a="ln" data-id="${l.id}" data-p="richtung">${[['beide', 'beide'], ['hin', 'nur steigende km'], ['rueck', 'nur fallende km']].map(([v, t]) => `<option value="${v}" ${l.richtung === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="row"><label>Versatz Gegenricht.</label>${inp('ln', l.id, 'versatz', l.versatz, { type: 'number', min: 0 })}</div>
        <div class="row"><label>Haltezeit [min]</label>${inp('ln', l.id, 'haltzeit', l.haltzeit ?? '', { type: 'number', min: 0, step: 0.5 })}</div>
        <div class="row"><label>Zugnummer ab</label>${inp('ln', l.id, 'nummer', l.nummer, { type: 'number' })}</div>
        <div class="halte"><b>Halte und Mindesthalt</b> <small>(erster und letzter Halt legen die Strecke fest; Orte ohne Haken werden durchfahren)</small>${F.sortedStations(f).map((s) => { const on = l.halte.includes(s.id); return `<label><input type="checkbox" data-a="halt" data-id="${l.id}" data-s="${s.id}" ${on ? 'checked' : ''}> ${esc(s.name)}</label><span>${on ? inp('hz', l.id, 'hz', l.haltezeiten?.[s.id] ?? '', { s: s.id, type: 'number', min: 0, step: 0.5, w: '58px', ph: String(l.haltzeit ?? (S.typen[l.typ] || {}).haltzeit ?? 0) }) + ' min' : ''}</span>`; }).join('')}</div>
        <b class="lb">Fahrzeiten <small>(automatisch berechnet – zum Überschreiben eine Zeit eintragen)</small></b>
        <table class="fpe">${F.linePreview(f, plan(), km(), l).map((r) => `<tr><td>${esc(r.von)} – ${esc(r.nach)}<small> ${r.km.toFixed(1).replace('.', ',')} km · ${Math.round(r.v)} km/h</small></td><td>${inp('fz', l.id, 'fz', r.dt, { k: r.key, type: 'number', min: 0.5, step: 0.5, w: '58px' })}</td><td>${r.auto ? '<small>auto</small>' : `<button data-do="fz-reset" data-id="${l.id}" data-k="${esc(r.key)}" title="Automatisch berechnen">↺</button>`}</td></tr>`).join('') || '<tr><td><small>Mindestens zwei Halte wählen.</small></td></tr>'}</table>
        <div class="row-btn"><button data-do="alle-halte" data-id="${l.id}">Alle halten</button><button data-do="del-line" data-id="${l.id}">Linie löschen</button></div></div>`;
      return h + '</div>';
    }).join('') + `<div class="row-btn"><button data-do="add-line">+ Linie</button></div>`;
    const setBody = `<div class="row"><label>Zeitraum von</label>${inp('set', null, 'von', hhmm(S.von), { type: 'time' })}</div><div class="row"><label>Zeitraum bis</label>${inp('set', null, 'bis', hhmm(S.bis), { type: 'time' })}</div>
      <div class="row"><label>Mindestzugfolge [min]</label>${inp('set', null, 'mindestFolge', S.mindestFolge, { type: 'number', min: 0, step: 0.5 })}</div>
      <div class="row"><label>Zuschlag je Halt [min]</label>${inp('set', null, 'zuschlagHalt', S.zuschlagHalt, { type: 'number', min: 0, step: 0.5 })}</div>
      <div class="row"><label>Regelzuschlag [%]</label>${inp('set', null, 'regelzuschlag', S.regelzuschlag, { type: 'number', min: 0 })}</div>
      <div class="row"><label>Maßstab</label><select data-a="set" data-p="massstab"><option value="km" ${S.massstab === 'km' ? 'selected' : ''}>nach Kilometern</option><option value="gleich" ${S.massstab === 'gleich' ? 'selected' : ''}>gleichmäßig</option></select></div>
      <div class="row"><label>Blockstellen zeigen</label><select data-a="set" data-p="zeigeBlock"><option value="1" ${S.zeigeBlock !== false ? 'selected' : ''}>ja (gestrichelt)</option><option value="0" ${S.zeigeBlock === false ? 'selected' : ''}>nein</option></select></div>
      <table class="fpe"><tr><th>Zugart</th><th>v max</th><th>Halt [min]</th></tr>${Object.entries(S.typen).map(([k, v]) => `<tr><td style="color:${v.color}"><b>${k}</b></td><td>${inp('typ', k, 'vmax', v.vmax, { type: 'number', min: 20, w: '60px' })}</td><td>${inp('typ', k, 'haltzeit', v.haltzeit, { type: 'number', min: 0, step: 0.5, w: '54px' })}</td></tr>`).join('')}</table>`;
    $('#fp-left').innerHTML = sec('qs', 'Schnelleingabe: Strecke und Linie', qsBody) + sec('st', `Betriebsstellen <span class="badge">${st.length}</span>`, stBody) + sec('sec', 'Streckenabschnitte', secBody) + sec('ln', `Linien <span class="badge">${f.lines.length}</span>`, lnBody) + sec('set', 'Einstellungen', setBody) +
      `<div class="row-btn"><button data-do="demo">Beispielstrecke laden</button></div>`;
  }

  // ---------- Mitte ----------
  function renderCenter() {
    const f = fp(); f.blockstellen = F.blockstellenFromPlan(plan(), km()); const r = renderBild(f, { sel: ui.sel, conflicts: ui.conflicts });
    $('#fp-canvas').innerHTML = f.stations.length ? `<svg id="bf" width="${Math.round(r.w)}" height="${Math.round(r.h)}" viewBox="0 0 ${Math.round(r.w)} ${Math.round(r.h)}" font-family="Arial, Helvetica, sans-serif">${r.svg}</svg>` : '<div class="fp-empty"><h3>Noch keine Strecke</h3><p>Lege links Betriebsstellen an oder übernimm sie aus dem Gleisplan, erstelle Linien und der Bildfahrplan entsteht automatisch.</p><button data-do="demo">Beispielstrecke laden</button></div>';
    $('#fp-achse').value = f.settings.achse; applySticky();
    const used = [...new Set(f.trains.map((z) => z.typ))];
    $('#fp-legend').innerHTML = used.map((t) => `<span><i style="background:${(f.settings.typen[t] || {}).color}"></i>${t}</span>`).join('') + `<span class="cnt">${f.trains.length} Züge · ${ui.conflicts.length} Konflikt${ui.conflicts.length === 1 ? '' : 'e'}</span>`;
  }

  function applySticky() {   // Kopf (Orte) und Zeitleiste bleiben beim Scrollen sichtbar
    const c = $('#fp-canvas'), svg = c.querySelector('#bf'); if (!svg) return;
    const W = parseFloat(svg.getAttribute('width'));
    svg.querySelector('.bf-sy')?.setAttribute('transform', `translate(0 ${c.scrollTop})`);
    svg.querySelectorAll('.bf-sx').forEach((g) => g.setAttribute('transform', g.dataset.side === 'l' ? `translate(${c.scrollLeft} 0)` : `translate(${Math.min(0, c.scrollLeft + c.clientWidth - W)} 0)`));
  }
  $('#fp-canvas').addEventListener('scroll', applySticky);

  // ---------- Rechts ----------
  function renderRight() {
    const f = fp(), z = f.trains.find((q) => q.id === ui.sel), bd = $('#fp-badge'); bd.textContent = ui.conflicts.length; bd.className = 'badge' + (ui.conflicts.length ? ' bad' : '');
    document.querySelectorAll('#fp-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
    let h = '';
    if (ui.tab === 'zuege') {
      h += `<div class="fp-new"><b>Einzelzug anlegen</b><div class="row-btn"><select id="mz-typ">${Object.keys(f.settings.typen).map((t) => `<option>${t}</option>`).join('')}</select><select id="mz-dir"><option value="1">steigende km</option><option value="-1">fallende km</option></select><input id="mz-t" type="time" value="08:00"><button data-do="manual-train">Anlegen</button></div></div>`;
      if (z) {
        const edit = !z.lineId, S = Object.fromEntries(f.stations.map((s) => [s.id, s]));
        h += `<h3>${esc(z.name)} <small>${z.lineId ? 'aus Linie ' + esc(f.lines.find((l) => l.id === z.lineId)?.name || '') : 'manueller Zug'}</small></h3><table class="fpe"><tr><th>Betriebsstelle</th><th>an</th><th>ab</th></tr>${z.times.map((t) => `<tr class="${t.halt && t.ab > t.an ? '' : 'pass'}"><td>${esc(S[t.st]?.name || t.st)}</td><td>${edit ? inp('zt', z.id, 'an', F.fmtT(t.an), { s: t.st, type: 'time', w: '74px' }) : F.fmtT(t.an)}</td><td>${edit ? inp('zt', z.id, 'ab', F.fmtT(t.ab), { s: t.st, type: 'time', w: '74px' }) : F.fmtT(t.ab)}</td></tr>`).join('')}</table>
          <div class="row-btn">${z.lineId ? '<button data-do="make-manual">In manuellen Zug umwandeln</button>' : ''}<button data-do="del-train">Zug löschen</button></div>`;
      }
      const byLine = {}; for (const q of f.trains) (byLine[q.lineId || 'manuell'] ||= []).push(q);
      h += Object.entries(byLine).map(([lid, zs]) => `<details ${ui.sel && zs.some((q) => q.id === ui.sel) ? 'open' : ''}><summary>${esc(lid === 'manuell' ? 'Manuelle Züge' : f.lines.find((l) => l.id === lid)?.name || lid)} <span class="badge">${zs.length}</span></summary><div class="zl">${zs.map((q) => `<button class="zb ${q.id === ui.sel ? 'on' : ''}" data-do="sel-train" data-id="${q.id}" style="border-left:4px solid ${(f.settings.typen[q.typ] || {}).color}">${esc(q.name)} <small>${q.dir > 0 ? '↗' : '↘'} ${F.fmtT(q.times[0].ab)}</small></button>`).join('')}</div></details>`).join('') || '<p class="note">Noch keine Züge – lege eine Linie mit mindestens zwei Halten an.</p>';
    } else if (ui.tab === 'konflikte') {
      h = ui.conflicts.length ? ui.conflicts.map((c, i) => `<div class="issue" data-do="sel-conflict" data-i="${i}">${esc(c.msg)}<small>${KIND[c.kind] || c.kind} · ${F.fmtT(c.t)}</small></div>`).join('') : '<p class="ok">✓ Keine Konflikte gefunden.</p>';
      h += `<p class="note">Geprüft werden: Gegenzüge auf eingleisigen Abschnitten, Überholungen auf freier Strecke, Zugfolgezeit (${f.settings.mindestFolge} min) und die Belegung der Betriebsstellen anhand der Gleiszahl.</p>`;
    } else {
      const lineTr = ui.selLine ? f.trains.filter((q) => q.lineId === ui.selLine).map((q) => q.id) : null, ids = ui.scope === 'sel' ? (ui.sel ? [ui.sel] : []) : ui.scope === 'line' ? lineTr || [] : null;
      h = `<div class="row-btn"><select id="tb-scope"><option value="sel" ${ui.scope === 'sel' ? 'selected' : ''}>Ausgewählter Zug</option><option value="line" ${ui.scope === 'line' ? 'selected' : ''}>Ausgewählte Linie</option><option value="all" ${ui.scope === 'all' ? 'selected' : ''}>Alle Züge</option></select><select id="tb-orte" title="Lage der Betriebsstellen"><option value="oben" ${f.settings.tabelleOrte !== 'links' ? 'selected' : ''}>Orte oben im Kopf</option><option value="links" ${f.settings.tabelleOrte === 'links' ? 'selected' : ''}>Orte links</option></select><button data-do="export-csv">CSV</button></div><div class="tbl">${tableHtml(f, ids, f.settings.tabelleOrte)}</div>`;
    }
    $('#fp-pane').innerHTML = h;
  }
  function renderAll() { renderLeft(); renderCenter(); renderRight(); }

  // ---------- Aktionen ----------
  const root = $('#fp');
  root.addEventListener('toggle', (e) => { const d = e.target.closest?.('details[data-sec]'); if (d) ui.open[d.dataset.sec] = d.open; }, true);
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-do]'), zh = e.target.closest('.zhit'), mk = e.target.closest('.fmk');
    if (zh) { ui.sel = zh.dataset.z; ui.tab = 'zuege'; renderCenter(); renderRight(); return; }
    if (mk) { const c = ui.conflicts[+mk.dataset.c]; if (c) { ui.sel = c.trains[0]; ui.tab = 'konflikte'; renderCenter(); renderRight(); } return; }
    if (!t) return;
    const f = fp(), id = t.dataset.id, d = t.dataset.do;
    if (d === 'quick') {
      const v = (k) => $('#qs-' + k)?.value, n = (x, dflt) => { const q = parseFloat(String(x).replace(',', '.')); return Number.isFinite(q) ? q : dflt; };
      const r = F.quickSetup(f, { orte: v('orte') || '', streckeVmax: n(v('v'), 0), name: v('name'), typ: v('typ'), takt: n(v('takt'), 60), erste: F.parseT(v('erste')) ?? 360, letzte: F.parseT(v('letzte')) ?? 1200, haltzeit: n(v('halt'), 1), streckeGleise: +(v('gl') || 2) });
      if (r.error) { alert(r.error); return; }
      ui.qs = {}; ui.selLine = r.line.id; ui.open.ln = true; recompute(); $('#fp-hint').textContent = `${r.stations} Orte und Linie „${r.line.name}“ angelegt – Fahrzeiten automatisch berechnet.`;
    }
    else if (d === 'sec-range' || d === 'sec-all') {
      const st = F.sortedStations(f), von = d === 'sec-all' ? st[0]?.id : $('#sr-von')?.value, bis = d === 'sec-all' ? st.at(-1)?.id : $('#sr-bis')?.value;
      const n = F.setSectionRange(f, von, bis, +t.dataset.g); recompute();
      $('#fp-hint').textContent = n ? `${n} Abschnitt(e) ${+t.dataset.g >= 2 ? 'zweigleisig' : 'eingleisig'} gesetzt – Konflikte und Gleisplan-Vorschlag richten sich danach.` : 'Bitte zwei verschiedene Orte wählen.';
    }
    else if (d === 'fz-reset') { const l = f.lines.find((q) => q.id === id); delete l.fahrzeiten?.[t.dataset.k]; recompute(); }
    else if (d === 'add-st') { const last = F.sortedStations(f).at(-1); F.addStation(f, { name: 'Neue Betriebsstelle', km: last ? last.km + 10 : 0, gleise: 2 }); recompute(); }
    else if (d === 'del-st') { F.removeStation(f, id); recompute(); }
    else if (d === 'from-plan') { const found = F.stationsFromPlan(plan(), km()); if (!found.length) { alert('Im Gleisplan wurden keine Textelemente mit Betriebsstellen gefunden.\nSetze ein Textelement (Werkzeug „Text“) und schreibe den Namen in die erste Zeile.'); return; } const r = F.mergeStations(f, found); recompute(); $('#fp-hint').textContent = `${r.added} Betriebsstelle(n) neu, ${r.updated} aktualisiert.`; }
    else if (d === 'add-line') { const st = F.sortedStations(f), l = F.addLine(f, { name: `Linie ${f.lines.length + 1}`, halte: st.map((s) => s.id) }); ui.selLine = l.id; ui.open.ln = true; recompute(); }
    else if (d === 'del-line') { f.lines = f.lines.filter((l) => l.id !== id); if (ui.selLine === id) ui.selLine = null; recompute(); }
    else if (d === 'sel-line') { ui.selLine = ui.selLine === id ? null : id; renderLeft(); renderRight(); }
    else if (d === 'alle-halte') { f.lines.find((l) => l.id === id).halte = f.stations.map((s) => s.id); recompute(); }
    else if (d === 'sel-train') { ui.sel = id; renderCenter(); renderRight(); }
    else if (d === 'del-train') { f.trains = f.trains.filter((z) => z.id !== ui.sel); ui.sel = null; recompute(); }
    else if (d === 'make-manual') { const z = f.trains.find((q) => q.id === ui.sel); if (z) { z.lineId = null; z.name += '*'; recompute(); } }
    else if (d === 'manual-train') { const z = F.addManualTrain(f, plan(), km(), { typ: $('#mz-typ').value, dir: +$('#mz-dir').value, start: F.parseT($('#mz-t').value) ?? 480 }); if (z) { ui.sel = z.id; recompute(false); api.commit(); } }
    else if (d === 'sel-conflict') { const c = ui.conflicts[+t.dataset.i]; ui.sel = c.trains[0]; renderCenter(); renderRight(); }
    else if (d === 'demo') { const dm = F.demoFahrplan(); plan().fahrplan = dm; ui.sel = null; ui.selLine = null; recompute(); }
    else if (d === 'export-csv') download('fahrplan.csv', toCsv(F.tableRows(f, ui.scope === 'all' ? null : ui.scope === 'sel' && ui.sel ? [ui.sel] : null)), 'text/csv');
  });
  root.addEventListener('input', (e) => { if (e.target.id?.startsWith('qs-')) ui.qs[e.target.id] = e.target.value; });
  root.addEventListener('change', (e) => {
    const t = e.target, a = t.dataset.a;
    if (t.id === 'tb-scope') { ui.scope = t.value; renderRight(); return; }
    if (t.id === 'sr-von' || t.id === 'sr-bis') { ui.sr = { ...(ui.sr || {}), [t.id === 'sr-von' ? 'von' : 'bis']: t.value }; return; }
    if (t.id === 'tb-orte') { fp().settings.tabelleOrte = t.value; renderRight(); api.commit(); return; }
    if (t.id === 'fp-achse') { fp().settings.achse = t.value; renderCenter(); api.commit(); return; }
    if (!a) return;
    const f = fp(), S = f.settings, v = t.type === 'checkbox' ? t.checked : t.value, p = t.dataset.p, id = t.dataset.id;
    const num = (x, d = 0) => { const n = parseFloat(String(x).replace(',', '.')); return Number.isFinite(n) ? n : d; };
    const time = (x) => F.parseT(x);
    if (a === 'st') { const s = f.stations.find((q) => q.id === id); if (p === 'km') s.km = num(v, s.km); else if (p === 'gleise') s.gleise = Math.max(1, Math.round(num(v, 1))); else if (p === 'strecken') s.strecken = Math.max(2, Math.min(8, Math.round(num(v, 2)))); else s[p] = v; keepFocus(recompute); return; }
    if (a === 'sec') { const k = t.dataset.k; (f.sections[k] ||= { gleise: 1 }); if (p === 'gleise') f.sections[k].gleise = +v; else { const n = num(v, 0); if (n > 0) f.sections[k].vmax = n; else delete f.sections[k].vmax; } recompute(); return; }
    if (a === 'ln') { const l = f.lines.find((q) => q.id === id); if (['erste', 'letzte'].includes(p)) { const m = time(v); if (m == null) { renderLeft(); return; } l[p] = m; } else if (['takt', 'versatz', 'nummer'].includes(p)) l[p] = num(v, l[p]); else if (p === 'haltzeit') l[p] = v === '' ? null : num(v, 0); else l[p] = v; keepFocus(recompute); return; }
    if (a === 'hz') { const l = f.lines.find((q) => q.id === id); l.haltezeiten ||= {}; if (v === '') delete l.haltezeiten[t.dataset.s]; else l.haltezeiten[t.dataset.s] = Math.max(0, num(v, 0)); keepFocus(recompute); return; }
    if (a === 'fz') { const l = f.lines.find((q) => q.id === id); l.fahrzeiten ||= {}; const n2 = num(v, 0); if (n2 > 0) l.fahrzeiten[t.dataset.k] = n2; else delete l.fahrzeiten[t.dataset.k]; keepFocus(recompute); return; }
    if (a === 'halt') { const l = f.lines.find((q) => q.id === id), s = t.dataset.s; l.halte = v ? [...new Set([...l.halte, s])] : l.halte.filter((h) => h !== s); recompute(); return; }
    if (a === 'set') { if (['von', 'bis'].includes(p)) { const m = time(v); if (m == null) { renderLeft(); return; } S[p] = m; } else if (p === 'massstab') S[p] = v; else if (p === 'zeigeBlock') S[p] = v === '1'; else S[p] = num(v, S[p]); keepFocus(recompute); return; }
    if (a === 'typ') { S.typen[id][p] = num(v, S.typen[id][p]); keepFocus(recompute); return; }
    if (a === 'zt') { const z = f.trains.find((q) => q.id === id), row = z.times.find((q) => q.st === t.dataset.s), m = time(v); if (m == null) { renderRight(); return; } row[p] = m; if (row.ab < row.an) row.ab = row.an; row.halt = row.ab > row.an || row.halt; ui.conflicts = F.checkFahrplan(f); renderCenter(); renderRight(); api.commit(); }
  });
  $('#fp-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { ui.tab = b.dataset.tab; renderRight(); } });
  const zoom = (k) => { const S = fp().settings; S.pxStunde = Math.max(60, Math.min(900, Math.round(S.pxStunde * k))); if (S.massstab === 'km') S.pxKm = Math.max(2, Math.min(40, Math.round(S.pxKm * Math.sqrt(k) * 10) / 10)); renderCenter(); api.commit(); };
  $('#fp-zoom-in').onclick = () => zoom(1.25); $('#fp-zoom-out').onclick = () => zoom(0.8);
  $('#fp-svg').onclick = () => download('bildfahrplan.svg', bildSvg(fp(), {}), 'image/svg+xml');
  $('#fp-pdf').onclick = () => printPdf(bildSheet(fp(), plan().meta, {}));
  return { refresh() { recompute(false); }, show() { recompute(false); } };
}
