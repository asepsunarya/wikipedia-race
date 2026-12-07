import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_PREFIX,
  THEME_ID_MAX_CHARS,
  difficultyBand,
  nearestDifficulty,
  pairKey,
  sameTitle,
} from '@wiki-sprint/shared';
import type { Difficulty } from '@wiki-sprint/shared';
import { loadConfig } from '../config';
import { loadThemes } from './themes';
import type { BuiltinTheme } from './themes';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'professional'];
const GROUPS = [
  'geografi',
  'tokoh',
  'makanan',
  'sains',
  'sejarah',
  'olahraga',
  'budaya',
  'teknologi',
  'alam',
];

type ThemesFile = { minPairs: number; themes: BuiltinTheme[] };
type SeedFile = { groups: Record<string, string[]> };

const file = loadConfig({}).themesFile;
const committed = JSON.parse(readFileSync(file, 'utf8')) as ThemesFile;
const seeds = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../data/seed-articles.json', import.meta.url)),
    'utf8',
  ),
) as SeedFile;

describe('committed themes.json', () => {
  it('loads, and holds one theme per seed group under a stable id', () => {
    const source = loadThemes(file);
    expect(source.list().map((t) => t.id)).toEqual(
      GROUPS.map((g) => `${BUILTIN_THEME_PREFIX}${g}`),
    );
    for (const theme of source.list()) {
      expect(theme.id.length).toBeLessThanOrEqual(THEME_ID_MAX_CHARS);
      expect(theme.name.trim()).not.toBe('');
      expect(theme.description).toMatch(/\.$/);
    }
    expect(source.get('bawaan:makanan')?.name).toBe('Makanan & Minuman');
  });

  it.each(committed.themes.map((theme) => [theme.id, theme] as const))(
    '%s keeps every pair inside its articles and its difficulty band',
    (id, theme) => {
      const group = id.slice(BUILTIN_THEME_PREFIX.length);
      // Nearly every article is a curated title of the group; a few are the title a redirect led to.
      const curated = theme.articles.filter((a) =>
        seeds.groups[group]!.some((s) => sameTitle(s, a)),
      );
      expect(curated.length).toBeGreaterThanOrEqual(theme.articles.length - 3);
      for (const difficulty of DIFFICULTIES) {
        const pairs = theme.pairs[difficulty];
        expect(new Set(pairs.map(pairKey)).size).toBe(pairs.length);
        for (const pair of pairs) {
          expect(theme.articles).toContain(pair.start);
          expect(theme.articles).toContain(pair.target);
          expect(sameTitle(pair.start, pair.target)).toBe(false);
          expect(difficultyBand(pair.inbound)).toBe(
            difficulty === 'professional' ? 'hard' : difficulty,
          );
        }
      }
    },
  );

  it.each(committed.themes.map((theme) => [theme.id, theme] as const))(
    '%s fills a difficulty with at least the minimum of pairs or records its fallback',
    (_id, theme) => {
      expect(committed.minPairs).toBe(8);
      for (const difficulty of DIFFICULTIES) {
        const count = theme.pairs[difficulty].length;
        if (count > 0) {
          expect(count).toBeGreaterThanOrEqual(committed.minPairs);
          expect(theme.fallbacks[difficulty]).toBeUndefined();
        } else {
          const standIn = nearestDifficulty(difficulty, (d) => theme.pairs[d].length > 0);
          expect(standIn).not.toBeNull();
          expect(theme.fallbacks[difficulty]).toBe(standIn);
        }
      }
    },
  );
});
