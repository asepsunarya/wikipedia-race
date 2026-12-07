import type { Difficulty } from './types.js';

/** Where the ids of the themes that ship with the game start; other sources use their own prefix. */
export const BUILTIN_THEME_PREFIX = 'bawaan:';
export const THEME_ID_MAX_CHARS = 64;

/** A set of articles a session can draw its random pairs from. */
export type Theme = {
  id: string;
  name: string;
  description: string;
  articles: readonly string[];
};

/** Finds a theme by its id; whatever keeps themes answers through this and nothing else. */
export type ThemeLookup = (id: string) => Theme | undefined;

/**
 * A theme as a chooser lists it: what it is called and how large it is, never its pairs.
 * `fallbacks` names each difficulty the theme has no pairs for and the one it draws from instead.
 */
export type ThemeInfo = {
  id: string;
  name: string;
  description: string;
  articleCount: number;
  fallbacks: Partial<Record<Difficulty, Difficulty>>;
};

const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'medium', 'hard', 'professional'];

/**
 * The difficulty a theme draws from when asked for `wanted`: that one if it has pairs, otherwise
 * the nearest that has, the easier one on a tie. Null when the theme has no pairs at all.
 */
export function nearestDifficulty(
  wanted: Difficulty,
  hasPairs: (difficulty: Difficulty) => boolean,
): Difficulty | null {
  const from = DIFFICULTY_ORDER.indexOf(wanted);
  const byDistance = DIFFICULTY_ORDER.map((difficulty, index) => ({
    difficulty,
    index,
    distance: Math.abs(index - from),
  })).sort((a, b) => a.distance - b.distance || a.index - b.index);
  return byDistance.find((candidate) => hasPairs(candidate.difficulty))?.difficulty ?? null;
}
