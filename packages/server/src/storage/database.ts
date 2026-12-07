import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export type Database = DatabaseSync;

/**
 * The schema, one step per entry, only ever added to: a database at version n runs the steps
 * from n on, each in its own transaction, and a step that fails leaves the version where it was.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    google_sub TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    given_name TEXT,
    picture_url TEXT,
    created_at INTEGER NOT NULL,
    last_login_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE auth_sessions (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    refreshed_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX auth_sessions_by_expiry ON auth_sessions(expires_at);

  CREATE TABLE game_sessions (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    mode TEXT NOT NULL,
    team_play TEXT NOT NULL,
    theme_id TEXT,
    hints INTEGER NOT NULL,
    round_count INTEGER NOT NULL,
    host_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    final_result TEXT
  ) STRICT;
  CREATE INDEX game_sessions_by_host ON game_sessions(host_user_id, started_at);

  CREATE TABLE game_rounds (
    session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    round_index INTEGER NOT NULL,
    start_title TEXT NOT NULL,
    target_title TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    timer_sec INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    outcome TEXT NOT NULL,
    PRIMARY KEY (session_id, round_index)
  ) STRICT;

  CREATE TABLE game_players (
    session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    PRIMARY KEY (session_id, player_id)
  ) STRICT;
  `,
  `
  CREATE TABLE themes (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    articles TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
  ) STRICT;
  CREATE INDEX themes_by_owner ON themes(owner_user_id, created_at);
  CREATE INDEX themes_by_age ON themes(created_at, id);
  `,
  `
  ALTER TABLE themes ADD COLUMN icon TEXT NOT NULL DEFAULT 'buku';
  `,
];

/** Runs `work` in one transaction: all of it is kept, or none. */
export function inTransaction<R>(db: Database, work: () => R): R {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function schemaVersion(db: Database): number {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL) STRICT');
  const row = db.prepare('SELECT version FROM schema_version').get();
  return row === undefined ? 0 : Number(row.version);
}

/** Brings the database to the newest schema; a database already there is left alone. */
export function migrate(db: Database, migrations: readonly string[] = MIGRATIONS): number {
  const from = schemaVersion(db);
  if (from > migrations.length)
    throw new Error(
      `database is at schema version ${from}, newer than this server knows (${migrations.length})`,
    );
  for (let version = from; version < migrations.length; version++) {
    inTransaction(db, () => {
      db.exec(migrations[version]!);
      db.exec('DELETE FROM schema_version');
      db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(version + 1);
    });
  }
  return migrations.length;
}

const SQLITE_WARNING = /SQLite is an experimental feature/;

/**
 * Loads the SQLite that ships with Node. On Node 22 the module works without a flag but
 * announces itself as experimental on every start; that one line is dropped here, every other
 * warning still prints.
 */
function loadSqlite(): typeof import('node:sqlite') {
  const emitWarning = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const text = typeof warning === 'string' ? warning : warning.message;
    if (!SQLITE_WARNING.test(text)) (emitWarning as (...args: unknown[]) => void)(warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    const sqlite = process.getBuiltinModule('node:sqlite');
    if (sqlite === undefined) throw new Error('this Node.js has no node:sqlite module');
    return sqlite;
  } finally {
    process.emitWarning = emitWarning;
  }
}

export const MEMORY_DATABASE = ':memory:';

/**
 * Opens the database file, creating it and its directory, and migrates it. Throws when the
 * path cannot be written or this Node has no SQLite; the caller decides to go on without.
 */
export function openDatabase(path: string): Database {
  const { DatabaseSync } = loadSqlite();
  if (path !== MEMORY_DATABASE) mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA busy_timeout = 2000');
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
