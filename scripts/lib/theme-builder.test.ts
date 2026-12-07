import { describe, expect, it } from 'vitest';
import { difficultyBand } from '@wiki-sprint/shared';
import type { Difficulty } from '@wiki-sprint/shared';
import type { SeedInfo } from './pool-builder';
import { buildThemes } from './theme-builder';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'professional'];
const BAND_INBOUND = [5_000, 800, 120];
const TEXTS = {
  makanan: { name: 'Makanan & Minuman', description: 'Masakan dan minuman.' },
  sains: { name: 'Sains', description: 'Ilmu alam.' },
  kecil: { name: 'Kecil', description: 'Hanya artikel yang sulit dicapai.' },
};

function group(name: string, count: number, inboundOf: (i: number) => number): SeedInfo[] {
  return Array.from({ length: count }, (_, i) => ({
    title: `${name} ${i}`,
    group: name,
    inbound: inboundOf(i),
    links: [],
  }));
}

const byBand = (i: number) => (BAND_INBOUND[i % BAND_INBOUND.length] ?? 0) + i;
const SEEDS = [
  ...group('makanan', 24, byBand),
  ...group('sains', 18, byBand),
  ...group('kecil', 6, (i) => 100 + i),
];
const OPTS = { perDifficulty: 20, maxUsePerTitle: 3, minPairs: 8, seed: 7 };

describe('buildThemes', () => {
  it('gives each group a stable id, its name and description, and its articles', () => {
    const themes = buildThemes(SEEDS, TEXTS, OPTS);
    expect(themes.map((t) => t.id)).toEqual(['bawaan:makanan', 'bawaan:sains', 'bawaan:kecil']);
    expect(themes[0]).toMatchObject({
      name: 'Makanan & Minuman',
      description: 'Masakan dan minuman.',
    });
    expect(themes[0]!.articles).toEqual(SEEDS.slice(0, 24).map((s) => s.title));
  });

  it('keeps the start and the target of every pair inside the group', () => {
    for (const theme of buildThemes(SEEDS, TEXTS, OPTS)) {
      const pairs = DIFFICULTIES.flatMap((d) => theme.pairs[d]);
      expect(pairs.length).toBeGreaterThan(0);
      for (const pair of pairs) {
        expect(theme.articles).toContain(pair.start);
        expect(theme.articles).toContain(pair.target);
      }
    }
  });

  it('follows the rules of the general pools: band of the target, no direct link, use limit', () => {
    const linked = SEEDS.map((s) => (s.title === 'makanan 0' ? s : { ...s, links: ['Makanan 1'] }));
    const [makanan] = buildThemes(linked, TEXTS, { ...OPTS, perDifficulty: 1000 });
    for (const difficulty of DIFFICULTIES) {
      const uses = new Map<string, number>();
      for (const pair of makanan!.pairs[difficulty]) {
        expect(difficultyBand(pair.inbound)).toBe(
          difficulty === 'professional' ? 'hard' : difficulty,
        );
        for (const title of [pair.start, pair.target]) uses.set(title, (uses.get(title) ?? 0) + 1);
      }
      expect(Math.max(...uses.values())).toBeLessThanOrEqual(OPTS.maxUsePerTitle);
    }
    const toLinked = makanan!.pairs.medium.filter((p) => p.target === 'makanan 1');
    for (const pair of toLinked) expect(pair.start).toBe('makanan 0');
  });

  it('builds Professional inside the group, where the general pools would cross groups', () => {
    const [makanan] = buildThemes(SEEDS, TEXTS, OPTS);
    expect(makanan!.pairs.professional.length).toBeGreaterThanOrEqual(OPTS.minPairs);
  });

  it('leaves a difficulty with too few pairs empty and records what stands in for it', () => {
    const kecil = buildThemes(SEEDS, TEXTS, OPTS).find((t) => t.id === 'bawaan:kecil')!;
    expect(kecil.pairs.easy).toEqual([]);
    expect(kecil.pairs.medium).toEqual([]);
    expect(kecil.pairs.hard.length).toBeGreaterThanOrEqual(OPTS.minPairs);
    expect(kecil.fallbacks).toEqual({ easy: 'hard', medium: 'hard' });
  });

  it('is deterministic for a seed, and a group draws the same pairs whatever else is built', () => {
    expect(buildThemes(SEEDS, TEXTS, OPTS)).toEqual(buildThemes(SEEDS, TEXTS, OPTS));
    const alone = buildThemes(
      SEEDS.filter((s) => s.group === 'sains'),
      TEXTS,
      OPTS,
    );
    expect(alone).toEqual([buildThemes(SEEDS, TEXTS, OPTS)[1]]);
    expect(buildThemes(SEEDS, TEXTS, { ...OPTS, seed: 8 })).not.toEqual(
      buildThemes(SEEDS, TEXTS, OPTS),
    );
  });

  it('refuses a group without a theme name, and a group with no pairs at all', () => {
    expect(() => buildThemes(SEEDS, { makanan: TEXTS.makanan }, OPTS)).toThrow(/sains|kecil/);
    const lonely = group('kecil', 2, () => 10);
    expect(() => buildThemes(lonely, TEXTS, OPTS)).toThrow(/kecil/);
  });
});
