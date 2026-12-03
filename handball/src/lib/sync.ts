// Offline-First-Synchronisierung.
//
// Schreiben: Jede Änderung wird SOFORT in IndexedDB gespeichert und zusätzlich in die Warteschlange
// (Outbox) gelegt. Die Outbox wird bei bestehender Verbindung automatisch an den Server übertragen.
// Jede Operation hat eine eindeutige op_id; jede Zeile eine auf dem Gerät erzeugte UUID. Wiederholte
// Übertragungen nach Verbindungsabbrüchen erzeugen dadurch keine Duplikate.
//
// Lesen: Delta-Abruf aller Änderungen seit der letzten bekannten Revision (Trainer) bzw. kompletter,
// gefilterter Stand bei Änderungen (Spieler). Zeilen mit noch nicht übertragenen lokalen Änderungen
// werden dabei nicht überschrieben.

import { api, ApiError } from './api';
import { db, deviceId, entityTable, getMeta, setMeta, uuid, type OutboxEntry } from './db';
import { ENTITY_NAMES, type EntityName, type SyncResult } from '../../shared/types';

export interface SyncState {
  online: boolean;
  pending: number;
  syncing: boolean;
  lastSync: string | null;
  error: string | null;
  authLost: boolean;
  remoteActivity: string | null; // Hinweis bei gleichzeitiger Erfassung auf einem anderen Gerät
}

let state: SyncState = { online: navigator.onLine, pending: 0, syncing: false, lastSync: null, error: null, authLost: false, remoteActivity: null };
const listeners = new Set<() => void>();
const emit = (patch: Partial<SyncState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const syncStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

let role: 'admin' | 'coach' | 'viewer' | null = null;
export const setSyncRole = (r: typeof role) => {
  role = r;
};

async function refreshPending() {
  emit({ pending: await db.outbox.count() });
}

// ---------------------------------------------------------------------------
// Lokale Änderungen
// ---------------------------------------------------------------------------

const inflight = new Set<number>();

/** Schreibt eine Zeile lokal und in die Warteschlange (innerhalb einer laufenden Transaktion). */
async function putLocal<T extends { id: string }>(entity: EntityName, row: T, ts: string): Promise<T> {
  const table = entityTable(entity);
  const prev = await table.get(row.id);
  const full = { deleted: 0, ...(prev ?? {}), ...row, updated_at: ts } as unknown as T & { rev?: number };
  await table.put(full as never);
  // Noch nicht gesendete Änderung derselben Zeile zusammenfassen (z. B. viele Uhr-Updates)
  const queued = await db.outbox.where('[entity+rowId]').equals([entity, row.id]).toArray();
  const reusable = queued.find((q) => q.seq !== undefined && !inflight.has(q.seq));
  const data = { ...(full as Record<string, unknown>) } as Record<string, unknown> & { id: string };
  delete data.rev;
  delete data.updated_at;
  if (reusable) {
    await db.outbox.update(reusable.seq!, { op: { ...reusable.op, op_id: uuid(), data, client_ts: ts } });
  } else {
    await db.outbox.add({ entity, rowId: row.id, op: { op_id: uuid(), entity, data, base_rev: (prev?.rev as number | undefined) ?? null, client_ts: ts, device_id: deviceId() } });
  }
  return full;
}

/** Speichert eine Zeile lokal und stellt sie zur Übertragung ein. Gibt die gespeicherte Zeile zurück. */
export async function save<T extends { id: string }>(entity: EntityName, row: T): Promise<T> {
  let saved!: T;
  await db.transaction('rw', entityTable(entity), db.outbox, async () => {
    saved = await putLocal(entity, row, new Date().toISOString());
  });
  void refreshPending();
  schedulePush();
  return saved;
}

/** Speichert viele Zeilen in EINER lokalen Transaktion (z. B. Import) – alles oder nichts. */
export async function saveMany(items: { entity: EntityName; row: { id: string } }[]) {
  if (!items.length) return;
  const tables = [...new Set(items.map((it) => it.entity))].map((e) => entityTable(e));
  const ts = new Date().toISOString();
  await db.transaction('rw', [...tables, db.outbox], async () => {
    for (const it of items) await putLocal(it.entity, it.row, ts);
  });
  void refreshPending();
  schedulePush();
}

/** Soft-Delete (wird an alle Geräte übertragen). */
export const remove = async (entity: EntityName, id: string) => {
  const row = await entityTable(entity).get(id);
  if (row) await save(entity, { ...row, deleted: 1 });
};

// ---------------------------------------------------------------------------
// Übertragen (Push)
// ---------------------------------------------------------------------------

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let backoff = 1000;
let pushing = false;

export function schedulePush(delay = 150) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void push(), delay);
}

export async function push(): Promise<void> {
  if (pushing || !role || role === 'viewer') return;
  pushing = true;
  emit({ syncing: true });
  try {
    for (;;) {
      const batch = await db.outbox.orderBy('seq').limit(25).toArray(); // Server: höchstens 25 je Anfrage
      if (batch.length === 0) break;
      batch.forEach((b) => inflight.add(b.seq!));
      let res: { results: SyncResult[]; rev: number };
      try {
        res = await api('/api/sync', { method: 'POST', body: { ops: batch.map((b) => b.op) } });
      } finally {
        batch.forEach((b) => inflight.delete(b.seq!));
      }
      await applyResults(batch, res.results);
      emit({ online: true, error: null, authLost: false });
      backoff = 1000;
    }
    emit({ lastSync: new Date().toISOString() });
  } catch (e) {
    const err = e as ApiError;
    if (err.status === 401 || err.status === 403) emit({ authLost: true, error: 'Anmeldung abgelaufen – Änderungen bleiben lokal gespeichert.' });
    else if (err.status === 0) emit({ online: false, error: null });
    else emit({ error: err.message });
    backoff = Math.min(backoff * 2, 60000);
    if (err.status !== 401 && err.status !== 403) schedulePush(backoff);
  } finally {
    pushing = false;
    emit({ syncing: false });
    void refreshPending();
  }
}

async function applyResults(batch: OutboxEntry[], results: SyncResult[]) {
  await db.transaction('rw', [db.outbox, db.notices, ...ENTITY_NAMES.map((e) => entityTable(e))], async () => {
    for (let i = 0; i < batch.length; i++) {
      const entry = batch[i];
      const r = results[i];
      if (!r) continue;
      const current = await db.outbox.get(entry.seq!);
      // Eintrag wurde während der Übertragung zusammengefasst (neue op_id) → später erneut senden
      const stillSame = current && current.op.op_id === entry.op.op_id;
      if (stillSame) await db.outbox.delete(entry.seq!);
      const table = entityTable(entry.entity);
      if (r.status === 'conflict' && r.server_row) {
        if (stillSame) await table.put(r.server_row as never);
        await db.notices.add({ kind: 'conflict', message: r.message || 'Konflikt mit einem anderen Gerät', at: new Date().toISOString() });
      } else if (r.status === 'error') {
        await db.notices.add({ kind: 'error', message: `Änderung abgelehnt (${entry.entity}): ${r.message}`, at: new Date().toISOString() });
      } else if (r.rev) {
        if (r.status === 'conflict') await db.notices.add({ kind: 'conflict', message: r.message || 'Konflikt', at: new Date().toISOString() });
        const row = await table.get(entry.rowId);
        if (row) await table.put({ ...row, rev: r.rev } as never);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Abrufen (Pull)
// ---------------------------------------------------------------------------

let pulling = false;

export async function pull(force = false): Promise<void> {
  if (pulling || !role) return;
  pulling = true;
  emit({ syncing: true });
  try {
    const since = force ? 0 : await getMeta<number>('rev', 0);
    const epoch = await getMeta<number>('epoch', 0);
    const mode = await getMeta<string | null>('mode', null);
    const myMode = role === 'viewer' ? 'viewer' : 'coach';
    const res = await api<{ rev: number; epoch: number; full: boolean; unchanged?: boolean; data?: Record<EntityName, Record<string, unknown>[]> }>(
      `/api/data?since=${mode === myMode ? since : 0}&epoch=${mode === myMode ? epoch : 0}`,
    );
    if (!res.unchanged && res.data) {
      const pendingIds = new Set((await db.outbox.toArray()).map((o) => `${o.entity}|${o.rowId}`));
      const myDevice = deviceId();
      let remote: string | null = null;
      await db.transaction('rw', [db.meta, ...ENTITY_NAMES.map((e) => entityTable(e))], async () => {
        for (const entity of ENTITY_NAMES) {
          const table = entityTable(entity);
          const rows = res.data![entity] ?? [];
          if (res.full) {
            // Kompletter Stand: alles ersetzen, aber lokale ungesendete Änderungen behalten
            const keep = (await table.toArray()).filter((r) => pendingIds.has(`${entity}|${r.id}`));
            await table.clear();
            await table.bulkPut(rows.filter((r) => !pendingIds.has(`${entity}|${r.id}`)) as never[]);
            await table.bulkPut(keep as never[]);
          } else {
            await table.bulkPut(rows.filter((r) => !pendingIds.has(`${entity}|${r.id}`)) as never[]);
          }
          if (entity === 'event' && !res.full) {
            const foreign = rows.filter((r) => r.device_id && r.device_id !== myDevice && Date.now() - Date.parse(String(r.created_at)) < 5 * 60_000);
            if (foreign.length) remote = 'Auf einem anderen Gerät werden gerade ebenfalls Aktionen erfasst.';
          }
        }
        await setMeta('rev', res.rev);
        await setMeta('epoch', res.epoch);
        await setMeta('mode', myMode);
      });
      emit({ remoteActivity: remote });
    }
    emit({ online: true, lastSync: new Date().toISOString(), error: null });
  } catch (e) {
    const err = e as ApiError;
    if (err.status === 0) emit({ online: false });
    else if (err.status === 401) emit({ authLost: role !== 'viewer', error: role === 'viewer' ? 'Der Mannschaftslink ist ungültig oder wurde widerrufen.' : 'Anmeldung abgelaufen.' });
    else emit({ error: err.message });
  } finally {
    pulling = false;
    emit({ syncing: false });
  }
}

export async function syncNow() {
  await push();
  await pull();
}

// ---------------------------------------------------------------------------
// Automatik
// ---------------------------------------------------------------------------

let interval: ReturnType<typeof setInterval> | null = null;
let fastMode = false;

/** Während der Live-Erfassung häufiger abgleichen (Mehrgeräte-Betrieb). */
export function setFastSync(on: boolean) {
  fastMode = on;
  startAutoSync();
}

export function startAutoSync() {
  if (interval) clearInterval(interval);
  interval = setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, fastMode ? 5000 : role === 'viewer' ? 120000 : 30000);
}

window.addEventListener('online', () => {
  emit({ online: true });
  void syncNow();
});
window.addEventListener('offline', () => emit({ online: false }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void syncNow();
});

export async function clearLocalData() {
  await db.transaction('rw', [db.meta, db.outbox, db.notices, ...ENTITY_NAMES.map((e) => entityTable(e))], async () => {
    for (const e of ENTITY_NAMES) await entityTable(e).clear();
    await db.meta.clear();
    await db.outbox.clear();
    await db.notices.clear();
  });
  await refreshPending();
}

void refreshPending();
