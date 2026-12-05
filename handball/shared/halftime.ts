// Halbzeit-Auswertung: regelbasierte Stichpunkte für die Kabinenansprache. Reine Funktion –
// jede Aussage folgt aus Zählungen des Spielberichts bis zum gewählten Zeitpunkt (keine KI).

import type { GameReport } from './report.ts';
import { fmtPct, fmtTime, playerName } from './format.ts';

export type NoteTone = 'good' | 'bad' | 'warn' | 'info';
export interface HalftimeNote {
  tone: NoteTone;
  text: string;
}

export function halftimeNotes(r: GameReport): HalftimeNote[] {
  const out: HalftimeNote[] = [];
  const name = (p: GameReport['playerRows'][number]) => playerName(p.player, true);
  const diff = r.score.own - r.score.opp;

  if (r.d.shots === 0 && r.line.gk_saves === 0 && r.progression.length === 0) return [{ tone: 'info', text: 'Bisher wurden keine Aktionen erfasst.' }];

  out.push({
    tone: diff > 0 ? 'good' : diff < 0 ? 'bad' : 'info',
    text: `Stand ${r.score.own}:${r.score.opp}${diff ? ` (${diff > 0 ? 'Führung' : 'Rückstand'} ${Math.abs(diff)})` : ' (ausgeglichen)'}.`,
  });

  // Wurfquote
  if (r.d.shots > 0) {
    const pct = r.d.shot_pct ?? 0;
    out.push({
      tone: pct >= 60 ? 'good' : pct < 45 ? 'bad' : 'info',
      text: `Wurfquote ${fmtPct(r.d.shot_pct)} (${r.d.goals_shot}/${r.d.shots})${r.d.shots_field ? `, aus dem Feld ${fmtPct(r.d.field_pct)} (${r.d.goals_field_shot}/${r.d.shots_field})` : ''}.`,
    });
  }
  if (r.line.miss_saved >= 4) out.push({ tone: 'warn', text: `Der gegnerische Torwart hat ${r.line.miss_saved} Würfe gehalten.` });
  if (r.line.miss_post >= 3) out.push({ tone: 'info', text: `${r.line.miss_post} Würfe an Pfosten oder Latte.` });

  // Werfer
  const shooters = r.playerRows.filter((p) => p.d.shots > 0);
  const top = [...shooters].sort((a, b) => b.line.goals - a.line.goals || (b.d.shot_pct ?? 0) - (a.d.shot_pct ?? 0))[0];
  if (top && top.line.goals >= 3) out.push({ tone: 'good', text: `Bester Werfer: ${name(top)} mit ${top.line.goals} Toren (${top.d.goals_shot}/${top.d.shots}).` });
  for (const p of shooters.filter((p) => p.d.shots >= 4 && (p.d.shot_pct ?? 100) < 40 && p !== top)) {
    out.push({ tone: 'bad', text: `${name(p)}: ${p.d.goals_shot} Tor${p.d.goals_shot === 1 ? '' : 'e'} aus ${p.d.shots} Würfen.` });
  }
  if (r.d.shots_7m > 0) out.push({ tone: r.line.misses_7m > 1 ? 'warn' : 'info', text: `7m: ${r.line.goals_7m} von ${r.d.shots_7m} verwandelt.` });

  // Ballverluste
  if (r.line.turnovers >= 4) {
    const worst = [...r.playerRows].filter((p) => p.line.turnovers >= 2).sort((a, b) => b.line.turnovers - a.line.turnovers);
    out.push({
      tone: r.line.turnovers >= 6 ? 'bad' : 'warn',
      text: `${r.line.turnovers} Ballverluste (davon ${r.d.tech_faults} technische Fehler)${worst.length ? ` – am häufigsten ${worst.slice(0, 2).map((p) => `${name(p)} (${p.line.turnovers})`).join(', ')}` : ''}.`,
    });
  }

  // Strafen
  for (const p of r.playerRows.filter((p) => p.line.two_min >= 2 && p.line.red === 0)) {
    out.push({ tone: 'warn', text: `Achtung: ${name(p)} hat schon ${p.line.two_min} Zeitstrafen – bei der dritten folgt die Disqualifikation.` });
  }
  for (const p of r.playerRows.filter((p) => p.line.yellow > 0 && p.line.two_min === 0 && p.line.red === 0)) {
    out.push({ tone: 'info', text: `${name(p)} ist verwarnt (Gelb).` });
  }

  // Torhüter
  for (const p of r.playerRows.filter((p) => p.d.gk_faced > 0)) {
    const pct = p.d.save_pct ?? 0;
    out.push({ tone: pct >= 35 ? 'good' : pct < 25 ? 'bad' : 'info', text: `Torhüter ${name(p)}: ${p.line.gk_saves} Paraden bei ${p.d.gk_faced} Würfen (${fmtPct(p.d.save_pct)}).` });
  }

  // Läufe und Schlussphase
  if (r.longestRunOpp && r.longestRunOpp.count >= 3) out.push({ tone: 'bad', text: `Längste gegnerische Serie: ${r.longestRunOpp.count} Tore in Folge (${fmtTime(r.longestRunOpp.from_s)}–${fmtTime(r.longestRunOpp.to_s)}).` });
  if (r.longestRunOwn && r.longestRunOwn.count >= 3) out.push({ tone: 'good', text: `Eigene beste Serie: ${r.longestRunOwn.count} Tore in Folge (${fmtTime(r.longestRunOwn.from_s)}–${fmtTime(r.longestRunOwn.to_s)}).` });
  const lastSeg = [...r.segments].reverse().find((s) => s.goals + s.conceded > 0);
  if (lastSeg) {
    const d = lastSeg.goals - lastSeg.conceded;
    out.push({ tone: d > 0 ? 'good' : d < 0 ? 'bad' : 'info', text: `Minute ${lastSeg.label}: ${lastSeg.goals}:${lastSeg.conceded}.` });
  }
  return out;
}
