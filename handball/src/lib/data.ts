import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useSyncExternalStore } from 'react';
import { db } from './db';
import type { ActionType, DataSet, Game, Player, Season, Setting } from '../../shared/types';
import { indexData, type Indexed } from '../../shared/stats';
import { ACTIONS, type ActionDef } from '../../shared/actions';

const alive = <T extends { deleted?: 0 | 1 }>(rows: T[]) => rows.filter((r) => !r.deleted);

export interface Data extends DataSet {
  loaded: boolean;
  playerById: Map<string, Player>;
  opponentName: (id: string) => string;
  seasonById: Map<string, Season>;
  idx: Indexed;
  finishedGames: Game[];
}

const EMPTY: DataSet = { team: [], season: [], player: [], season_player: [], opponent: [], game: [], roster: [], event: [], action_type: [], setting: [] };

/** Gesamter (nicht gelöschter) Datenbestand aus IndexedDB, live aktualisiert. */
export function useData(): Data {
  const raw = useLiveQuery(async () => {
    const [team, season, player, season_player, opponent, game, roster, event, action_type, setting] = await Promise.all([
      db.team.toArray(),
      db.season.toArray(),
      db.player.toArray(),
      db.season_player.toArray(),
      db.opponent.toArray(),
      db.game.toArray(),
      db.roster.toArray(),
      db.event.toArray(),
      db.action_type.toArray(),
      db.setting.toArray(),
    ]);
    return {
      team: alive(team),
      season: alive(season).sort((a, b) => b.start_date.localeCompare(a.start_date)),
      player: player, // gelöschte Spieler bleiben für historische Zuordnung lesbar
      season_player: alive(season_player),
      opponent: alive(opponent),
      game: alive(game).sort((a, b) => b.kickoff.localeCompare(a.kickoff)),
      roster: alive(roster),
      event: alive(event),
      action_type: alive(action_type),
      setting: alive(setting),
    } as DataSet;
  }, []);
  return useMemo(() => {
    const d = raw ?? EMPTY;
    const playerById = new Map(d.player.map((p) => [p.id, p]));
    const oppMap = new Map(d.opponent.map((o) => [o.id, o.name]));
    return {
      ...d,
      loaded: !!raw,
      playerById,
      opponentName: (id: string) => oppMap.get(id) ?? 'Unbekannter Gegner',
      seasonById: new Map(d.season.map((s) => [s.id, s])),
      idx: indexData(d.event, d.roster),
      finishedGames: d.game.filter((g) => g.status === 'finished'),
    };
  }, [raw]);
}

export function settingValue<T>(settings: Setting[], key: string, fallback: T): T {
  const s = settings.find((x) => x.id === key);
  if (!s) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(s.value) as T) };
  } catch {
    return fallback;
  }
}

/** Darstellung (öffentlich lesbar, auch für Spieler): Untertitel unter dem Mannschaftsnamen. */
export interface UiSettings {
  subtitle: string;
}
export const DEFAULT_UI: UiSettings = { subtitle: 'Performance Analytics' };
export const appSubtitle = (data: { setting: Setting[] }) => settingValue<UiSettings>(data.setting, 'ui', DEFAULT_UI).subtitle.trim() || DEFAULT_UI.subtitle;

export interface LiveSettings {
  direct: Record<string, boolean>; // Aktionen direkt sichtbar (überschreibt Katalog-Standard)
  keepSelection: boolean;
  haptic: boolean;
  wakeLock: boolean;
}
export const DEFAULT_LIVE: LiveSettings = { direct: {}, keepSelection: false, haptic: true, wakeLock: true };

export interface LeaderboardSettings {
  minShots: number;
  min7m: number;
  minFaced: number;
}
export const DEFAULT_LEADERBOARD: LeaderboardSettings = { minShots: 20, min7m: 5, minFaced: 50 };

/** Aktivierte Aktionen inkl. "direkt sichtbar"-Kennzeichen. */
export function enabledActions(actionTypes: ActionType[], live: LiveSettings): (ActionDef & { direct: boolean })[] {
  const byId = new Map(actionTypes.map((a) => [a.id, a]));
  return ACTIONS.filter((a) => {
    const t = byId.get(a.key);
    return t ? t.enabled === 1 : a.defaultEnabled;
  }).map((a) => ({ ...a, direct: live.direct[a.key] ?? a.primary }));
}

// --- Saisonauswahl (gerätebezogen) ---
const SEASON_KEY = 'hb_season';
const seasonListeners = new Set<() => void>();
export const seasonStore = {
  get: () => localStorage.getItem(SEASON_KEY) || '',
  set: (id: string) => {
    localStorage.setItem(SEASON_KEY, id);
    seasonListeners.forEach((l) => l());
  },
  subscribe: (l: () => void) => (seasonListeners.add(l), () => seasonListeners.delete(l)),
};

/** Aktuell gewählte Saison; Standard: Saison, die das heutige Datum enthält, sonst die neueste. "all" = alle Saisons. */
export function useSeason(data: Data): { seasonId: string; season: Season | undefined; setSeason: (id: string) => void } {
  const chosen = useSyncExternalStore(seasonStore.subscribe, seasonStore.get);
  const today = new Date().toISOString().slice(0, 10);
  let seasonId = chosen;
  if (!seasonId || (seasonId !== 'all' && !data.seasonById.has(seasonId))) {
    seasonId = data.season.find((s) => s.start_date <= today && s.end_date >= today)?.id ?? data.season[0]?.id ?? 'all';
  }
  return { seasonId, season: data.seasonById.get(seasonId), setSeason: seasonStore.set };
}

export const gamesOfSeason = (games: Game[], seasonId: string) => (seasonId === 'all' ? games : games.filter((g) => g.season_id === seasonId));

/** Trikotnummer eines Spielers in einer Saison (Saisonkader > Standardnummer). */
export function jerseyIn(data: Data, playerId: string, seasonId?: string): number | null {
  if (seasonId && seasonId !== 'all') {
    const sp = data.season_player.find((s) => s.season_id === seasonId && s.player_id === playerId);
    if (sp && sp.jersey_number !== null) return sp.jersey_number;
  }
  return data.playerById.get(playerId)?.jersey_number ?? null;
}
