import { mkdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'

export interface Db {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>
  exec(sql: string): Promise<void>
  close(): Promise<void>
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id    TEXT PRIMARY KEY,
    name  TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE
  );
  CREATE TABLE IF NOT EXISTS documents (
    id         TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES users(id),
    title      TEXT NOT NULL,
    content    JSONB NOT NULL,
    version    INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS documents_owner_idx ON documents(owner_id);
  CREATE TABLE IF NOT EXISTS shares (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id),
    role        TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
    PRIMARY KEY (document_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS shares_user_idx ON shares(user_id);
`

function connectPostgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 5 })
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed', error))
  return {
    query: async <T>(sql: string, params: unknown[] = []) =>
      (await pool.query(sql, params)).rows as T[],
    exec: async (sql) => void (await pool.query(sql)),
    close: () => pool.end(),
  }
}

function openEmbedded(dataDir?: string): Db {
  if (dataDir) mkdirSync(dataDir, { recursive: true })
  const lite = new PGlite(dataDir)
  return {
    query: async <T>(sql: string, params: unknown[] = []) =>
      (await lite.query<T>(sql, params)).rows,
    exec: async (sql) => void (await lite.exec(sql)),
    close: () => lite.close(),
  }
}

/**
 * Uses a Postgres server when a URL is given, otherwise embedded Postgres
 * (PGlite): on disk when `dataDir` is set, in memory when it is not.
 */
export async function openDb(options: { url?: string; dataDir?: string } = {}): Promise<Db> {
  const db = options.url ? connectPostgres(options.url) : openEmbedded(options.dataDir)
  await db.exec(SCHEMA)
  return db
}
