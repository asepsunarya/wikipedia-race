import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { nearestDifficulty, normalizeTitle, pairKey } from '@wiki-sprint/shared';
import type { ArticlePair, Difficulty, Rng, Theme, ThemeInfo } from '@wiki-sprint/shared';

/**
 * Where themes come from. The themes that ship with the game are one source; themes made by
 * people will be another. Everything else on the server reaches a theme through this.
 */
export type ThemeSource = {
  /** The themes any host may choose, in the order a chooser shows them. */
  list(): Theme[];
  get(id: string): Theme | undefined;
  /** The pairs a random round of the theme draws from at a difficulty; empty when it has none. */
  pairs(id: string, difficulty: Difficulty): readonly ArticlePair[];
};

const DIFFICULTIES = ['easy', 'medium', 'hard', 'professional'] as const;

const themePairSchema = z.object({
  start: z.string().min(1),
  target: z.string().min(1),
  inbound: z.number(),
});

const builtinThemeSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    articles: z.array(z.string().min(1)).min(2),
    pairs: z.object({
      easy: z.array(themePairSchema),
      medium: z.array(themePairSchema),
      hard: z.array(themePairSchema),
      professional: z.array(themePairSchema),
    }),
    fallbacks: z.partialRecord(z.enum(DIFFICULTIES), z.enum(DIFFICULTIES)),
  })
  .refine((theme) => DIFFICULTIES.some((d) => theme.pairs[d].length > 0), {
    message: 'a theme needs pairs for at least one difficulty',
  });

const themesSchema = z.object({
  generatedAt: z.string(),
  minPairs: z.number(),
  themes: z.array(builtinThemeSchema),
});

export type BuiltinTheme = z.infer<typeof builtinThemeSchema>;

/** The themes that ship with the game, with the pairs prepared for them. */
export function builtinThemes(themes: BuiltinTheme[]): ThemeSource {
  const byId = new Map(themes.map((theme) => [theme.id, theme]));
  return {
    list: () => themes,
    get: (id) => byId.get(id),
    pairs: (id, difficulty) => byId.get(id)?.pairs[difficulty] ?? [],
  };
}

export function loadThemes(file: string): ThemeSource {
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    throw new Error(`Themes file not found: ${file}. Run "npm run themes:build" to create it.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`Themes file ${file} is not valid JSON. Run "npm run themes:build" again.`);
  }
  const parsed = themesSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `Themes file ${file} has the wrong shape (${parsed.error.message}). Run "npm run themes:build" again.`,
    );
  }
  return builtinThemes(parsed.data.themes);
}

/** The themes as a chooser lists them: names and sizes, never the pairs. */
export function themeOffers(source: ThemeSource): ThemeInfo[] {
  return source.list().map((theme) => {
    const hasPairs = (difficulty: Difficulty) => source.pairs(theme.id, difficulty).length > 0;
    const fallbacks: ThemeInfo['fallbacks'] = {};
    for (const difficulty of DIFFICULTIES) {
      const from = nearestDifficulty(difficulty, hasPairs);
      if (from !== null && from !== difficulty) fallbacks[difficulty] = from;
    }
    return {
      id: theme.id,
      name: theme.name,
      description: theme.description,
      articleCount: theme.articles.length,
      fallbacks,
    };
  });
}

/**
 * Draws a pair of the theme for a round of the given difficulty. A difficulty the theme has no
 * pairs for draws from its nearest difficulty that has; it never draws from another theme.
 * A pair not yet used in the session is preferred, and among those one whose target has not been
 * a target yet; when every pair was used the theme starts over. Null when the theme is unknown
 * or has no pairs at all.
 */
export function pickThemePair(
  source: ThemeSource,
  themeId: string,
  difficulty: Difficulty,
  used: readonly string[],
  rng: Rng,
): ArticlePair | null {
  const from = nearestDifficulty(difficulty, (d) => source.pairs(themeId, d).length > 0);
  const all = from === null ? [] : source.pairs(themeId, from);
  const fresh = all.filter((pair) => !used.includes(pairKey(pair)));
  const targetUsed = (pair: ArticlePair): boolean =>
    used.some((key) => key.endsWith(`→${normalizeTitle(pair.target)}`));
  const freshTarget = fresh.filter((pair) => !targetUsed(pair));
  const candidates = freshTarget.length > 0 ? freshTarget : fresh.length > 0 ? fresh : all;
  const chosen = candidates[Math.floor(rng() * candidates.length)];
  if (chosen === undefined) return null;
  return { start: chosen.start, target: chosen.target };
}
