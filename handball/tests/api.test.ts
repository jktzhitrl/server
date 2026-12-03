import { beforeEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { app, type Env } from '../server/app.ts';
import { SqliteDb } from '../server/sqlite-adapter.ts';
import type { SyncOp } from '../shared/types.ts';

let env: Env;
let cookie = '';

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const h: Record<string, string> = { 'Content-Type': 'application/json', ...headers };
  if (method !== 'GET' && h['X-HB'] === undefined) h['X-HB'] = '1';
  if (cookie && !('Cookie' in headers)) h.Cookie = cookie;
  if (headers.Cookie === '') delete h.Cookie;
  const res = await app.fetch(new Request(`http://localhost${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const sc = res.headers.get('set-cookie');
  if (sc && sc.startsWith('hb_session=')) cookie = sc.split(';')[0];
  let json: any = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json, headers: res.headers };
}

const op = (entity: SyncOp['entity'], data: Record<string, unknown> & { id: string }, extra: Partial<SyncOp> = {}): SyncOp => ({
  op_id: crypto.randomUUID(),
  entity,
  data,
  base_rev: null,
  client_ts: new Date().toISOString(),
  device_id: 'devA',
  ...extra,
});

const gameRow = (id = 'g1', extra: Record<string, unknown> = {}) => ({
  id,
  season_id: 's1',
  opponent_id: 'o1',
  kickoff: '2026-09-12T18:00',
  home: 1,
  competition: 'liga',
  venue: null,
  notes: 'intern geheim',
  notes_public: 0,
  periods: 2,
  period_minutes: 30,
  extra_minutes: 5,
  status: 'finished',
  released: 0,
  clock: null,
  score_adj_own: 0,
  score_adj_opp: 0,
  deleted: 0,
  ...extra,
});
const eventRow = (id: string, extra: Record<string, unknown> = {}) => ({ id, game_id: 'g1', player_id: 'p1', type: 'goal', situation: 'field', detail: null, period: 1, time_s: 120, created_at: new Date().toISOString(), created_by: null, device_id: 'devA', deleted: 0, ...extra });

async function setup() {
  const r = await call('POST', '/api/auth/setup', { code: 'setup-123', email: 'trainer@example.org', name: 'Trainer', password: 'sehr-sicheres-pw', teamName: 'HSG Test' });
  expect(r.status).toBe(200);
}

beforeEach(async () => {
  const db = new SqliteDb(':memory:');
  db.migrate(join(import.meta.dirname, '..', 'migrations'));
  env = { DB: db, SETUP_CODE: 'setup-123', PBKDF2_ITERATIONS: '10000' };
  cookie = '';
});

describe('Ersteinrichtung und Anmeldung', () => {
  it('Einrichtung nur mit korrektem Code und nur einmal', async () => {
    expect((await call('GET', '/api/auth/status')).json.needsSetup).toBe(true);
    expect((await call('POST', '/api/auth/setup', { code: 'falsch', email: 'a@b.de', password: 'sehr-sicheres-pw' })).status).toBe(403);
    await setup();
    const st = await call('GET', '/api/auth/status');
    expect(st.json.needsSetup).toBe(false);
    expect(st.json.role).toBe('admin');
    cookie = '';
    expect((await call('POST', '/api/auth/setup', { code: 'setup-123', email: 'x@b.de', password: 'sehr-sicheres-pw' })).status).toBe(403);
  });

  it('Login, falsches Passwort, Brute-Force-Sperre, Logout', async () => {
    await setup();
    cookie = '';
    expect((await call('POST', '/api/auth/login', { email: 'trainer@example.org', password: 'falsch-falsch' })).status).toBe(401);
    const ok = await call('POST', '/api/auth/login', { email: 'TRAINER@example.org', password: 'sehr-sicheres-pw' });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect(ok.headers.get('set-cookie')).toMatch(/SameSite=Strict/i);
    expect((await call('GET', '/api/auth/status')).json.role).toBe('admin');
    await call('POST', '/api/auth/logout');
    cookie = '';
    expect((await call('GET', '/api/auth/status')).json.role).toBeNull();
    for (let i = 0; i < 8; i++) await call('POST', '/api/auth/login', { email: 'trainer@example.org', password: 'falsch-falsch' });
    expect((await call('POST', '/api/auth/login', { email: 'trainer@example.org', password: 'sehr-sicheres-pw' })).status).toBe(429);
  });
});

describe('Unberechtigte Zugriffe', () => {
  it('ohne Anmeldung: keine Daten, keine Änderungen', async () => {
    await setup();
    cookie = '';
    expect((await call('GET', '/api/data')).status).toBe(401);
    expect((await call('POST', '/api/sync', { ops: [op('player', { id: 'p1', first_name: 'A', last_name: 'B', position: 'LA', active: 1 })] })).status).toBe(401);
    expect((await call('GET', '/api/backup')).status).toBe(401);
    expect((await call('POST', '/api/restore/begin', { confirm: 'WIEDERHERSTELLEN' })).status).toBe(401);
    expect((await call('GET', '/api/shares')).status).toBe(401);
  });

  it('gefälschtes Cookie / Token wird abgewiesen', async () => {
    await setup();
    expect((await call('GET', '/api/data', undefined, { Cookie: 'hb_session=gefaelscht' })).status).toBe(401);
    expect((await call('GET', '/api/data', undefined, { Cookie: '', 'X-Share-Token': 'x'.repeat(32) })).status).toBe(401);
  });

  it('Schreibanfrage ohne CSRF-Header wird abgewiesen', async () => {
    await setup();
    expect((await call('POST', '/api/sync', { ops: [] }, { 'X-HB': '0' })).status).toBe(403);
  });

  it('Spieler mit Freigabelink: nur Lesen, nur freigegebene Spiele, keine internen Notizen', async () => {
    await setup();
    await call('POST', '/api/sync', {
      ops: [
        op('game', gameRow('g1', { released: 1 })),
        op('game', gameRow('g2', { released: 0 })),
        op('game', gameRow('g3', { status: 'live', released: 1 })),
        op('event', eventRow('e1')),
        op('event', eventRow('e2', { game_id: 'g2' })),
        op('player', { id: 'p1', first_name: 'Max', last_name: 'M', position: 'LA', active: 1, nickname: null, jersey_number: 7, photo: null }),
      ],
    });
    const share = await call('POST', '/api/shares', { label: 'Team' });
    expect(share.json.token.length).toBeGreaterThanOrEqual(32);
    const coachCookie = cookie;
    cookie = '';
    const H = { 'X-Share-Token': share.json.token, Cookie: '' };
    const data = await call('GET', '/api/data', undefined, H);
    expect(data.status).toBe(200);
    expect(data.json.data.game.map((g: any) => g.id)).toEqual(['g1']);
    expect(data.json.data.game[0].notes).toBeNull();
    expect(data.json.data.event.map((e: any) => e.id)).toEqual(['e1']);
    expect(data.json.data.setting).toEqual([]);
    expect(data.headers.get('x-robots-tag')).toMatch(/noindex/);
    // Schreibversuche
    expect((await call('POST', '/api/sync', { ops: [op('event', eventRow('e9'))] }, H)).status).toBe(403);
    expect((await call('POST', '/api/shares', {}, H)).status).toBe(403);
    expect((await call('GET', '/api/backup', undefined, H)).status).toBe(403);
    expect((await call('POST', '/api/players/p1/purge', {}, H)).status).toBe(403);
    // Unverändert → kein erneuter Datentransfer
    const again = await call('GET', `/api/data?since=${data.json.rev}&epoch=${data.json.epoch}`, undefined, H);
    expect(again.json.unchanged).toBe(true);
    // Widerruf
    cookie = coachCookie;
    await call('POST', `/api/shares/${share.json.id}/revoke`);
    cookie = '';
    expect((await call('GET', '/api/data', undefined, H)).status).toBe(401);
  });

  it('abgelaufener Link wird abgewiesen', async () => {
    await setup();
    const share = await call('POST', '/api/shares', { label: 'alt', expires_at: '2020-01-01' });
    cookie = '';
    expect((await call('GET', '/api/data', undefined, { 'X-Share-Token': share.json.token, Cookie: '' })).status).toBe(401);
  });

  it('Betreuer (ohne Admin) darf keine Wiederherstellung/Benutzerverwaltung', async () => {
    await setup();
    expect((await call('POST', '/api/coaches', { email: 'co@example.org', name: 'Co', password: 'noch-ein-passwort' })).status).toBe(200);
    cookie = '';
    await call('POST', '/api/auth/login', { email: 'co@example.org', password: 'noch-ein-passwort' });
    expect((await call('GET', '/api/auth/status')).json.role).toBe('coach');
    expect((await call('POST', '/api/restore/begin', { confirm: 'WIEDERHERSTELLEN' })).status).toBe(403);
    expect((await call('POST', '/api/coaches', { email: 'x@example.org', password: 'noch-ein-passwort' })).status).toBe(403);
    expect((await call('POST', '/api/sync', { ops: [op('event', eventRow('e1'))] })).status).toBe(200);
  });
});

describe('Synchronisierung', () => {
  it('Validierung lehnt ungültige Daten ab', async () => {
    await setup();
    const r = await call('POST', '/api/sync', { ops: [op('event', eventRow('e1', { type: 'hack' })), op('player', { id: 'p1; DROP TABLE', first_name: 'A', last_name: 'B', position: 'LA' })] });
    expect(r.json.results.map((x: any) => x.status)).toEqual(['error', 'error']);
  });

  it('Wiederholte Übertragung (gleiche op_id) erzeugt keine Duplikate', async () => {
    await setup();
    const o = op('event', eventRow('e1'));
    const r1 = await call('POST', '/api/sync', { ops: [o] });
    expect(r1.json.results[0].status).toBe('ok');
    const r2 = await call('POST', '/api/sync', { ops: [o, o] });
    expect(r2.json.results.map((x: any) => x.status)).toEqual(['duplicate', 'duplicate']);
    // Gleiche Event-ID mit neuer op_id → Upsert, kein zweites Ereignis
    await call('POST', '/api/sync', { ops: [op('event', eventRow('e1'))] });
    const data = await call('GET', '/api/data');
    expect(data.json.data.event).toHaveLength(1);
  });

  it('Delta-Abruf liefert nur Änderungen inkl. Löschungen', async () => {
    await setup();
    await call('POST', '/api/sync', { ops: [op('event', eventRow('e1')), op('event', eventRow('e2'))] });
    const d1 = await call('GET', '/api/data');
    await call('POST', '/api/sync', { ops: [op('event', eventRow('e2', { deleted: 1 }))] });
    const d2 = await call('GET', `/api/data?since=${d1.json.rev}&epoch=${d1.json.epoch}`);
    expect(d2.json.full).toBe(false);
    expect(d2.json.data.event).toHaveLength(1);
    expect(d2.json.data.event[0]).toMatchObject({ id: 'e2', deleted: 1 });
    // Ohne Änderungen werden keine Tabellen gelesen
    const d3 = await call('GET', `/api/data?since=${d2.json.rev}&epoch=${d2.json.epoch}`);
    expect(d3.json).toMatchObject({ unchanged: true, full: false });
  });

  it('Konflikt zwischen zwei Geräten wird erkannt (neuere Änderung gewinnt)', async () => {
    await setup();
    const r0 = await call('POST', '/api/sync', { ops: [op('event', eventRow('e1'))] });
    const baseRev = r0.json.results[0].rev;
    const t1 = new Date(Date.now() + 1000).toISOString();
    const t0 = new Date(Date.now() - 1000).toISOString();
    // Gerät B ändert zuerst (neuer)
    await call('POST', '/api/sync', { ops: [op('event', eventRow('e1', { player_id: 'p2' }), { device_id: 'devB', base_rev: baseRev, client_ts: t1 })] });
    // Gerät A ändert auf Basis der alten Revision mit älterem Zeitstempel → Server behält B
    const rA = await call('POST', '/api/sync', { ops: [op('event', eventRow('e1', { player_id: 'p3' }), { device_id: 'devA', base_rev: baseRev, client_ts: t0 })] });
    expect(rA.json.results[0].status).toBe('conflict');
    expect(rA.json.results[0].server_row.player_id).toBe('p2');
    const data = await call('GET', '/api/data');
    expect(data.json.data.event[0].player_id).toBe('p2');
  });

  it('Zu große Pakete werden abgelehnt', async () => {
    await setup();
    const ops = Array.from({ length: 30 }, (_, i) => op('event', eventRow(`e${i}`)));
    expect((await call('POST', '/api/sync', { ops })).status).toBe(400);
  });
});

describe('Sicherung, Wiederherstellung, DSGVO', () => {
  it('Backup → Wiederherstellung ergibt identische Daten, Epoche erhöht sich', async () => {
    await setup();
    await call('POST', '/api/sync', { ops: [op('game', gameRow('g1')), op('event', eventRow('e1')), op('event', eventRow('e2', { type: 'gk_conceded', player_id: null }))] });
    const backup = await call('GET', '/api/backup');
    expect(backup.json.format).toBe('handball-analytics-backup');
    const before = await call('GET', '/api/data');
    const begin = await call('POST', '/api/restore/begin', { confirm: 'WIEDERHERSTELLEN' });
    expect(begin.json.epoch).toBe(before.json.epoch + 1);
    expect((await call('GET', '/api/data')).json.data.event).toHaveLength(0);
    for (const [entity, rows] of Object.entries(backup.json.data)) {
      const r = await call('POST', '/api/bulk', { entity, rows });
      expect(r.status, entity).toBe(200);
    }
    const after = await call('GET', '/api/data');
    expect(after.json.data.event.map((e: any) => e.id).sort()).toEqual(['e1', 'e2']);
    expect(after.json.data.game[0].notes).toBe('intern geheim');
    expect(after.json.data.team[0].name).toBe('HSG Test');
  });

  it('Spieler endgültig löschen anonymisiert, Mannschaftswerte bleiben', async () => {
    await setup();
    await call('POST', '/api/sync', {
      ops: [op('player', { id: 'p1', first_name: 'Max', last_name: 'Muster', position: 'LA', active: 1, nickname: 'Maxi', jersey_number: 7, photo: null }), op('event', eventRow('e1'))],
    });
    await call('POST', '/api/players/p1/purge');
    const d = await call('GET', '/api/data');
    const p = d.json.data.player[0];
    expect(p.first_name).toBe('Gelöschter');
    expect(p.nickname).toBeNull();
    expect(p.deleted).toBe(1);
    expect(d.json.data.event[0]).toMatchObject({ id: 'e1', player_id: null, type: 'goal', deleted: 0 });
  });

  it('Beispieldaten lassen sich vollständig entfernen', async () => {
    await setup();
    await call('POST', '/api/bulk', { entity: 'event', rows: [eventRow('demo-e1'), eventRow('real-e1')] });
    // Live in einem Demo-Spiel erfasste Aktion (eigene UUID) muss ebenfalls verschwinden
    await call('POST', '/api/sync', { ops: [op('event', eventRow('live-in-demo', { game_id: 'demo-g11' }))] });
    await call('POST', '/api/demo/remove');
    const d = await call('GET', '/api/data');
    expect(d.json.data.event.map((e: any) => e.id)).toEqual(['real-e1']);
  });
});
