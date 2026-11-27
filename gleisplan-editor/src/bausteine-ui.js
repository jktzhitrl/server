// Baustein-Fenster: Auswahl, Parameter, Vorschau, Einfügen in die Mitte der Zeichenfläche.
import { BAUSTEINE, defaults, previewSvg, insertBaustein } from './bausteine.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initBausteine(api) {
  const el = $('#bs'); let cur = BAUSTEINE[0], vals = defaults(cur);
  const pick = (id) => { cur = BAUSTEINE.find((b) => b.id === id); vals = defaults(cur); render(); };
  function preview() { try { $('#bs-prev').innerHTML = previewSvg(cur.id, vals); } catch (e) { $('#bs-prev').textContent = 'Vorschau nicht möglich: ' + e.message; } }
  function render() {
    $('#bs-list').innerHTML = BAUSTEINE.map((b) => `<button class="${b.id === cur.id ? 'on' : ''}" data-id="${b.id}"><b>${esc(b.label)}</b></button>`).join('');
    $('#bs-desc').textContent = cur.desc;
    $('#bs-params').innerHTML = cur.params.map((q) => {
      const v = vals[q.k];
      const input = q.type === 'check' ? `<input type="checkbox" data-k="${q.k}" ${v ? 'checked' : ''}>` : q.type === 'select' ? `<select data-k="${q.k}">${q.options.map(([o, l]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : `<input type="number" data-k="${q.k}" value="${v}" min="${q.min}" max="${q.max}" ${q.step ? `step="${q.step}"` : ''}>`;
      return `<div class="row"><label>${esc(q.label)}</label>${input}</div>`;
    }).join('');
    preview();
  }
  $('#bs-list').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id); });
  $('#bs-params').addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return; const q = cur.params.find((x) => x.k === k);
    vals[k] = q.type === 'check' ? e.target.checked : q.type === 'select' ? e.target.value : Number(e.target.value) || q.def; preview();
  });
  const close = () => { el.hidden = true; };
  $('#bs-close').onclick = close; el.addEventListener('click', (e) => { if (e.target === el) close(); });
  $('#bs-insert').onclick = () => {
    const [cx, cy] = api.center(), len = vals.laenge || 640;
    const ids = insertBaustein(api.plan(), cur.id, Math.round((cx - len / 2) / 8) * 8, Math.round(cy / 8) * 8, vals);
    close(); api.done(ids);
  };
  return { open() { render(); el.hidden = false; } };
}
