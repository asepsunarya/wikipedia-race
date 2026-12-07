import { createHash } from 'node:crypto';
import type { Database } from '../storage/database.js';
import { inTransaction } from '../storage/database.js';
import { randomToken } from './google.js';
import type { GoogleProfile } from './google.js';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A session in use is pushed out to the full 30 days again at most this often. */
export const SESSION_REFRESH_MS = 24 * 60 * 60 * 1000;

export type User = {
  id: string;
  name: string;
  givenName: string | null;
  picture: string | null;
};

export type SessionLookup = { user: User; refreshed: boolean };

function hashOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** People who signed in and the browsers they are signed in on. */
export class Accounts {
  constructor(
    private readonly db: Database,
    private readonly newId: () => string,
  ) {}

  /** The user for a Google account, made on first sign-in and brought up to date on each. */
  upsertUser(profile: GoogleProfile, now: number): string {
    return inTransaction(this.db, () => {
      const existing = this.db
        .prepare('SELECT id FROM users WHERE google_sub = ?')
        .get(profile.sub);
      const id = existing === undefined ? this.newId() : String(existing.id);
      this.db
        .prepare(
          `INSERT INTO users (id, google_sub, email, name, given_name, picture_url, created_at, last_login_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET email = excluded.email, name = excluded.name,
             given_name = excluded.given_name, picture_url = excluded.picture_url,
             last_login_at = excluded.last_login_at`,
        )
        .run(
          id,
          profile.sub,
          profile.email,
          profile.name,
          profile.givenName,
          profile.pictureUrl,
          now,
          now,
        );
      return id;
    });
  }

  /** Starts a session and returns its id, the only copy: the database keeps a hash of it. */
  createSession(userId: string, now: number): string {
    const token = randomToken();
    this.db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(now);
    this.db
      .prepare(
        'INSERT INTO auth_sessions (id_hash, user_id, created_at, refreshed_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(hashOf(token), userId, now, now, now + SESSION_TTL_MS);
    return token;
  }

  /**
   * Who a session id belongs to, or null when it is unknown or over. A session used a day or
   * more after its last refresh gets its 30 days again; `refreshed` says the cookie should too.
   */
  findSession(token: string, now: number): SessionLookup | null {
    const idHash = hashOf(token);
    const row = this.db
      .prepare(
        `SELECT s.refreshed_at, s.expires_at, u.id, u.name, u.given_name, u.picture_url
         FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?`,
      )
      .get(idHash);
    if (row === undefined) return null;
    if (Number(row.expires_at) <= now) {
      this.db.prepare('DELETE FROM auth_sessions WHERE id_hash = ?').run(idHash);
      return null;
    }
    const refreshed = now - Number(row.refreshed_at) >= SESSION_REFRESH_MS;
    if (refreshed)
      this.db
        .prepare('UPDATE auth_sessions SET refreshed_at = ?, expires_at = ? WHERE id_hash = ?')
        .run(now, now + SESSION_TTL_MS, idHash);
    return {
      user: {
        id: String(row.id),
        name: String(row.name),
        givenName: row.given_name === null ? null : String(row.given_name),
        picture: row.picture_url === null ? null : String(row.picture_url),
      },
      refreshed,
    };
  }

  /** The verified email of a user, for the server's own checks; it is never sent to anyone. */
  emailOf(userId: string): string | null {
    const row = this.db.prepare('SELECT email FROM users WHERE id = ?').get(userId);
    return row === undefined ? null : String(row.email);
  }

  deleteSession(token: string): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE id_hash = ?').run(hashOf(token));
  }
}
