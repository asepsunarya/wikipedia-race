import {
  DEFAULT_THEME_ICON,
  USER_THEMES_PAGE_SIZE,
  USER_THEMES_PER_USER,
  USER_THEME_MIN_ARTICLES,
  themeIconSchema,
  userThemeId,
  userThemeKey,
} from '@wiki-sprint/shared';
import type {
  Theme,
  UserThemeDetail,
  UserThemeInput,
  UserThemePage,
  UserThemeSummary,
} from '@wiki-sprint/shared';
import type { Database } from '../storage/database.js';
import { inTransaction } from '../storage/database.js';
import { drawArticlePair } from './themes.js';
import type { ThemeSource } from './themes.js';

/** Where a page of themes ends: the age and key of its last theme. */
const CURSOR = /^(\d{1,16})_([0-9a-f-]{36})$/;

export type ThemeListQuery = {
  /** Text the name must contain, compared without regard to case; empty finds every theme. */
  search: string;
  /** Only themes of this user. */
  ownerId: string | null;
  /** Who is asking, for `mine`; null when nobody is signed in. */
  viewerId: string | null;
  cursor: string | null;
};

type Row = Record<string, unknown>;

/** A search text as a LIKE pattern that finds it anywhere, its own `%` and `_` taken literally. */
export function containsPattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
}

function articlesOf(row: Row): string[] {
  const parsed: unknown = JSON.parse(String(row.articles));
  return Array.isArray(parsed) ? parsed.filter((title) => typeof title === 'string') : [];
}

/** What stands for an owner whose account has no name that may be shown. */
export const UNNAMED_OWNER = 'Pengguna';

/**
 * The owner as everyone may see them: the given name, or else the first word of the account
 * name. An account without a name carries its email there, so anything that looks like an
 * address is never shown.
 */
export function ownerLabel(givenName: unknown, name: unknown): string {
  const given = typeof givenName === 'string' ? givenName.trim() : '';
  const first = typeof name === 'string' ? (name.trim().split(/\s+/u)[0] ?? '') : '';
  return [given, first].find((label) => label !== '' && !label.includes('@')) ?? UNNAMED_OWNER;
}

function summaryOf(row: Row, viewerId: string | null): UserThemeSummary {
  return {
    id: userThemeId(String(row.id)),
    name: String(row.name),
    description: String(row.description),
    articleCount: Number(row.article_count),
    owner: ownerLabel(row.owner_given_name, row.owner_name),
    icon: themeIconSchema.catch(DEFAULT_THEME_ICON).parse(row.icon),
    mine: viewerId !== null && row.owner_user_id === viewerId,
  };
}

const LIVE_THEME = `
  SELECT t.id, t.name, t.description, t.articles, t.icon, t.owner_user_id, t.created_at,
    json_array_length(t.articles) AS article_count, u.name AS owner_name,
    u.given_name AS owner_given_name
  FROM themes t JOIN users u ON u.id = t.owner_user_id
  WHERE t.deleted_at IS NULL`;

/**
 * The themes signed-in people made. A deleted theme stays in the table, marked, and is never
 * read again. Nothing is kept in memory: every answer is read from the database when asked.
 */
export class UserThemes {
  constructor(
    private readonly db: Database,
    private readonly newId: () => string,
  ) {}

  /** A page of live themes, newest first. A cursor that is not one starts from the newest. */
  list(query: ThemeListQuery): UserThemePage {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (query.ownerId !== null) {
      where.push('t.owner_user_id = ?');
      args.push(query.ownerId);
    }
    if (query.search !== '') {
      where.push("t.name LIKE ? ESCAPE '\\'");
      args.push(containsPattern(query.search));
    }
    const after = query.cursor === null ? null : CURSOR.exec(query.cursor);
    if (after !== null) {
      where.push('(t.created_at < ? OR (t.created_at = ? AND t.id < ?))');
      args.push(Number(after[1]), Number(after[1]), after[2]!);
    }
    const rows = this.db
      .prepare(
        `${LIVE_THEME}${where.map((clause) => ` AND ${clause}`).join('')}
         ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
      )
      .all(...args, USER_THEMES_PAGE_SIZE + 1);
    const page = rows.slice(0, USER_THEMES_PAGE_SIZE);
    const last = page.at(-1);
    return {
      themes: page.map((row) => summaryOf(row, query.viewerId)),
      nextCursor:
        rows.length > page.length && last !== undefined
          ? `${Number(last.created_at)}_${String(last.id)}`
          : null,
    };
  }

  find(id: string, viewerId: string | null): UserThemeDetail | null {
    const row = this.row(id);
    return row === undefined ? null : { ...summaryOf(row, viewerId), articles: articlesOf(row) };
  }

  /** Who made a live theme; null when there is no such theme. */
  ownerOf(id: string): string | null {
    const row = this.row(id);
    return row === undefined ? null : String(row.owner_user_id);
  }

  /** Keeps a new theme and returns its id; null when its maker already has as many as allowed. */
  create(ownerId: string, input: UserThemeInput, now: number): string | null {
    return inTransaction(this.db, () => {
      const held = this.db
        .prepare('SELECT count(*) AS n FROM themes WHERE owner_user_id = ? AND deleted_at IS NULL')
        .get(ownerId);
      if (Number(held?.n) >= USER_THEMES_PER_USER) return null;
      const key = this.newId();
      this.db
        .prepare(
          `INSERT INTO themes
             (id, owner_user_id, name, description, articles, icon, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          key,
          ownerId,
          input.name,
          input.description,
          JSON.stringify(input.articles),
          input.icon,
          now,
          now,
        );
      return userThemeId(key);
    });
  }

  update(id: string, input: UserThemeInput, now: number): void {
    this.db
      .prepare(
        `UPDATE themes SET name = ?, description = ?, articles = ?, icon = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .run(
        input.name,
        input.description,
        JSON.stringify(input.articles),
        input.icon,
        now,
        userThemeKey(id),
      );
  }

  remove(id: string, now: number): void {
    this.db
      .prepare(
        'UPDATE themes SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
      )
      .run(now, now, userThemeKey(id));
  }

  /**
   * These themes as the game draws from them. A theme is there only while it is live and holds
   * enough articles. It has no prepared pairs: a round draws its start and target from the
   * articles, read once per draw, the same way at every difficulty, because nothing is known
   * about how hard any of them is.
   */
  source(): ThemeSource {
    const get = (id: string): Theme | undefined => {
      const row = this.row(id);
      if (row === undefined) return undefined;
      const articles = articlesOf(row);
      if (articles.length < USER_THEME_MIN_ARTICLES) return undefined;
      return { id, name: String(row.name), description: String(row.description), articles };
    };
    return {
      list: () => [],
      get,
      pairs: () => [],
      draw: (id, used, rng) => {
        const theme = get(id);
        return theme === undefined ? null : drawArticlePair(theme.articles, used, rng);
      },
    };
  }

  private row(id: string): Row | undefined {
    const key = userThemeKey(id);
    return key === null ? undefined : this.db.prepare(`${LIVE_THEME} AND t.id = ?`).get(key);
  }
}
