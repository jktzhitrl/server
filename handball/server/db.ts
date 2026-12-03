// Minimale Datenbank-Schnittstelle. Cloudflare D1 erfüllt sie direkt; für den Node-Betrieb und
// die Tests gibt es einen Adapter auf Basis von node:sqlite (SQLite ist identisch zu D1).

export interface DbResult<T = Record<string, unknown>> {
  results: T[];
  meta?: { changes?: number };
}

export interface DbStmt {
  bind(...values: unknown[]): DbStmt;
  all<T = Record<string, unknown>>(): Promise<DbResult<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<DbResult>;
}

export interface Db {
  prepare(sql: string): DbStmt;
  batch(stmts: DbStmt[]): Promise<DbResult[]>;
}
