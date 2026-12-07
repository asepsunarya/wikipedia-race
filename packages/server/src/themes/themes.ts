import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { USER_THEME_PREFIX, nearestDifficulty, normalizeTitle, pairKey } from '@wiki-sprint/shared';
import type { ArticlePair, Difficulty, Rng, Theme, ThemeInfo } from '@wiki-sprint/shared';

/**
 * Where themes come from. The themes that ship with the game are one source; themes made by
 * people are another. Everything else on the server reaches a theme through this.
 */
export type ThemeSource = {
  /** The themes any host may choose, in the order a chooser shows them. */
  list(): Theme[];
  get(id: string): Theme | undefined;
  /** The pairs a random round of the theme draws from at a difficulty; empty when it has none. */
  pairs(id: string, difficulty: Difficulty): readonly ArticlePair[];
  /**
   * For a source whose themes have no prepared pairs: draws a pair of the theme itself, by the
   * same preferences `pickThemePair` keeps. Null when the theme cannot be drawn from; undefined
   * when the theme draws from its `pairs` like any other.
   */
  draw?(id: string, used: readonly string[], rng: Rng): ArticlePair | null | undefined;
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

/**
 * The built-in themes and the themes people made, as one source: an id is answered by the
 * source its prefix names. Only the built-in themes are listed to every host; a theme someone
 * made is found by searching, and chosen by its id.
 */
export function combinedThemes(builtins: ThemeSource, userThemes: ThemeSource): ThemeSource {
  const sourceOf = (id: string): ThemeSource =>
    id.startsWith(USER_THEME_PREFIX) ? userThemes : builtins;
  return {
    list: () => builtins.list(),
    get: (id) => sourceOf(id).get(id),
    pairs: (id, difficulty) => sourceOf(id).pairs(id, difficulty),
    draw: (id, used, rng) => sourceOf(id).draw?.(id, used, rng),
  };
}

const PAIR_ARROW = '→';

/**
 * Draws a start and a target from a list of articles without ever listing their pairs: a
 * theme of sixty articles has thousands, and a round needs one. The preferences are those of
 * `pickThemePair`: a pair not used in the session whose target was not a target yet, then any
 * pair not used, then any pair at all; every candidate of the first group that has any is
 * equally likely. The work grows with the articles and the used pairs, never their product.
 * `articles` are titles in the form `pairKey` compares them in, as a theme stores them.
 * Null with fewer than two articles.
 */
export function drawArticlePair(
  articles: readonly string[],
  used: readonly string[],
  rng: Rng,
): ArticlePair | null {
  const titles = [...new Set(articles)];
  const count = titles.length;
  if (count < 2) return null;
  const others = count - 1;
  const indexOf = new Map(titles.map((title, index) => [title, index]));
  // A pair as one number: its start, then its target counted among the other articles.
  const pairAt = (ordinal: number): ArticlePair => {
    const start = Math.floor(ordinal / others);
    const rest = ordinal % others;
    return { start: titles[start]!, target: titles[rest < start ? rest : rest + 1]! };
  };

  const usedTargets = new Set<number>();
  const usedPairs = new Set<number>();
  for (const key of used) {
    for (let at = key.indexOf(PAIR_ARROW); at !== -1; at = key.indexOf(PAIR_ARROW, at + 1)) {
      const target = indexOf.get(key.slice(at + 1));
      if (target === undefined) continue;
      usedTargets.add(target);
      const start = indexOf.get(key.slice(0, at));
      if (start !== undefined && start !== target)
        usedPairs.add(start * others + (target < start ? target : target - 1));
    }
  }

  // A target never used makes every pair that ends at it unused as well.
  const freshTargets = titles.flatMap((_, index) => (usedTargets.has(index) ? [] : [index]));
  if (freshTargets.length > 0) {
    const pick = Math.floor(rng() * freshTargets.length * others);
    const target = freshTargets[Math.floor(pick / others)]!;
    const rest = pick % others;
    return { start: titles[rest < target ? rest : rest + 1]!, target: titles[target]! };
  }
  const total = count * others;
  if (usedPairs.size >= total) return pairAt(Math.floor(rng() * total));
  // The n-th unused pair: step over each used one that comes before it.
  let ordinal = Math.floor(rng() * (total - usedPairs.size));
  for (const taken of [...usedPairs].sort((a, b) => a - b)) {
    if (taken > ordinal) break;
    ordinal++;
  }
  return pairAt(ordinal);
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
 * or has no pairs at all. A source that draws for itself is asked first; the difficulty then
 * only sets the round's rules and timer.
 */
export function pickThemePair(
  source: ThemeSource,
  themeId: string,
  difficulty: Difficulty,
  used: readonly string[],
  rng: Rng,
): ArticlePair | null {
  const drawn = source.draw?.(themeId, used, rng);
  if (drawn !== undefined) return drawn;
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
