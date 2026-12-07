import { z } from 'zod';
import { NON_ARTICLE_NAMESPACES } from '../titles/namespaces.js';
import { isArticleTitle, normalizeTitle } from '../titles/titles.js';

/** Where the ids of themes made by signed-in people start. */
export const USER_THEME_PREFIX = 'u:';

export const USER_THEME_NAME_MIN_CHARS = 3;
export const USER_THEME_NAME_MAX_CHARS = 40;
export const USER_THEME_DESCRIPTION_MAX_CHARS = 120;
export const USER_THEME_MIN_ARTICLES = 8;
export const USER_THEME_MAX_ARTICLES = 60;
export const USER_THEME_TITLE_MAX_CHARS = 255;
/** Themes one person may keep at a time; deleted ones do not count. */
export const USER_THEMES_PER_USER = 30;
export const USER_THEMES_PAGE_SIZE = 20;
export const USER_THEME_SEARCH_MAX_CHARS = 40;

/**
 * The pictures a theme may carry on its card: one per built-in theme, and a few general ones.
 * The client draws a glyph for each; the list only ever grows, because stored themes name them.
 */
export const THEME_ICONS = [
  'campuran',
  'geografi',
  'tokoh',
  'makanan',
  'sains',
  'sejarah',
  'olahraga',
  'budaya',
  'teknologi',
  'alam',
  'bintang',
  'buku',
  'musik',
  'film',
  'hati',
  'bendera',
  'jejak',
  'roket',
] as const;
export const themeIconSchema = z.enum(THEME_ICONS);
export type ThemeIcon = z.infer<typeof themeIconSchema>;
/** The icon of a theme whose maker chose none, or sent it from a page older than the icons. */
export const DEFAULT_THEME_ICON: ThemeIcon = 'buku';

/** Far more than any field may hold once tidied; text past it is not read at all. */
const RAW_MAX_CHARS = 1024;
/** Control and format characters: invisible, and some reverse or hide the text around them. */
const HIDDEN_CHARACTER = /[\p{Cc}\p{Cf}]/u;
const LONE_SURROGATE = /\p{Cs}/u;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const USER_THEME_ID = new RegExp(`^${USER_THEME_PREFIX}(${UUID})$`);

/** What is wrong with a theme someone wrote; the first one found is the issue's message. */
export type UserThemeProblem =
  | 'name-length'
  | 'name-characters'
  | 'description-length'
  | 'description-characters'
  | 'articles-count'
  | 'articles-duplicate'
  | 'title-invalid'
  /** A title that names a page outside the articles: another namespace or another wiki. */
  | 'title-not-article'
  /** Not a theme at all: a field is missing or of the wrong kind. */
  | 'shape';

export function userThemeId(uuid: string): string {
  return USER_THEME_PREFIX + uuid;
}

/** The storage key inside the id of a theme made by a person; null for any other id. */
export function userThemeKey(id: string): string | null {
  return USER_THEME_ID.exec(id)?.[1] ?? null;
}

export function isUserThemeId(id: string): boolean {
  return id.startsWith(USER_THEME_PREFIX);
}

/** Text as it is kept: runs of whitespace are one space, none at either end. */
export function tidyText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

const length = (text: string): number => [...text].length;

function tidied(problemOfLength: UserThemeProblem, problemOfCharacters: UserThemeProblem) {
  return (min: number, max: number) =>
    z
      .string()
      .max(RAW_MAX_CHARS, problemOfLength)
      .transform(tidyText)
      .pipe(
        z
          .string()
          .refine((text) => length(text) >= min && length(text) <= max, problemOfLength)
          .refine(
            (text) => !HIDDEN_CHARACTER.test(text) && !LONE_SURROGATE.test(text),
            problemOfCharacters,
          ),
      );
}

/**
 * What no title of an article holds: characters a title may not have, a path, or a character
 * that hides or reverses the text around it.
 */
const TITLE_FORBIDDEN = /[|#<>[\]{}\p{Cc}\p{Cf}\p{Cs}]|^[:/]|\.\.\//u;
/** A short language code and a colon with the title right behind it: a page of another wiki. */
const INTERWIKI_PREFIX = /^[a-z]{2,3}:\S/iu;

/**
 * Whether a title could be an article of the main namespace. Whether it exists only Wikipedia
 * can say; this refuses what never is one, such as `Pengguna:X` or `en:Foo`. A colon inside a
 * title is fine: `Star Wars: Episode IV` names an article.
 */
export function mayBeArticleTitle(title: string): boolean {
  return isArticleTitle(title, NON_ARTICLE_NAMESPACES) && !INTERWIKI_PREFIX.test(title);
}

/** A title as a theme keeps it: in the form the game compares titles in. */
const themeTitleSchema = z
  .string('title-invalid' satisfies UserThemeProblem)
  .max(RAW_MAX_CHARS, 'title-invalid' satisfies UserThemeProblem)
  .refine((raw) => !TITLE_FORBIDDEN.test(raw.trim()), 'title-invalid' satisfies UserThemeProblem)
  .transform(normalizeTitle)
  .pipe(
    z
      .string()
      .min(1, 'title-invalid' satisfies UserThemeProblem)
      .max(USER_THEME_TITLE_MAX_CHARS, 'title-invalid' satisfies UserThemeProblem)
      .refine(mayBeArticleTitle, 'title-not-article' satisfies UserThemeProblem),
  );

/** A theme as its maker sends it. The titles are taken as given: only their shape is checked. */
export const userThemeInputSchema = z.object({
  name: tidied('name-length', 'name-characters')(
    USER_THEME_NAME_MIN_CHARS,
    USER_THEME_NAME_MAX_CHARS,
  ),
  description: tidied('description-length', 'description-characters')(
    0,
    USER_THEME_DESCRIPTION_MAX_CHARS,
  ),
  articles: z
    .array(themeTitleSchema, 'articles-count' satisfies UserThemeProblem)
    .min(USER_THEME_MIN_ARTICLES, 'articles-count' satisfies UserThemeProblem)
    .max(USER_THEME_MAX_ARTICLES, 'articles-count' satisfies UserThemeProblem)
    .refine(
      (titles) => new Set(titles).size === titles.length,
      'articles-duplicate' satisfies UserThemeProblem,
    ),
  icon: themeIconSchema.default(DEFAULT_THEME_ICON),
});

export type UserThemeInput = z.infer<typeof userThemeInputSchema>;

const PROBLEMS: readonly UserThemeProblem[] = [
  'name-length',
  'name-characters',
  'description-length',
  'description-characters',
  'articles-count',
  'articles-duplicate',
  'title-invalid',
  'title-not-article',
];

/** The first thing wrong with a theme, in the order its form shows the fields. */
export function userThemeProblem(issues: readonly { message: string }[]): UserThemeProblem {
  return PROBLEMS.find((problem) => issues.some((issue) => issue.message === problem)) ?? 'shape';
}

/** A theme made by a person as a chooser lists it. The owner is a display name, nothing else. */
export const userThemeSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  articleCount: z.number(),
  owner: z.string(),
  /** An icon this page does not know, from a newer server, is shown as the default one. */
  icon: themeIconSchema.catch(DEFAULT_THEME_ICON),
  /** The person asking made this theme. */
  mine: z.boolean(),
});
export const userThemeDetailSchema = userThemeSummarySchema.extend({
  articles: z.array(z.string()),
});
export const userThemePageSchema = z.object({
  themes: z.array(userThemeSummarySchema),
  nextCursor: z.string().nullable(),
});

export type UserThemeSummary = z.infer<typeof userThemeSummarySchema>;
export type UserThemeDetail = z.infer<typeof userThemeDetailSchema>;
export type UserThemePage = z.infer<typeof userThemePageSchema>;
