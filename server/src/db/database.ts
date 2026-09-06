import Database from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSchema } from './schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'dictation.db');

export const rawDb = new Database(dbPath);

// Enable SQLite performance & concurrency PRAGMAs
rawDb.pragma('journal_mode = WAL');
rawDb.pragma('foreign_keys = ON');
rawDb.pragma('synchronous = NORMAL');

/**
 * Kysely Programmatic Query Builder Instance
 * Delivers 100% compile-time type safety for speech session queries.
 */
export const db = new Kysely<DatabaseSchema>({
  dialect: new SqliteDialect({
    database: rawDb,
  }),
});

export function initDatabase() {
  rawDb.exec(`
    CREATE TABLE IF NOT EXISTS dictation_sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      sample_rate INTEGER DEFAULT 16000,
      status TEXT CHECK(status IN ('RECORDING', 'PAUSED', 'COMPLETED')) NOT NULL,
      duration_ms INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transcript_segments (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES dictation_sessions(id) ON DELETE CASCADE,
      segment_index INTEGER NOT NULL,
      text TEXT NOT NULL,
      is_final INTEGER DEFAULT 1,
      start_time_ms INTEGER NOT NULL,
      end_time_ms INTEGER NOT NULL,
      confidence REAL DEFAULT 1.0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_segments_session ON transcript_segments (session_id, segment_index ASC);
  `);
  console.log('[Database] Voice dictation schema initialized with WAL mode.');
}
