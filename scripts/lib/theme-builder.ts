import { BUILTIN_THEME_PREFIX, nearestDifficulty } from '@wiki-sprint/shared';
import type { Difficulty } from '@wiki-sprint/shared';
import { buildPairs } from './pool-builder.js';
import type { SeedInfo } from './pool-builder.js';
import type { ThemeText } from './seeds.js';

export type ThemePair = { start: string; target: string; inbound: number };

export type BuiltTheme = {
  id: string;
  name: string;
  description: string;
  articles: string[];
  pairs: Record<Difficulty, ThemePair[]>;
  /** Difficulties left empty for want of pairs, with the difficulty that stands in for each. */
  fallbacks: Partial<Record<Difficulty, Difficulty>>;
};

export type ThemeBuildOptions = {
  perDifficulty: number;
  maxUsePerTitle: number;
  /** A difficulty with fewer pairs than this is left empty and falls back. */
  minPairs: number;
  seed: number;
};

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'professional'];

/** FNV-1a: a group draws the same pairs whatever other groups exist or the order they come in. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const char of text) h = Math.imul(h ^ (char.codePointAt(0) ?? 0), 0x01000193);
  return h >>> 0;
}

function buildTheme(
  group: string,
  text: ThemeText,
  seeds: SeedInfo[],
  opts: ThemeBuildOptions,
): BuiltTheme {
  const built = buildPairs(seeds, {
    perDifficulty: opts.perDifficulty,
    maxUsePerTitle: opts.maxUsePerTitle,
    seed: (opts.seed ^ hash(group)) >>> 0,
    professionalCrossesGroups: false,
  });
  const pairs = {} as Record<Difficulty, ThemePair[]>;
  for (const difficulty of DIFFICULTIES) {
    const enough = built[difficulty].length >= opts.minPairs;
    pairs[difficulty] = enough
      ? built[difficulty].map(({ start, target, inbound }) => ({ start, target, inbound }))
      : [];
  }
  const fallbacks: Partial<Record<Difficulty, Difficulty>> = {};
  for (const difficulty of DIFFICULTIES) {
    if (pairs[difficulty].length > 0) continue;
    const standIn = nearestDifficulty(difficulty, (d) => pairs[d].length > 0);
    if (standIn === null) throw new Error(`Theme "${group}" has no pairs at any difficulty`);
    fallbacks[difficulty] = standIn;
  }
  return {
    id: `${BUILTIN_THEME_PREFIX}${group}`,
    name: text.name,
    description: text.description,
    articles: seeds.map((s) => s.title),
    pairs,
    fallbacks,
  };
}

/**
 * One theme per topic group, in the order the texts list them. Its pairs follow the rules of the
 * general pools, except that start and target both come from the group, so Professional is the
 * Hard band without the rule that the two cross groups.
 */
export function buildThemes(
  seeds: SeedInfo[],
  texts: Record<string, ThemeText>,
  opts: ThemeBuildOptions,
): BuiltTheme[] {
  const groups = new Set(seeds.map((s) => s.group));
  for (const group of groups)
    if (texts[group] === undefined) throw new Error(`Group "${group}" has no theme name`);
  return Object.entries(texts)
    .filter(([group]) => groups.has(group))
    .map(([group, text]) =>
      buildTheme(
        group,
        text,
        seeds.filter((s) => s.group === group),
        opts,
      ),
    );
}
