// Fenster „Gleisplan aus dem Fahrplan erzeugen“: Vorschlag prüfen/ändern, Vorschau, Erzeugen.
import { analyse, baue, artName } from './bauplan.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initBauplan(api) {
  const el = $('#bp'); let rows = [], o = { signale: true, block: true, gleiswechsel: true, zusatz: true, eingabe: false, ziel: 'ersetzen' };
  const leer = () => { const p = api.plan(); return !Object.keys(p.nodes).length && !Object.keys(p.edges).length; };
  const artFor = (r) => (r.abzw && r.art === 'abzw' ? 'abzw' : r.kopf ? 'end' : r.gleise >= 2 ? (['hp', 'durch', 'end'].includes(r.art) ? 'bf' : r.art) : r.halte ? 'hp' : 'durch');
  function preview() {
    const box = $('#bp-prev'); if (!rows.length) { box.innerHTML = ''; return; }
    // Schema (nicht maßstäblich): je Betriebsstelle so viele Linien wie Gleise, dazwischen die Strecke
    const step = 130, W = rows.length * step + 40, H = 130, cy = 70; let s = '';
    rows.forEach((r, i) => { if (i + 1 >= rows.length) return; const x1 = 20 + step / 2 + i * step, x2 = x1 + step; s += `<line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="currentColor" stroke-width="3"/>` + (r.br >= 2 ? `<line x1="${x1}" y1="${cy - 9}" x2="${x2}" y2="${cy - 9}" stroke="currentColor" stroke-width="3"/>` : ''); });
    s += `<line x1="20" y1="${cy}" x2="${20 + step / 2}" y2="${cy}" stroke="currentColor" stroke-width="3"/><line x1="${W - 20 - step / 2}" y1="${cy}" x2="${W - 20}" y2="${cy}" stroke="currentColor" stroke-width="3"/>`;
    rows.forEach((r, i) => {
      const x = 20 + step / 2 + i * step, n = r.gleise, w = n >= 2 ? 78 : r.halte ? 44 : 18;
      if (n >= 2) for (let g = 0; g < n; g++) s += `<line x1="${x - w / 2}" y1="${cy - g * 9}" x2="${x + w / 2}" y2="${cy - g * 9}" stroke="currentColor" stroke-width="${g === 0 ? 3 : 2}"/>`;
      if (n >= 2 && !(r.bl >= 2 && r.br >= 2)) s += `<path d="M${x - w / 2 - 12} ${cy}L${x - w / 2} ${cy}M${x - w / 2} ${cy}L${x - w / 2 + 10} ${cy - 9}M${x + w / 2 + 12} ${cy}L${x + w / 2} ${cy}M${x + w / 2} ${cy}L${x + w / 2 - 10} ${cy - 9}" stroke="currentColor" stroke-width="2" fill="none"/>`;
      if (r.halte) s += `<rect x="${x - w / 2 + 6}" y="${cy + 5}" width="${w - 12}" height="6" fill="#1a73e8"/>`;
      if (r.kopf) s += `<line x1="${i === 0 ? 20 : W - 20}" y1="${cy - 10}" x2="${i === 0 ? 20 : W - 20}" y2="${cy + 10}" stroke="currentColor" stroke-width="4"/>`;
      s += `<text x="${x}" y="${cy + 34}" font-size="12" text-anchor="middle" fill="currentColor" font-weight="600">${esc(r.name)}</text><text x="${x}" y="${cy + 48}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".65">${esc(artName(r))}</text>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="color:var(--ink)">${s}</svg>`;
  }
  function render() {
    const fp = api.fahrplan();
    if (!fp || fp.stations.length < 1) { $('#bp-desc').textContent = 'Im Fahrplan sind noch keine Orte angelegt. Bitte zuerst Strecke (Orte mit Kilometer) und Linien eintragen, z. B. über „Schnelleingabe“.'; $('#bp-opts').innerHTML = ''; $('#bp-tab').innerHTML = ''; $('#bp-prev').innerHTML = ''; $('#bp-go').disabled = true; return; }
    $('#bp-go').disabled = false;
    rows = analyse(fp, { mitEingabeGleise: o.eingabe });
    $('#bp-desc').textContent = `${rows.length} Betriebsstellen aus ${fp.lines.length} Linie(n) und ${fp.trains.length} Zügen abgeleitet. Prüfe den Vorschlag und passe bei Bedarf die Gleiszahl an.`;
    $('#bp-opts').innerHTML = `<label><input type="checkbox" data-o="signale" ${o.signale ? 'checked' : ''}> Signale einbauen</label>
      <label><input type="checkbox" data-o="block" ${o.block ? 'checked' : ''} ${o.signale ? '' : 'disabled'}> Blocksignale (Selbstblock) auf freier Strecke, Abstand ca. 2 km</label>
      <label><input type="checkbox" data-o="gleiswechsel" ${o.gleiswechsel ? 'checked' : ''}> Gleiswechselbetrieb: Gleiswechsel an Bahnhöfen/Haltepunkten zweigleisiger Strecken, Signale in beide Richtungen</label>
      <label><input type="checkbox" data-o="zusatz" ${o.zusatz ? 'checked' : ''} ${o.signale ? '' : 'disabled'}> Zusatzanzeiger (Zs 3) an Hauptsignalen</label>
      <label><input type="checkbox" data-o="eingabe" ${o.eingabe ? 'checked' : ''}> Gleiszahl aus der Orte-Eingabe als Mindestwert</label>
      <label>Ziel <select data-o="ziel"><option value="ersetzen" ${o.ziel === 'ersetzen' ? 'selected' : ''}>Aktuellen Plan ersetzen${leer() ? '' : ' (vorhandene Elemente werden entfernt)'}</option><option value="anfuegen" ${o.ziel === 'anfuegen' ? 'selected' : ''}>Unterhalb des vorhandenen Plans anfügen</option></select></label>`;
    $('#bp-tab').innerHTML = `<tr><th>Betriebsstelle</th><th>km</th><th>Art</th><th>Gleise</th><th>Begründung</th></tr>` + rows.map((r, i) => `<tr><td><b>${esc(r.name)}</b></td><td>${String(r.km).replace('.', ',')}</td><td>${esc(artName(r))}<br><small>Strecke: ${r.bl >= 2 ? '2' : '1'} | ${r.br >= 2 ? '2' : '1'} Gleis${''}</small></td><td><input type="number" min="1" max="8" value="${r.gleise}" data-i="${i}" min="${Math.max(1, r.bl, r.br)}" style="width:54px"></td><td><small>${esc(r.gruende.join('; '))}</small></td></tr>`).join('');
    preview();
  }
  $('#bp-opts').addEventListener('change', (e) => { const k = e.target.dataset.o; if (!k) return; o[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; render(); });
  $('#bp-tab').addEventListener('change', (e) => {
    const i = e.target.dataset.i; if (i == null) return; const r = rows[+i];
    r.gleise = Math.max(1, r.bl, r.br, Math.min(8, Math.round(+e.target.value) || 1)); e.target.value = r.gleise; r.art = artFor(r);
    $('#bp-tab').rows[+i + 1].cells[2].firstChild.textContent = artName(r); preview();
  });
  const close = () => { el.hidden = true; };
  $('#bp-close').onclick = close; el.addEventListener('click', (e) => { if (e.target === el) close(); });
  $('#bp-go').onclick = () => {
    const res = baue(api.plan(), api.fahrplan(), { vorschlag: rows, signale: o.signale, block: o.block, gleiswechsel: o.gleiswechsel, zusatz: o.zusatz, ersetzen: o.ziel === 'ersetzen' });
    close(); api.done(res);
  };
  return { open() { o.ziel = leer() ? 'ersetzen' : 'anfuegen'; render(); el.hidden = false; } };
}
