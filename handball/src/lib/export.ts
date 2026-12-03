// Export in PDF, Excel (XLSX), CSV und JSON. Alle Exporte entstehen im Browser aus denselben
// berechneten Tabellen wie die Anzeige.

import type { Data } from './data';
import { api } from './api';
import { ENTITY_NAMES, type Game, type GameEvent, COMPETITIONS } from '../../shared/types';
import type { GameReport } from '../../shared/report';
import { ACTIONS, actionForEvent, DETAIL_LABELS, SITUATION_LABELS } from '../../shared/actions';
import { fmtDate, fmtPct, fmtTime, playerName, gameMinute, fmtNum } from '../../shared/format';
import { perGame, type PlayerStats, type TeamStats } from '../../shared/stats';

export type Cell = string | number | null;
export interface Table {
  title: string;
  head: string[];
  body: Cell[][];
}

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const safeName = (s: string) => s.replace(/[^\wäöüÄÖÜß.-]+/g, '_').replace(/_+/g, '_').slice(0, 80);

// ---------------------------------------------------------------------------
// Formate
// ---------------------------------------------------------------------------

export function exportCsv(name: string, tables: Table[]) {
  const esc = (v: Cell) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'number' ? v.toLocaleString('de-DE', { useGrouping: false, maximumFractionDigits: 2 }) : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  tables.forEach((t, i) => {
    if (tables.length > 1) {
      if (i > 0) lines.push('');
      lines.push(esc(t.title));
    }
    lines.push(t.head.map(esc).join(';'));
    for (const r of t.body) lines.push(r.map(esc).join(';'));
  });
  // BOM + Semikolon: wird von deutschem Excel korrekt geöffnet
  downloadBlob(`${safeName(name)}.csv`, new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
}

export async function exportXlsx(name: string, tables: Table[]) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const used = new Set<string>();
  const sheets = tables.map((t) => {
    let sheet = t.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Tabelle';
    while (used.has(sheet)) sheet = sheet.slice(0, 28) + '_' + used.size;
    used.add(sheet);
    return {
      sheet,
      stickyRowsCount: 1,
      columns: t.head.map((h, i) => ({ width: Math.min(40, Math.max(8, h.length + 2, ...t.body.slice(0, 50).map((r) => String(r[i] ?? '').length + 1))) })),
      data: [t.head.map((h) => ({ value: h, fontWeight: 'bold' as const })), ...t.body.map((r) => r.map((v) => (v === null || v === undefined ? null : { value: v })))],
    };
  });
  const blob = await writeXlsxFile(sheets as never).toBlob();
  downloadBlob(`${safeName(name)}.xlsx`, blob);
}

export async function exportPdf(name: string, title: string, subtitle: string, tables: Table[], textBlocks: { title: string; lines: string[] }[] = [], landscape = true) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 12, 15);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 12, 21);
  doc.setFontSize(8);
  doc.text(`Erstellt am ${new Date().toLocaleString('de-DE')}`, w - 12, 15, { align: 'right' });
  let y = 27;
  for (const b of textBlocks) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(b.title, 12, y);
    y += 5;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    for (const l of b.lines) {
      const split = doc.splitTextToSize(`• ${l}`, w - 24);
      if (y + split.length * 4 > doc.internal.pageSize.getHeight() - 12) {
        doc.addPage();
        y = 15;
      }
      doc.text(split, 12, y);
      y += split.length * 4;
    }
    y += 3;
  }
  const pageH = doc.internal.pageSize.getHeight();
  for (const t of tables) {
    if (t.body.length === 0) continue;
    if (y > pageH - 30) {
      doc.addPage();
      y = 15;
    }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(t.title, 12, y);
    autoTable(doc, {
      startY: y + 2,
      head: [t.head],
      body: t.body.map((r) => r.map((v) => (v === null || v === undefined ? '–' : typeof v === 'number' ? v.toLocaleString('de-DE', { maximumFractionDigits: 1 }) : v))),
      theme: 'striped',
      styles: { fontSize: t.head.length > 14 ? 6.5 : 8, cellPadding: 1.2 },
      headStyles: { fillColor: [15, 118, 110] },
      margin: { left: 12, right: 12 },
      showHead: 'everyPage',
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }
  doc.save(`${safeName(name)}.pdf`);
}

// ---------------------------------------------------------------------------
// Tabellen-Bausteine
// ---------------------------------------------------------------------------

const pct = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

export function gameTitle(data: Data, g: Game) {
  return `${g.home ? data.team[0]?.name || 'Heim' : data.opponentName(g.opponent_id)} – ${g.home ? data.opponentName(g.opponent_id) : data.team[0]?.name || 'Gast'}`;
}

export function gameReportTables(data: Data, g: Game, r: GameReport): Table[] {
  const field = r.playerRows.filter((p) => p.position !== 'TW' || p.d.shots > 0 || p.d.gk_faced === 0);
  const gks = r.playerRows.filter((p) => p.d.gk_faced > 0);
  return [
    {
      title: 'Überblick',
      head: ['Kennzahl', 'Wert'],
      body: [
        ['Spiel', gameTitle(data, g)],
        ['Datum', fmtDate(g.kickoff, true)],
        ['Wettbewerb', COMPETITIONS.find((c) => c.key === g.competition)?.label ?? g.competition],
        ['Endergebnis (eigene:Gegner)', `${r.score.own}:${r.score.opp}`],
        ['Halbzeit', r.halftime ? `${r.halftime.own}:${r.halftime.opp}` : '–'],
        ['Wurfquote', `${fmtPct(r.d.shot_pct)} (${r.d.goals_shot}/${r.d.shots})`],
        ['Feldwurfquote', `${fmtPct(r.d.field_pct)} (${r.d.goals_field_shot}/${r.d.shots_field})`],
        ['7m-Quote', `${fmtPct(r.d.sevenm_pct)} (${r.line.goals_7m}/${r.d.shots_7m})`],
        ['Tempogegenstöße', `${fmtPct(r.d.fb_pct)} (${r.line.goals_fb}/${r.d.shots_fb})`],
        ['Torhüterquote', `${fmtPct(r.d.save_pct)} (${r.line.gk_saves}/${r.d.gk_faced})`],
        ['Technische Fehler', r.d.tech_faults],
        ['Ballverluste', r.line.turnovers],
        ['Ballgewinne', r.line.steals],
        ['Zeitstrafen', `${r.line.two_min} (${r.d.penalty_min} Min.)`],
        ['Größte Führung', r.biggestLead ? `${r.biggestLead.diff} (${fmtTime(r.biggestLead.time_s)})` : '–'],
        ['Größter Rückstand', r.biggestDeficit ? `${r.biggestDeficit.diff} (${fmtTime(r.biggestDeficit.time_s)})` : '–'],
        ['Längste eigene Torserie', r.longestRunOwn ? r.longestRunOwn.count : '–'],
        ['Letzte 5 Minuten', `${r.last5.own}:${r.last5.opp}`],
      ],
    },
    {
      title: 'Spielabschnitte',
      head: ['Minuten', 'Tore', 'Gegentore', 'Würfe', 'Wurfquote', 'Techn. Fehler', 'Ballverluste', 'Paraden', 'Zeitstrafen'],
      body: r.segments.map((s) => [s.label, s.goals, s.conceded, s.d.shots, pct(s.d.shot_pct), s.d.tech_faults, s.line.turnovers, s.line.gk_saves, s.line.two_min]),
    },
    {
      title: 'Feldspieler',
      head: ['Nr.', 'Spieler', 'Pos.', 'Tore', 'Würfe', 'Quote %', '7m', 'TG', 'Assists', 'Beteil.', 'TF', 'Ballverl.', 'Ballgew.', 'Blocks', '2 Min', 'Gelb', 'Rot', 'Blau'],
      body: field.map((p) => [
        p.jersey,
        playerName(p.player),
        p.position,
        p.line.goals,
        p.d.shots,
        pct(p.d.shot_pct),
        `${p.line.goals_7m}/${p.d.shots_7m}`,
        `${p.line.goals_fb}/${p.d.shots_fb}`,
        p.line.assists,
        p.d.goal_involvements,
        p.d.tech_faults,
        p.line.turnovers,
        p.line.steals,
        p.line.blocks,
        p.line.two_min,
        p.line.yellow,
        p.line.red,
        p.line.blue,
      ]),
    },
    {
      title: 'Torhüter',
      head: ['Nr.', 'Torhüter', 'Paraden', 'Gegentore', 'Quote %', '7m gehalten', 'TG gehalten', 'Assists', 'Tore'],
      body: gks.map((p) => [p.jersey, playerName(p.player), p.line.gk_saves, p.line.gk_conceded, pct(p.d.save_pct), `${p.line.gk_saves_7m}/${p.d.gk_faced_7m}`, `${p.line.gk_saves_fb}/${p.d.gk_faced_fb}`, p.line.assists, p.line.goals]),
    },
  ];
}

export function rawEventTable(data: Data, events: GameEvent[], games: Game[]): Table {
  const gameById = new Map(games.map((g) => [g.id, g]));
  const sorted = [...events].sort((a, b) => (gameById.get(a.game_id)?.kickoff ?? '').localeCompare(gameById.get(b.game_id)?.kickoff ?? '') || a.time_s - b.time_s);
  return {
    title: 'Spielaktionen',
    head: ['Aktions-ID', 'Spiel-ID', 'Datum', 'Gegner', 'Halbzeit', 'Spielzeit', 'Minute', 'Spieler-ID', 'Spieler', 'Aktion', 'Typ', 'Situation', 'Detail', 'Erfasst am'],
    body: sorted.map((e) => {
      const g = gameById.get(e.game_id);
      const p = e.player_id ? data.playerById.get(e.player_id) : undefined;
      return [
        e.id,
        e.game_id,
        g ? fmtDate(g.kickoff) : '',
        g ? data.opponentName(g.opponent_id) : '',
        e.period,
        fmtTime(e.time_s),
        gameMinute(e.time_s),
        e.player_id,
        e.player_id ? playerName(p) : '(ohne Spieler)',
        actionForEvent(e, p?.position === 'TW')?.label ?? e.type,
        e.type,
        e.situation ? SITUATION_LABELS[e.situation] : '',
        e.detail ? DETAIL_LABELS[e.detail] ?? e.detail : '',
        new Date(e.created_at).toLocaleString('de-DE'),
      ];
    }),
  };
}

export function playerStatsTable(data: Data, stats: PlayerStats[], title = 'Spielerstatistik', jersey?: (pid: string) => number | null): Table {
  return {
    title,
    head: [
      'Nr.',
      'Spieler',
      'Position',
      'Kaderspiele',
      'Tore',
      'Würfe',
      'Wurfquote %',
      'Feldtore',
      'Feldwürfe',
      'Feldwurfquote %',
      '7m-Tore',
      '7m-Versuche',
      '7m-Quote %',
      'TG-Tore',
      'TG-Versuche',
      'Fehlwürfe',
      'Gehalten',
      'Geblockt',
      'Pfosten/Latte',
      'Assists',
      'Torbeteiligungen',
      'Techn. Fehler',
      'Fehlpässe',
      'Fangfehler',
      'Schritte',
      'Stürmerfouls',
      'Doppeldribbling',
      'Ballverluste',
      '7m herausgeholt',
      '2 Min herausgeholt',
      'Ballgewinne',
      'Abgefangen',
      'Blocks',
      'Abwehraktionen gesamt',
      '7m verursacht',
      'Gelb',
      '2 Min',
      'Rot',
      'Blau',
      'Strafminuten',
      'Tore/Spiel',
      'Assists/Spiel',
      'Ballverluste/Spiel',
      'Ballgewinne/Spiel',
      'TF/Spiel',
      'Strafmin./Spiel',
      'Paraden',
      'Gegentore (zugeordnet)',
      'Paradequote %',
      '7m-Paradequote %',
      'TG-Paradequote %',
      'Paraden/Spiel',
      'Gegentore/Spiel',
    ],
    body: stats.map((s) => {
      const p = data.playerById.get(s.player_id);
      const l = s.line;
      const d = s.d;
      const n = s.roster_games;
      const pg = (v: number) => {
        const x = perGame(v, n);
        return x === null ? null : Math.round(x * 100) / 100;
      };
      return [
        jersey ? jersey(s.player_id) : (p?.jersey_number ?? null),
        playerName(p),
        p?.position ?? '',
        n,
        l.goals,
        d.shots,
        pct(d.shot_pct),
        d.goals_field_all,
        d.shots_field,
        pct(d.field_pct),
        l.goals_7m,
        d.shots_7m,
        pct(d.sevenm_pct),
        l.goals_fb,
        d.shots_fb,
        d.misses,
        l.miss_saved,
        l.miss_blocked,
        l.miss_post,
        l.assists,
        d.goal_involvements,
        d.tech_faults,
        l.tf_pass,
        l.tf_catch,
        l.tf_steps,
        l.tf_foul,
        l.tf_dribble,
        l.turnovers,
        l.drawn_7m,
        l.drawn_2min,
        l.steals,
        l.interceptions,
        l.blocks,
        d.def_total,
        l.caused_7m,
        l.yellow,
        l.two_min,
        l.red,
        l.blue,
        d.penalty_min,
        pg(l.goals),
        pg(l.assists),
        pg(l.turnovers),
        pg(l.steals),
        pg(d.tech_faults),
        pg(d.penalty_min),
        l.gk_saves,
        l.gk_conceded,
        pct(d.save_pct),
        pct(d.save_pct_7m),
        pct(d.save_pct_fb),
        pg(l.gk_saves),
        pg(l.gk_conceded),
      ];
    }),
  };
}

export function teamStatsTable(t: TeamStats, title = 'Mannschaft'): Table {
  const d = t.d;
  return {
    title,
    head: ['Kennzahl', 'Wert'],
    body: [
      ['Spiele', t.games],
      ['Siege', t.wins],
      ['Unentschieden', t.draws],
      ['Niederlagen', t.losses],
      ['Siegquote %', pct(t.win_pct)],
      ['Tore', t.goals_for],
      ['Gegentore', t.goals_against],
      ['Tordifferenz', t.diff],
      ['Tore pro Spiel', t.avg_for === null ? null : Math.round(t.avg_for * 10) / 10],
      ['Gegentore pro Spiel', t.avg_against === null ? null : Math.round(t.avg_against * 10) / 10],
      ['Würfe', d.shots],
      ['Wurfquote %', pct(d.shot_pct)],
      ['Feldwurfquote %', pct(d.field_pct)],
      ['7m-Versuche', d.shots_7m],
      ['7m-Quote %', pct(d.sevenm_pct)],
      ['Tempogegenstoßquote %', pct(d.fb_pct)],
      ['Paraden', t.line.gk_saves],
      ['Torhüterquote %', pct(d.save_pct)],
      ['Assists', t.line.assists],
      ['Technische Fehler', d.tech_faults],
      ['Ballverluste', t.line.turnovers],
      ['Ballgewinne', t.line.steals],
      ['Blocks', t.line.blocks],
      ['Zeitstrafen', t.line.two_min],
      ['Strafminuten', d.penalty_min],
      ['Gelbe Karten', t.line.yellow],
      ['Rote Karten', t.line.red],
      ['Blaue Karten', t.line.blue],
    ],
  };
}

export function gamesTable(data: Data, t: TeamStats): Table {
  return {
    title: 'Spiele',
    head: ['Datum', 'Gegner', 'Heim/Auswärts', 'Wettbewerb', 'Tore', 'Gegentore', 'Ergebnis', 'Wurfquote %', 'Würfe', '7m', 'Paradequote %', 'TF', 'Ballverluste', 'Strafminuten'],
    body: t.perGame.map((p) => [
      fmtDate(p.game.kickoff),
      data.opponentName(p.game.opponent_id),
      p.game.home ? 'Heim' : 'Auswärts',
      COMPETITIONS.find((c) => c.key === p.game.competition)?.label ?? '',
      p.own,
      p.opp,
      p.result === 'S' ? 'Sieg' : p.result === 'N' ? 'Niederlage' : 'Unentschieden',
      pct(p.d.shot_pct),
      p.d.shots,
      `${p.line.goals_7m}/${p.d.shots_7m}`,
      pct(p.d.save_pct),
      p.d.tech_faults,
      p.line.turnovers,
      p.d.penalty_min,
    ]),
  };
}

// ---------------------------------------------------------------------------
// Datensicherung
// ---------------------------------------------------------------------------

export async function downloadBackup() {
  const b = await api<Record<string, unknown>>('/api/backup', { timeoutMs: 60000 });
  downloadBlob(`handball-sicherung-${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }));
}

export interface BackupFile {
  format: string;
  version: number;
  created_at: string;
  data: Record<string, Record<string, unknown>[]>;
}

export function parseBackup(text: string): BackupFile {
  const b = JSON.parse(text) as BackupFile;
  if (b.format !== 'handball-analytics-backup' || typeof b.data !== 'object') throw new Error('Keine gültige Sicherungsdatei von Handball Analytics.');
  return b;
}

/** Spielt eine Sicherung paketweise ein (D1-freundlich). */
export async function restoreBackup(b: BackupFile, onProgress?: (msg: string) => void) {
  await api('/api/restore/begin', { method: 'POST', body: { confirm: 'WIEDERHERSTELLEN' } });
  await bulkUpload(b.data, onProgress);
}

export async function bulkUpload(data: Record<string, Record<string, unknown>[]>, onProgress?: (msg: string) => void) {
  for (const entity of ENTITY_NAMES) {
    const rows = data[entity] ?? [];
    for (let i = 0; i < rows.length; i += 400) {
      onProgress?.(`${entity}: ${Math.min(i + 400, rows.length)} / ${rows.length}`);
      await api('/api/bulk', { method: 'POST', body: { entity, rows: rows.slice(i, i + 400) }, timeoutMs: 60000 });
    }
  }
}

export function personalDataExport(data: Data, playerId: string) {
  const p = data.playerById.get(playerId);
  const out = {
    exportiert_am: new Date().toISOString(),
    spieler: p,
    saisonkader: data.season_player.filter((s) => s.player_id === playerId),
    spielkader: data.roster.filter((r) => r.player_id === playerId),
    aktionen: data.event.filter((e) => e.player_id === playerId),
  };
  downloadBlob(`personendaten-${safeName(playerName(p))}.json`, new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
}

export { ACTIONS, fmtNum };
