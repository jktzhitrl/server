// Lokale Datenhaltung im Browser (IndexedDB über Dexie). Alle lesbaren Daten werden hier
// zwischengespeichert, damit die App offline funktioniert und schnell lädt.

import Dexie, { type Table } from 'dexie';
import type { ActionType, Game, GameEvent, Opponent, Player, RosterEntry, Season, SeasonPlayer, Setting, SyncOp, Team, EntityName } from '../../shared/types';

export interface OutboxEntry {
  seq?: number;
  entity: EntityName;
  rowId: string;
  op: SyncOp;
}

export interface Notice {
  id?: number;
  kind: 'conflict' | 'error';
  message: string;
  at: string;
}

export interface Meta {
  key: string;
  value: unknown;
}

class HandballDB extends Dexie {
  team!: Table<Team, string>;
  season!: Table<Season, string>;
  player!: Table<Player, string>;
  season_player!: Table<SeasonPlayer, string>;
  opponent!: Table<Opponent, string>;
  game!: Table<Game, string>;
  roster!: Table<RosterEntry, string>;
  event!: Table<GameEvent, string>;
  action_type!: Table<ActionType, string>;
  setting!: Table<Setting, string>;
  outbox!: Table<OutboxEntry, number>;
  notices!: Table<Notice, number>;
  meta!: Table<Meta, string>;

  constructor() {
    super('handball-analytics');
    this.version(1).stores({
      team: 'id',
      season: 'id',
      player: 'id',
      season_player: 'id, season_id, player_id',
      opponent: 'id',
      game: 'id, season_id',
      roster: 'id, game_id, player_id',
      event: 'id, game_id, player_id',
      action_type: 'id',
      setting: 'id',
      outbox: '++seq, [entity+rowId]',
      notices: '++id',
      meta: 'key',
    });
  }
}

export const db = new HandballDB();

export const entityTable = (e: EntityName) => db.table(e) as Table<Record<string, unknown> & { id: string }, string>;

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const m = await db.meta.get(key);
  return (m?.value as T) ?? fallback;
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

export function deviceId(): string {
  let id = localStorage.getItem('hb_device');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('hb_device', id);
  }
  return id;
}

export const uuid = () => crypto.randomUUID();
