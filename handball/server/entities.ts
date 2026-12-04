// Serverseitige Whitelist und Validierung aller synchronisierbaren Entitäten.
// Nur hier aufgeführte Spalten können über /api/sync geschrieben werden.

import type { EntityName } from '../shared/types.ts';

type Validator = (v: unknown) => unknown; // wirft Error bei ungültigem Wert

class VErr extends Error {}

const str = (max: number, required = true): Validator => (v) => {
  if (v === null || v === undefined || v === '') {
    if (required) throw new VErr('Pflichtfeld fehlt');
    return null;
  }
  if (typeof v !== 'string') throw new VErr('Text erwartet');
  if (v.length > max) throw new VErr(`Text zu lang (max. ${max})`);
  return v;
};
const int = (min: number, max: number, required = true): Validator => (v) => {
  if (v === null || v === undefined || v === '') {
    if (required) throw new VErr('Zahl fehlt');
    return null;
  }
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new VErr(`Zahl zwischen ${min} und ${max} erwartet`);
  return n;
};
const bool: Validator = (v) => (v === true || v === 1 || v === '1' ? 1 : 0);
const oneOf = (vals: string[], required = true): Validator => (v) => {
  if (v === null || v === undefined || v === '') {
    if (required) throw new VErr('Wert fehlt');
    return null;
  }
  if (typeof v !== 'string' || !vals.includes(v)) throw new VErr(`Ungültiger Wert: ${String(v)}`);
  return v;
};
const date = (required = true): Validator => (v) => {
  const s = str(10, required)(v);
  if (s !== null && !/^\d{4}-\d{2}-\d{2}$/.test(s as string)) throw new VErr('Datum im Format JJJJ-MM-TT erwartet');
  return s;
};
const dataUrl = (maxBytes: number): Validator => (v) => {
  const s = str(Math.ceil(maxBytes * 1.4), false)(v);
  if (s !== null && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(s as string)) throw new VErr('Bild muss PNG, JPEG, WebP oder SVG sein');
  return s;
};
const color: Validator = (v) => {
  const s = str(7)(v) as string;
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) throw new VErr('Farbe im Format #RRGGBB erwartet');
  return s;
};
const json = (max: number, required = false): Validator => (v) => {
  const s = str(max, required)(v);
  if (s !== null) JSON.parse(s as string);
  return s;
};
const id: Validator = (v) => {
  const s = str(80)(v) as string;
  if (!/^[A-Za-z0-9_:.-]+$/.test(s)) throw new VErr('Ungültige ID');
  return s;
};

const POS = ['TW', 'LA', 'RL', 'RM', 'RR', 'RA', 'KM'];
export const EVENT_TYPES = ['goal', 'miss', 'assist', 'turnover', 'drawn_7m', 'drawn_2min', 'steal', 'block', 'def_action', 'caused_7m', 'yellow', 'two_min', 'red', 'blue', 'gk_save', 'gk_conceded'];

export const ENTITY_DEFS: Record<EntityName, Record<string, Validator>> = {
  team: {
    name: str(80),
    short_name: (v) => str(20, false)(v) ?? '',
    primary_color: color,
    secondary_color: color,
    logo: dataUrl(300_000),
  },
  season: { name: str(60), start_date: date(), end_date: date(), split_date: date(false) },
  player: {
    first_name: str(60),
    last_name: str(60),
    nickname: str(40, false),
    jersey_number: int(0, 999, false),
    position: oneOf(POS),
    photo: dataUrl(150_000),
    active: bool,
  },
  season_player: { season_id: id, player_id: id, jersey_number: int(0, 999, false), position: oneOf(POS, false) },
  opponent: { name: str(80) },
  game: {
    season_id: id,
    opponent_id: id,
    kickoff: (v) => {
      const s = str(16)(v) as string;
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw new VErr('Anstoß im Format JJJJ-MM-TTTHH:MM erwartet');
      return s;
    },
    home: bool,
    competition: oneOf(['liga', 'pokal', 'freundschaft', 'vorbereitung', 'turnier']),
    venue: str(120, false),
    notes: str(5000, false),
    notes_public: bool,
    periods: int(1, 4),
    period_minutes: int(1, 60),
    extra_minutes: int(1, 20),
    status: oneOf(['planned', 'live', 'finished']),
    released: bool,
    clock: json(500),
    score_adj_own: int(-99, 99),
    score_adj_opp: int(-99, 99),
  },
  roster: { game_id: id, player_id: id, jersey_number: int(0, 999, false), position: oneOf(POS) },
  event: {
    game_id: id,
    player_id: (v) => (v === null || v === undefined || v === '' ? null : id(v)),
    type: oneOf(EVENT_TYPES),
    situation: oneOf(['field', '7m', 'fb'], false),
    detail: str(30, false),
    period: int(0, 8), // 0 = Zeitpunkt unbekannt (aus einem Statistikbogen nachgetragen)
    time_s: int(0, 6 * 3600),
    created_at: str(40),
    created_by: str(80, false),
    device_id: str(80, false),
  },
  action_type: { label: str(60), enabled: bool, sort: int(0, 10000) },
  setting: { value: json(20000, true) },
};

export function validateRow(entity: EntityName, data: Record<string, unknown>): { row: Record<string, unknown>; error?: string } {
  const def = ENTITY_DEFS[entity];
  if (!def) return { row: {}, error: 'Unbekannte Entität' };
  const row: Record<string, unknown> = {};
  try {
    row.id = id(data.id);
    if (entity === 'team' && row.id !== 'team') throw new VErr('Team-ID muss "team" sein');
    for (const [col, v] of Object.entries(def)) {
      try {
        row[col] = v(data[col]);
      } catch (e) {
        throw new VErr(`${col}: ${(e as Error).message}`);
      }
    }
    row.deleted = bool(data.deleted);
  } catch (e) {
    return { row, error: (e as Error).message };
  }
  return { row };
}
