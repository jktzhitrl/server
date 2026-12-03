// Gemeinsame Typen für Server und Client.
// Alle Entitäten tragen eine ID (Text/UUID), eine Revisionsnummer (vom Server vergeben),
// einen Zeitstempel der letzten Änderung und ein Löschkennzeichen (Soft-Delete für die Synchronisierung).

export type Position = 'TW' | 'LA' | 'RL' | 'RM' | 'RR' | 'RA' | 'KM';
export type Competition = 'liga' | 'pokal' | 'freundschaft' | 'vorbereitung' | 'turnier';
export type GameStatus = 'planned' | 'live' | 'finished';
export type Situation = 'field' | '7m' | 'fb';

export interface Base {
  id: string;
  rev?: number;
  updated_at?: string;
  deleted?: 0 | 1;
}

export interface Team extends Base {
  name: string;
  short_name: string;
  primary_color: string;
  secondary_color: string;
  logo: string | null;
}

export interface Season extends Base {
  name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;
  split_date: string | null; // Beginn der Rückrunde (optional)
}

export interface Player extends Base {
  first_name: string;
  last_name: string;
  nickname: string | null;
  jersey_number: number | null; // aktuelle Standardnummer
  position: Position;
  photo: string | null; // kleines Data-URL-Bild (max. ca. 60 KB)
  active: 0 | 1;
}

/** Saisonkader: Zugehörigkeit eines Spielers zu einer Saison inkl. Trikotnummer in dieser Saison. */
export interface SeasonPlayer extends Base {
  season_id: string;
  player_id: string;
  jersey_number: number | null;
  position: Position | null;
}

export interface Opponent extends Base {
  name: string;
}

export type ClockPhase = 'pre' | 'running' | 'paused' | 'break' | 'ended';

export interface ClockState {
  period: number; // 1-basiert
  phase: ClockPhase;
  elapsed_ms: number; // in der aktuellen Halbzeit bis zum letzten Start/Stopp aufgelaufen
  running_since: number | null; // Epoch-ms, falls die Uhr läuft
}

export interface Game extends Base {
  season_id: string;
  opponent_id: string;
  kickoff: string; // YYYY-MM-DDTHH:mm (Ortszeit)
  home: 0 | 1;
  competition: Competition;
  venue: string | null;
  notes: string | null;
  notes_public: 0 | 1;
  periods: number; // reguläre Halbzeiten (Standard 2)
  period_minutes: number; // Standard 30
  extra_minutes: number; // Länge einer Verlängerungs-Halbzeit (Standard 5)
  status: GameStatus;
  released: 0 | 1; // für Spieler freigegeben
  clock: string | null; // JSON ClockState
  score_adj_own: number; // manuelle Spielstandkorrektur
  score_adj_opp: number;
}

/** Spielkader: Momentaufnahme der Trikotnummer/Position am Spieltag. */
export interface RosterEntry extends Base {
  game_id: string;
  player_id: string;
  jersey_number: number | null;
  position: Position;
}

export interface GameEvent extends Base {
  game_id: string;
  player_id: string | null;
  type: EventType;
  situation: Situation | null;
  detail: string | null;
  period: number;
  time_s: number; // Spielzeit in Sekunden ab Anpfiff (2. HZ beginnt bei 30:00)
  created_at: string;
  created_by: string | null;
  device_id: string | null;
}

export type EventType =
  | 'goal'
  | 'miss'
  | 'assist'
  | 'turnover'
  | 'drawn_7m'
  | 'drawn_2min'
  | 'steal'
  | 'block'
  | 'def_action'
  | 'caused_7m'
  | 'yellow'
  | 'two_min'
  | 'red'
  | 'blue'
  | 'gk_save'
  | 'gk_conceded';

export interface ActionType extends Base {
  // id = Schlüssel aus dem Aktionskatalog
  label: string;
  enabled: 0 | 1;
  sort: number;
}

export interface Setting extends Base {
  // id = Schlüssel
  value: string; // JSON
}

export interface ShareLink {
  id: string;
  token: string;
  label: string;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
}

export interface Coach {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'coach';
  created_at: string;
  last_login_at: string | null;
}

export type EntityName =
  | 'team'
  | 'season'
  | 'player'
  | 'season_player'
  | 'opponent'
  | 'game'
  | 'roster'
  | 'event'
  | 'action_type'
  | 'setting';

export interface DataSet {
  team: Team[];
  season: Season[];
  player: Player[];
  season_player: SeasonPlayer[];
  opponent: Opponent[];
  game: Game[];
  roster: RosterEntry[];
  event: GameEvent[];
  action_type: ActionType[];
  setting: Setting[];
}

export const ENTITY_NAMES: EntityName[] = [
  'team',
  'season',
  'player',
  'season_player',
  'opponent',
  'game',
  'roster',
  'event',
  'action_type',
  'setting',
];

/** Eine Änderung aus der lokalen Warteschlange (Outbox) des Clients. */
export interface SyncOp {
  op_id: string;
  entity: EntityName;
  data: Record<string, unknown> & { id: string };
  base_rev: number | null; // Revision, auf der die Änderung beruht (Konflikterkennung)
  client_ts: string;
  device_id: string;
}

export interface SyncResult {
  op_id: string;
  status: 'ok' | 'duplicate' | 'conflict' | 'error';
  rev?: number;
  message?: string;
  server_row?: Record<string, unknown>;
}

export const POSITIONS: { key: Position; label: string }[] = [
  { key: 'TW', label: 'Torwart' },
  { key: 'LA', label: 'Linksaußen' },
  { key: 'RL', label: 'Rückraum links' },
  { key: 'RM', label: 'Rückraum Mitte' },
  { key: 'RR', label: 'Rückraum rechts' },
  { key: 'RA', label: 'Rechtsaußen' },
  { key: 'KM', label: 'Kreisläufer' },
];

export const COMPETITIONS: { key: Competition; label: string }[] = [
  { key: 'liga', label: 'Ligaspiel' },
  { key: 'pokal', label: 'Pokalspiel' },
  { key: 'freundschaft', label: 'Freundschaftsspiel' },
  { key: 'vorbereitung', label: 'Vorbereitungsspiel' },
  { key: 'turnier', label: 'Turnier' },
];
