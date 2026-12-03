// Adapter: node:sqlite -> D1-kompatible Schnittstelle (für Self-Hosting und Tests).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Db, DbResult, DbStmt } from './db.ts';

class Stmt implements DbStmt {
  private db: DatabaseSync;
  sql: string;
  params: unknown[];
  constructor(db: DatabaseSync, sql: string, params: unknown[] = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...values: unknown[]): DbStmt {
    return new Stmt(this.db, this.sql, values);
  }
  exec(): DbResult {
    const st = this.db.prepare(this.sql);
    const params = this.params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v)) as never[];
    if (/^\s*(select|with|pragma)/i.test(this.sql) || /\breturning\b/i.test(this.sql)) {
      const rows = st.all(...params) as Record<string, unknown>[];
      return { results: rows.map((r) => ({ ...r })), meta: { changes: 0 } };
    }
    const info = st.run(...params);
    return { results: [], meta: { changes: Number(info.changes) } };
  }
  async all<T>(): Promise<DbResult<T>> {
    return this.exec() as DbResult<T>;
  }
  async first<T>(): Promise<T | null> {
    const r = this.exec();
    return (r.results[0] as T) ?? null;
  }
  async run(): Promise<DbResult> {
    return this.exec();
  }
}

export class SqliteDb implements Db {
  db: DatabaseSync;
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  }
  prepare(sql: string): DbStmt {
    return new Stmt(this.db, sql);
  }
  async batch(stmts: DbStmt[]): Promise<DbResult[]> {
    this.db.exec('BEGIN');
    try {
      const out = stmts.map((s) => (s as Stmt).exec());
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  migrate(dir: string) {
    this.db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)');
    const done = new Set((this.db.prepare('SELECT name FROM _migrations').all() as { name: string }[]).map((r) => r.name));
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      this.db.exec(readFileSync(join(dir, f), 'utf8'));
      this.db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f);
    }
  }
}
