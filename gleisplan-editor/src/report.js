// Prüfbericht: eigenständiges HTML-Dokument (Drucken/PDF über den Browser). Rein, ohne DOM.
import { RULE_INFO } from './validator.js';
import { SIGNAL_KINDS, edgeGeom } from './model.js';
import { tables } from './export.js';
import { checkFahrplan, normalizeFahrplan, fmtT } from './fahrplan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KONFLIKT = { gegenzug: 'Gegenzug', ueberholung: 'Überholung', folge: 'Zugfolge', belegung: 'Belegung' };
const NODE = { switch: 'Weiche', crossing: 'EKW', dkw: 'DKW', point: 'Gleispunkt', buffer: 'Gleisabschluss', label: 'Text', building: 'Gebäude', schluessel: 'Schlüsselsperre' };

/** Lesbare Bezeichnung eines Elements. */
export function elementLabel(plan, id) {
  const n = plan.nodes[id], e = plan.edges[id], o = plan.objects[id];
  if (n) return `${NODE[n.kind] || n.kind}${n.props.name ? ' ' + n.props.name : ''}`;
  if (e) return `Gleis ${e.props.name || '–'}`;
  if (o?.type === 'signal') return `${SIGNAL_KINDS[o.kind]?.label || o.kind}${o.props.name ? ' ' + o.props.name : ''}`;
  if (o?.type === 'platform') return `Bahnsteig ${o.props.name || ''}`;
  return id;
}

export function reportHtml(plan, result) {
  const { issues, km, idx } = result, M = plan.meta, rules = plan.settings.rules, err = issues.filter((i) => i.sev === 'error').length, warn = issues.length - err;
  const per = Object.fromEntries(Object.keys(RULE_INFO).map((r) => [r, issues.filter((i) => i.rule === r)]));
  const tb = tables(plan, { km, idx }), fpr = plan.fahrplan ? normalizeFahrplan(plan.fahrplan) : null, fpc = fpr && fpr.stations.length && fpr.trains.length ? checkFahrplan(fpr) : null;
  const verdict = !issues.length ? '<span class="ok">Keine Verstöße gegen die aktiven Prüfregeln</span>' : `<span class="bad">${err} Fehler, ${warn} Warnung${warn === 1 ? '' : 'en'}</span>`;
  const rows = Object.entries(RULE_INFO).map(([r, i]) => `<tr><td>${r}</td><td><b>${esc(i.title)}</b><br><small>${esc(i.desc)}</small></td><td>${esc(i.src)}</td><td class="${per[r].length ? 'bad' : 'ok'}">${per[r].length ? per[r].length + ' Meldung' + (per[r].length === 1 ? '' : 'en') : '✓ bestanden'}</td></tr>`).join('');
  const found = issues.length ? issues.map((i, k) => `<tr><td>${k + 1}</td><td class="${i.sev === 'error' ? 'bad' : 'warn'}">${i.sev === 'error' ? 'Fehler' : 'Warnung'}</td><td>${i.rule}</td><td>${esc(i.msg)}</td><td>${i.targets.map((t) => esc(elementLabel(plan, t))).join(', ')}</td></tr>`).join('') : '<tr><td colspan="5" class="ok">Keine Meldungen.</td></tr>';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Prüfbericht ${esc(M.title)}</title><style>
@page{size:A4;margin:16mm}body{font:12px/1.45 Arial,Helvetica,sans-serif;color:#111;margin:0;padding:24px;max-width:980px}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:22px 0 6px;border-bottom:1px solid #999;padding-bottom:3px}
table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}small{color:#555}
.ok{color:#188038;font-weight:600}.bad{color:#c5221f;font-weight:700}.warn{color:#b06000;font-weight:700}.meta td{border:0;padding:1px 10px 1px 0}.note{color:#555;margin-top:18px;font-size:11px}
.sum{font-size:15px;margin:8px 0}@media print{body{padding:0}}</style></head><body>
<h1>Prüfbericht Gleisplan</h1><table class="meta"><tr><td>Bezeichnung</td><td><b>${esc(M.title)}</b></td><td>Plan-Nr.</td><td>${esc(M.planNo)}</td></tr><tr><td>Bearbeiter</td><td>${esc(M.author)}</td><td>Datum</td><td>${esc(M.date)}</td></tr><tr><td>Regelwerk</td><td>${esc(M.regelwerk)}</td><td>Erstellt</td><td>${new Date().toISOString().slice(0, 10)}</td></tr></table>
<p class="sum">Ergebnis: ${verdict}</p>
<h2>Umfang</h2><p>${Object.entries(tb.count).map(([k, v]) => `${esc(k)}: <b>${v}</b>`).join(' · ')}</p>
<h2>Geprüfte Regeln</h2><table><tr><th>ID</th><th>Regel</th><th>Quelle / Herkunft</th><th>Ergebnis</th></tr>${rows}</table>
<h2>Meldungen</h2><table><tr><th>Nr.</th><th>Schwere</th><th>Regel</th><th>Meldung</th><th>Elemente</th></tr>${found}</table>
<h2>Verwendete Prüfparameter</h2><table><tr><th>Parameter</th><th>Wert</th></tr><tr><td>Durchrutschweg (Mindestlänge)</td><td>${rules.dWeg} m</td></tr><tr><td>Mindestgleisabstand</td><td>${rules.minGap} m</td></tr><tr><td>Mindest-Zwischengerade (Gegenbogen)</td><td>${rules.minZw} m</td></tr><tr><td>Mindestradius Hauptgleis / Nebengleis</td><td>${rules.minRadiusHaupt} m / ${rules.minRadiusNeben} m</td></tr><tr><td>Maßstab (schematisch)</td><td>1 Einheit = ${plan.settings.mPerUnit} m</td></tr></table>
${fpc ? `<h2>Fahrplan</h2><p>${fpr.stations.length} Betriebsstellen, ${fpr.lines.length} Linien, ${fpr.trains.length} Züge (${fmtT(fpr.settings.von)}–${fmtT(fpr.settings.bis)}). ${fpc.length ? `<span class="bad">${fpc.length} Konflikt${fpc.length === 1 ? '' : 'e'}</span>` : '<span class="ok">Keine Konflikte</span>'}</p>${fpc.length ? `<table><tr><th>Art</th><th>Meldung</th></tr>${fpc.map((c) => `<tr><td>${esc(KONFLIKT[c.kind] || c.kind)}</td><td>${esc(c.msg)}</td></tr>`).join('')}</table>` : ''}` : ''}
<p class="note"><b>Hinweis:</b> Die Prüfung ist eine automatische Plausibilitätsprüfung des Editors. Schwellenwerte (Durchrutschweg, Gleisabstand, Zwischengerade, Radien) sind einstellbare Platzhalter und keine Auslegung der Regelwerke; die Prüfung von Flankenschutz ist vereinfacht (Schutzweichen werden nicht berücksichtigt). Sie ersetzt keine fachliche Prüfung und Freigabe.</p></body></html>`;
}
