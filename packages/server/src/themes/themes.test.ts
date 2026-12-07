import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pairKey } from '@wiki-sprint/shared';
import type { ArticlePair, Difficulty } from '@wiki-sprint/shared';
import { seqRng } from '@wiki-sprint/shared/testkit';
import { builtinThemes, loadThemes, pickThemePair, themeOffers } from './themes';
import type { BuiltinTheme } from './themes';

const pair = (start: string, target: string) => ({ start, target, inbound: 400 });

function theme(id: string, pairs: Partial<BuiltinTheme['pairs']>): BuiltinTheme {
  return {
    id,
    name: `Tema ${id}`,
    description: 'Tema uji.',
    articles: ['Alfa', 'Beta', 'Gama', 'Delta'],
    pairs: { easy: [], medium: [], hard: [], professional: [], ...pairs },
    fallbacks: {},
  };
}

const HURUF = theme('uji:huruf', {
  medium: [pair('Alfa', 'Beta'), pair('Gama', 'Beta'), pair('Alfa', 'Delta')],
  professional: [pair('Delta', 'Gama')],
});
const LAIN = theme('uji:lain', { medium: [pair('Kopi', 'Teh')], easy: [pair('Teh', 'Kopi')] });
const SOURCE = builtinThemes([HURUF, LAIN]);

function draw(difficulty: Difficulty, used: string[] = [], rng = seqRng([0])): ArticlePair | null {
  return pickThemePair(SOURCE, HURUF.id, difficulty, used, rng);
}

describe('themes', () => {
  it('finds a theme by id and lists the themes in their order', () => {
    expect(SOURCE.get('uji:huruf')?.name).toBe('Tema uji:huruf');
    expect(SOURCE.get('uji:tidak-ada')).toBeUndefined();
    expect(SOURCE.list().map((t) => t.id)).toEqual(['uji:huruf', 'uji:lain']);
    expect(SOURCE.pairs('uji:tidak-ada', 'medium')).toEqual([]);
  });

  it('offers themes by name, size and difficulty fallbacks, without pairs', () => {
    expect(themeOffers(SOURCE)).toEqual([
      {
        id: 'uji:huruf',
        name: 'Tema uji:huruf',
        description: 'Tema uji.',
        articleCount: 4,
        fallbacks: { easy: 'medium', hard: 'medium' },
      },
      {
        id: 'uji:lain',
        name: 'Tema uji:lain',
        description: 'Tema uji.',
        articleCount: 4,
        fallbacks: { hard: 'medium', professional: 'medium' },
      },
    ]);
  });

  it('draws from the pairs of the round difficulty, using the rng', () => {
    expect(draw('medium')).toEqual({ start: 'Alfa', target: 'Beta' });
    expect(draw('medium', [], seqRng([0.99]))).toEqual({ start: 'Alfa', target: 'Delta' });
    expect(draw('professional')).toEqual({ start: 'Delta', target: 'Gama' });
  });

  it('falls back to the nearest difficulty of the same theme that has pairs', () => {
    // Easy and Hard have none: both sit next to Medium, and Hard prefers it over Professional.
    expect(draw('easy')).toEqual({ start: 'Alfa', target: 'Beta' });
    expect(draw('hard')).toEqual({ start: 'Alfa', target: 'Beta' });
    const onlyEasy = builtinThemes([theme('uji:mudah', { easy: [pair('Alfa', 'Gama')] }), LAIN]);
    expect(pickThemePair(onlyEasy, 'uji:mudah', 'professional', [], seqRng())).toEqual({
      start: 'Alfa',
      target: 'Gama',
    });
  });

  it('never draws from another theme: an unknown or empty theme gives nothing', () => {
    expect(pickThemePair(SOURCE, 'uji:tidak-ada', 'medium', [], seqRng())).toBeNull();
    const empty = builtinThemes([theme('uji:kosong', {}), LAIN]);
    expect(pickThemePair(empty, 'uji:kosong', 'medium', [], seqRng())).toBeNull();
  });

  it('avoids used pairs, then used targets, and starts over when the theme is exhausted', () => {
    const used: string[] = [];
    const drawn: ArticlePair[] = [];
    for (let i = 0; i < 3; i++) {
      const next = draw('medium', used)!;
      drawn.push(next);
      used.push(pairKey(next));
    }
    // After Alfa → Beta the other pair to Beta waits until the fresh target Delta has been used.
    expect(drawn).toEqual([
      { start: 'Alfa', target: 'Beta' },
      { start: 'Alfa', target: 'Delta' },
      { start: 'Gama', target: 'Beta' },
    ]);
    expect(draw('medium', used)).toEqual({ start: 'Alfa', target: 'Beta' });
  });

  it('counts a pair or target used by an earlier round of any kind', () => {
    expect(draw('medium', [pairKey({ start: 'Zeta', target: 'beta' })])).toEqual({
      start: 'Alfa',
      target: 'Delta',
    });
  });

  it('loadThemes reads the fixture and explains a missing or malformed file', () => {
    const fixture = loadThemes('e2e/fixtures/themes.e2e.json');
    expect(fixture.list().map((t) => t.id)).toEqual(['bawaan:uji-akhir', 'bawaan:uji-awal']);
    expect(() => loadThemes('tidak-ada.json')).toThrow(/themes:build|tidak-ada\.json/);
    const dir = mkdtempSync(join(tmpdir(), 'themes-'));
    try {
      const file = join(dir, 'bad.json');
      writeFileSync(file, JSON.stringify({ generatedAt: 'x', minPairs: 8, themes: [{ id: 'a' }] }));
      expect(() => loadThemes(file)).toThrow(/bad\.json/);
      writeFileSync(
        file,
        JSON.stringify({ generatedAt: 'x', minPairs: 8, themes: [theme('uji:kosong', {})] }),
      );
      expect(() => loadThemes(file)).toThrow(/bad\.json/);
      writeFileSync(file, '{ not json');
      expect(() => loadThemes(file)).toThrow(/bad\.json/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
