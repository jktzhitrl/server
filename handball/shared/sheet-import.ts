// Statistikbogen nachtragen: Fehlwürfe, Paraden, Ballgewinne und technische Fehler von einem
// Papierbogen in ein aus dem Spielbericht übernommenes Spiel übertragen. Reine Funktionen.
//
// - Danach zählt das Spiel in Wurf- und Feldwurfquote: Tore und 7m aus dem Spielbericht
//   bekommen detail 'report_sheet' (statt 'report').
// - Nachgetragene Ereignisse haben detail 'sheet' und period 0 (Zeitpunkt unbekannt): Sie zählen in
//   allen Summen und Quoten, aber nicht im Spielverlauf, in Halbzeit- oder Abschnittsvergleichen.
// - Per Bogen zugeordnete Gegentore bekommen detail 'sheet_gk'; in Zeitausschnitten zählen sie ohne Torhüter
//   (siehe forTimeSlice in stats.ts), da die Paraden keinen Zeitpunkt haben.
// - Erneutes Nachtragen ersetzt die zuvor nachgetragenen Werte.

import type { GameEvent } from './types.ts';

export const SHEET_DETAIL = 'sheet';
export const REPORT_SHEET_DETAIL = 'report_sheet';
export const SHEET_GK_DETAIL = 'sheet_gk'; // Gegentor, das per Bogen einem Torhüter zugeordnet wurde
export const SHEET_NOTE = 'Fehlwürfe und Paraden aus dem Statistikbogen nachgetragen – das Spiel zählt in der Wurfquote.';

export interface SheetFieldRow {
  player_id: string;
  misses: number; // Fehlwürfe wie auf dem Bogen: inklusive vergebener 7m
  steals: number;
  turnovers: number;
}

export interface SheetGkRow {
  player_id: string;
  saves: number;
  faced: number; // Würfe aufs Tor (Paraden + Gegentore), wie "17/48" auf dem Bogen
}

export interface SheetValues {
  field: SheetFieldRow[];
  gk: SheetGkRow[];
}

export interface SheetContext {
  newId: () => string;
  now: string;
  createdBy: string | null;
  deviceId: string | null;
}

const live = (events: GameEvent[]) => events.filter((e) => !e.deleted);

/** Spiel stammt aus einem Spielbericht (ggf. schon ergänzt) – nur dann wird der Bogen angeboten. */
export const isReportGame = (events: GameEvent[]) => live(events).some((e) => e.detail === 'report' || e.detail === REPORT_SHEET_DETAIL);

export const hasSheet = (events: GameEvent[]) => live(events).some((e) => e.detail === SHEET_DETAIL || e.detail === REPORT_SHEET_DETAIL);

/** Vergebene 7m je Spieler (aus dem Spielbericht) – werden von den Fehlwürfen des Bogens abgezogen. */
export function missed7m(events: GameEvent[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of live(events)) if (e.type === 'miss' && e.situation === '7m' && e.player_id) m.set(e.player_id, (m.get(e.player_id) ?? 0) + 1);
  return m;
}

/** Bisher nachgetragene Werte, um den Dialog vorzubelegen. */
export function currentSheet(events: GameEvent[]): SheetValues {
  const ev = live(events);
  const m7 = missed7m(ev);
  const field = new Map<string, SheetFieldRow>();
  const f = (id: string) => field.get(id) ?? (field.set(id, { player_id: id, misses: m7.get(id) ?? 0, steals: 0, turnovers: 0 }), field.get(id)!);
  const gk = new Map<string, SheetGkRow>();
  const g = (id: string) => gk.get(id) ?? (gk.set(id, { player_id: id, saves: 0, faced: 0 }), gk.get(id)!);
  for (const e of ev) {
    if (!e.player_id) continue;
    if (e.detail === SHEET_DETAIL) {
      if (e.type === 'miss') f(e.player_id).misses++;
      else if (e.type === 'steal') f(e.player_id).steals++;
      else if (e.type === 'turnover') f(e.player_id).turnovers++;
      else if (e.type === 'gk_save') (g(e.player_id).saves++, g(e.player_id).faced++);
    } else if (e.type === 'gk_conceded') g(e.player_id).faced++;
  }
  return { field: [...field.values()], gk: [...gk.values()] };
}

export interface SheetResult {
  rows: GameEvent[]; // geänderte und neue Ereignisse
  errors: string[];
}

const clean = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(200, Math.floor(n))) : 0);

/**
 * Überträgt die Werte des Bogens. Fehlwürfe aus dem Feld = Fehlwürfe laut Bogen − vergebene 7m.
 * Gegentore (Würfe aufs Tor − Paraden) werden den vorhandenen Gegentoren der Reihe nach zugeordnet.
 */
export function applySheet(gameId: string, eventsAll: GameEvent[], values: SheetValues, ctx: SheetContext, playerName: (id: string) => string = (id) => id): SheetResult {
  const events = live(eventsAll.filter((e) => e.game_id === gameId)).sort((a, b) => a.period - b.period || a.time_s - b.time_s || a.created_at.localeCompare(b.created_at));
  const errors: string[] = [];
  const out = new Map<string, GameEvent>();
  const touch = (e: GameEvent, patch: Partial<GameEvent>) => out.set(e.id, { ...(out.get(e.id) ?? e), ...patch });
  const ev = (player_id: string, type: GameEvent['type'], situation: GameEvent['situation']): GameEvent => ({
    id: ctx.newId(),
    game_id: gameId,
    player_id,
    type,
    situation,
    detail: SHEET_DETAIL,
    period: 0,
    time_s: 0,
    created_at: ctx.now,
    created_by: ctx.createdBy,
    device_id: ctx.deviceId,
    deleted: 0,
  } as GameEvent);

  // 1) zuvor nachgetragene Werte entfernen
  for (const e of events) if (e.detail === SHEET_DETAIL) touch(e, { deleted: 1 });

  // 2) Tore/7m aus dem Spielbericht zählen jetzt in der Wurfquote
  for (const e of events) if (e.detail === 'report') touch(e, { detail: REPORT_SHEET_DETAIL });

  // 3) Feldspieler
  const m7 = missed7m(events);
  const created: GameEvent[] = [];
  for (const r of values.field) {
    const misses = clean(r.misses);
    const field = misses - (m7.get(r.player_id) ?? 0);
    if (field < 0) errors.push(`${playerName(r.player_id)}: ${misses} Fehlwürfe eingetragen, laut Spielbericht aber ${m7.get(r.player_id)} vergebene 7m.`);
    for (let i = 0; i < field; i++) created.push(ev(r.player_id, 'miss', 'field'));
    for (let i = 0; i < clean(r.steals); i++) created.push(ev(r.player_id, 'steal', null));
    for (let i = 0; i < clean(r.turnovers); i++) created.push(ev(r.player_id, 'turnover', null));
  }

  // 4) Torhüter: Paraden anlegen, Gegentore zuordnen
  const conceded = events.filter((e) => e.type === 'gk_conceded');
  for (const e of conceded) if (e.player_id || e.detail === SHEET_GK_DETAIL) touch(e, { player_id: null, detail: null });
  let next = 0;
  const gkSeen = new Set<string>();
  for (const r of values.gk) {
    if (!r.player_id || gkSeen.has(r.player_id)) continue;
    gkSeen.add(r.player_id);
    const saves = clean(r.saves);
    const faced = clean(r.faced);
    if (faced < saves) {
      errors.push(`${playerName(r.player_id)}: weniger Würfe aufs Tor (${faced}) als Paraden (${saves}).`);
      continue;
    }
    for (let i = 0; i < saves; i++) created.push(ev(r.player_id, 'gk_save', 'field'));
    const ga = faced - saves;
    if (next + ga > conceded.length) {
      errors.push(`Gegentore der Torhüter zusammen (${next + ga}) sind mehr als die Gegentore des Spiels (${conceded.length}).`);
      continue;
    }
    for (let i = 0; i < ga; i++) touch(conceded[next++], { player_id: r.player_id, detail: SHEET_GK_DETAIL });
  }

  // Zuordnung von Gegentoren, die gleich bleiben, nicht als Änderung schicken
  for (const e of conceded) {
    const o = out.get(e.id);
    if (o && o.player_id === e.player_id && o.detail === e.detail && o.deleted === e.deleted) out.delete(e.id); // unverändert
  }

  return { rows: [...out.values(), ...created], errors };
}

/** Notiz des Spiels nach dem Nachtragen anpassen. */
export function sheetNote(notes: string | null): string {
  const base = (notes ?? '')
    .replace(/ Erfasst sind Tore, 7m und Strafen – keine Fehlwürfe aus dem Feld, daher fließt das Spiel nicht in die Wurfquote ein\./, '')
    .replace(SHEET_NOTE, '')
    .trim();
  return `${base}${base ? ' ' : ''}${SHEET_NOTE}`.slice(0, 2000);
}
