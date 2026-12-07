import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { BrowserContext } from '@playwright/test';

/** Names the database file of this run; set by the Playwright config, read by the workers. */
export const E2E_DATABASE_ENV = 'WIKI_SPRINT_E2E_DATABASE';
const SESSION_COOKIE = 'wiki_sprint_session';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Runs `work` on the server's own database file, which both processes may write to. */
function withDatabase<R>(work: (db: DatabaseSync) => R): R {
  const path = process.env[E2E_DATABASE_ENV];
  if (path === undefined) throw new Error(`${E2E_DATABASE_ENV} is not set`);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    return work(db);
  } finally {
    db.close();
  }
}

/** A user as a sign-in with Google would have left them; the id is returned. */
export function seedUser(name: string): string {
  const id = randomUUID();
  withDatabase((db) =>
    db
      .prepare(
        'INSERT INTO users (id, google_sub, email, name, given_name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, `e2e-${id}`, `${id}@e2e.invalid`, name, name.split(' ')[0]!, Date.now(), Date.now()),
  );
  return id;
}

/**
 * Signs a browser context in as a user, the way the server does after Google answered: a
 * session row that holds the hash of the cookie's value. The suite's server has no Google
 * client, so this is the only way in.
 */
export async function signInAs(
  context: BrowserContext,
  userId: string,
  baseURL: string,
): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  withDatabase((db) =>
    db
      .prepare(
        'INSERT INTO auth_sessions (id_hash, user_id, created_at, refreshed_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(createHash('sha256').update(token).digest('hex'), userId, now, now, now + DAY_MS),
  );
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: baseURL, httpOnly: true }]);
}

/** A theme as its owner would have saved it; the id a room names it by is returned. */
export function seedTheme(
  ownerId: string,
  theme: { name: string; description: string; articles: string[]; icon?: string },
): string {
  const key = randomUUID();
  withDatabase((db) =>
    db
      .prepare(
        'INSERT INTO themes (id, owner_user_id, name, description, articles, icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        key,
        ownerId,
        theme.name,
        theme.description,
        JSON.stringify(theme.articles),
        theme.icon ?? 'buku',
        Date.now(),
        Date.now(),
      ),
  );
  return `u:${key}`;
}

export function removeTheme(id: string): void {
  withDatabase((db) =>
    db.prepare('UPDATE themes SET deleted_at = ? WHERE id = ?').run(Date.now(), id.slice(2)),
  );
}
