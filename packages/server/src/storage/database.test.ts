import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMORY_DATABASE, MIGRATIONS, migrate, openDatabase, schemaVersion } from './database';
import type { Database } from './database';

function tables(db: Database): string[] {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => String(row.name));
}

describe('database', () => {
  const dirs: string[] = [];
  const tempDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'wiki-sprint-db-'));
    dirs.push(dir);
    return dir;
  };

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('builds the whole schema in a fresh database', () => {
    const db = openDatabase(MEMORY_DATABASE);
    expect(tables(db)).toEqual([
      'auth_sessions',
      'game_players',
      'game_rounds',
      'game_sessions',
      'schema_version',
      'themes',
      'users',
    ]);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    db.close();
  });

  it('leaves a database that is up to date alone, data and all', () => {
    const path = join(tempDir(), 'game.db');
    const first = openDatabase(path);
    first
      .prepare(
        "INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES ('u1', 's1', 'a@b.id', 'Rani', 1, 1)",
      )
      .run();
    first.close();
    const second = openDatabase(path);
    expect(migrate(second)).toBe(MIGRATIONS.length);
    expect(second.prepare('SELECT count(*) AS n FROM schema_version').get()!.n).toBe(1);
    expect(second.prepare('SELECT name FROM users').all()).toEqual([{ name: 'Rani' }]);
    second.close();
  });

  it('runs only the steps a database has not had', () => {
    const db = openDatabase(MEMORY_DATABASE);
    const next = [...MIGRATIONS, 'CREATE TABLE later (id TEXT PRIMARY KEY) STRICT'];
    expect(migrate(db, next)).toBe(MIGRATIONS.length + 1);
    expect(tables(db)).toContain('later');
    expect(migrate(db, next)).toBe(MIGRATIONS.length + 1);
    db.close();
  });

  it('adds the themes table to a database of the first version, keeping its data', () => {
    const path = join(tempDir(), 'game.db');
    const old = new DatabaseSync(path);
    expect(migrate(old, MIGRATIONS.slice(0, 1))).toBe(1);
    expect(tables(old)).not.toContain('themes');
    old
      .prepare(
        "INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES ('u1', 's1', 'a@b.id', 'Rani', 1, 1)",
      )
      .run();
    old.close();

    const db = openDatabase(path);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT name FROM users').all()).toEqual([{ name: 'Rani' }]);
    db.prepare(
      "INSERT INTO themes (id, owner_user_id, name, description, articles, created_at, updated_at) VALUES ('t1', 'u1', 'Tema', '', '[]', 2, 2)",
    ).run();
    expect(db.prepare('SELECT deleted_at FROM themes').all()).toEqual([{ deleted_at: null }]);
    expect(() =>
      db
        .prepare(
          "INSERT INTO themes (id, owner_user_id, name, description, articles, created_at, updated_at) VALUES ('t2', 'nobody', 'Tema', '', '[]', 2, 2)",
        )
        .run(),
    ).toThrow();
    db.close();
  });

  it('gives the themes of a database of the second version the default icon', () => {
    const path = join(tempDir(), 'game.db');
    const old = new DatabaseSync(path);
    expect(migrate(old, MIGRATIONS.slice(0, 2))).toBe(2);
    old.exec(`
      INSERT INTO users (id, google_sub, email, name, created_at, last_login_at)
        VALUES ('u1', 's1', 'a@b.id', 'Rani', 1, 1);
      INSERT INTO themes (id, owner_user_id, name, description, articles, created_at, updated_at)
        VALUES ('t1', 'u1', 'Lama', 'Dibuat sebelum ada ikon.', '["Alfa"]', 2, 2);
      INSERT INTO themes
        (id, owner_user_id, name, description, articles, created_at, updated_at, deleted_at)
        VALUES ('t2', 'u1', 'Terhapus', '', '[]', 3, 3, 4);
    `);
    old.close();

    const db = openDatabase(path);
    expect(schemaVersion(db)).toBe(3);
    expect(db.prepare('SELECT id, name, articles, icon, deleted_at FROM themes').all()).toEqual([
      { id: 't1', name: 'Lama', articles: '["Alfa"]', icon: 'buku', deleted_at: null },
      { id: 't2', name: 'Terhapus', articles: '[]', icon: 'buku', deleted_at: 4 },
    ]);
    db.prepare("UPDATE themes SET icon = 'roket' WHERE id = 't1'").run();
    expect(() => db.prepare("UPDATE themes SET icon = NULL WHERE id = 't1'").run()).toThrow();
    db.prepare(
      "INSERT INTO themes (id, owner_user_id, name, description, articles, created_at, updated_at) VALUES ('t3', 'u1', 'Baru', '', '[]', 5, 5)",
    ).run();
    expect(db.prepare("SELECT icon FROM themes WHERE id = 't3'").get()).toEqual({ icon: 'buku' });
    db.close();
  });

  it('keeps the version where it was when a step fails', () => {
    const db = openDatabase(MEMORY_DATABASE);
    const broken = [
      ...MIGRATIONS,
      'CREATE TABLE half (id TEXT) STRICT; CREATE TABLE users (x TEXT)',
    ];
    expect(() => migrate(db, broken)).toThrow();
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(tables(db)).not.toContain('half');
    db.close();
  });

  it('refuses a database from a newer server instead of guessing', () => {
    const db = openDatabase(MEMORY_DATABASE);
    db.exec('UPDATE schema_version SET version = 99');
    expect(() => migrate(db)).toThrow(/schema version 99/);
    db.close();
  });

  it('creates the directory and the file, in WAL mode with foreign keys on', () => {
    const path = join(tempDir(), 'nested', 'deeper', 'game.db');
    const db = openDatabase(path);
    expect(existsSync(path)).toBe(true);
    expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    db.close();
  });

  it('throws when the path cannot be written', () => {
    const file = join(tempDir(), 'not-a-directory');
    writeFileSync(file, '');
    expect(() => openDatabase(join(file, 'game.db'))).toThrow();
  });

  it('does not print the experimental-feature warning of the built-in SQLite', () => {
    const emitted = vi.spyOn(process, 'emitWarning');
    openDatabase(MEMORY_DATABASE).close();
    expect(emitted).not.toHaveBeenCalled();
    emitted.mockRestore();
  });
});
