import { describe, expect, it, vi } from 'vitest';
import { normalizeTitle, pairKey, userThemeKey } from '@wiki-sprint/shared';
import type { ArticlePair, Difficulty } from '@wiki-sprint/shared';
import { MEMORY_DATABASE, openDatabase } from '../storage/database';
import type { Database } from '../storage/database';
import {
  builtinThemes,
  combinedThemes,
  drawArticlePair,
  pickThemePair,
  themeOffers,
} from './themes';
import type { ThemeSource } from './themes';
import { UserThemes, containsPattern } from './user-themes';

const ARTICLES = ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Teta'];
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'professional'];
const BUILTINS = builtinThemes([
  {
    id: 'bawaan:uji',
    name: 'Uji',
    description: 'Tema uji.',
    articles: ['Kopi', 'Teh'],
    pairs: {
      easy: [],
      medium: [{ start: 'Kopi', target: 'Teh', inbound: 1 }],
      hard: [],
      professional: [],
    },
    fallbacks: {},
  },
]);

function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function setUp(articles: string[] = ARTICLES): {
  db: Database;
  themes: UserThemes;
  source: ThemeSource;
  id: string;
} {
  const db = openDatabase(MEMORY_DATABASE);
  db.prepare(
    "INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES ('owner', 's', 'rani@example.com', 'Rani Wijaya', 1, 1)",
  ).run();
  let made = 0;
  const themes = new UserThemes(
    db,
    () => `00000000-0000-4000-8000-${String(made++).padStart(12, '0')}`,
  );
  const id = themes.create(
    'owner',
    { name: 'Huruf Yunani', description: 'Delapan huruf.', articles, icon: 'bintang' },
    10,
  )!;
  return { db, themes, source: combinedThemes(BUILTINS, themes.source()), id };
}

/** Draws `count` rounds one after the other, each knowing the pairs drawn before it. */
function drawRounds(
  source: ThemeSource,
  id: string,
  count: number,
  rng: () => number,
): ArticlePair[] {
  const used: string[] = [];
  const drawn: ArticlePair[] = [];
  for (let round = 0; round < count; round++) {
    const pair = pickThemePair(source, id, 'medium', used, rng)!;
    drawn.push(pair);
    used.push(pairKey(pair));
  }
  return drawn;
}

describe('themes made by people', () => {
  it('answers each id from the source its prefix names, and lists only the built-in themes', () => {
    const { source, id } = setUp();
    expect(id).toBe('u:00000000-0000-4000-8000-000000000000');
    expect(source.get(id)).toEqual({
      id,
      name: 'Huruf Yunani',
      description: 'Delapan huruf.',
      articles: ARTICLES,
    });
    expect(source.get('bawaan:uji')?.name).toBe('Uji');
    expect(source.pairs('bawaan:uji', 'medium')).toHaveLength(1);
    expect(source.list().map((theme) => theme.id)).toEqual(['bawaan:uji']);
    expect(themeOffers(source).map((offer) => offer.id)).toEqual(['bawaan:uji']);
    for (const unknown of ['u:tidak-ada', 'u:00000000-0000-4000-8000-999999999999', 'lain:x']) {
      expect(source.get(unknown)).toBeUndefined();
      expect(source.pairs(unknown, 'medium')).toEqual([]);
    }
  });

  it('keeps no prepared pairs: a draw comes from the articles, the same at every difficulty', () => {
    const { source, id } = setUp();
    for (const difficulty of DIFFICULTIES) {
      expect(source.pairs(id, difficulty)).toEqual([]);
      expect(pickThemePair(source, id, difficulty, [], lcg(3))).toEqual(
        pickThemePair(source, id, 'medium', [], lcg(3)),
      );
    }
    expect(source.draw!('bawaan:uji', [], lcg(3))).toBeUndefined();
    expect(pickThemePair(source, 'bawaan:uji', 'hard', [], lcg(3))).toEqual({
      start: 'Kopi',
      target: 'Teh',
    });
  });

  it('reads the theme once and does work in step with its size for a draw from the largest theme', () => {
    const titles = Array.from(
      { length: 60 },
      (_, index) => `${String(index).padStart(3, '0')}${'x'.repeat(252)}`,
    );
    const { db, source, id } = setUp(titles);
    const used = drawRounds(source, id, 200, lcg(11)).map(pairKey);
    const queries = vi.spyOn(db, 'prepare');
    const rng = vi.fn(lcg(12));
    const pair = pickThemePair(source, id, 'professional', used, rng)!;
    expect(queries).toHaveBeenCalledTimes(1);
    expect(rng).toHaveBeenCalledTimes(1);
    expect(titles).toContain(pair.start);
    expect(used).not.toContain(pairKey(pair));

    // Every look at the list of articles is counted: a few per article, not one per pair.
    let reads = 0;
    const counted = new Proxy(titles, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(drawArticlePair(counted, used, lcg(13))).not.toBeNull();
    expect(reads).toBeLessThanOrEqual(titles.length * 2);
  });

  describe('drawing from a list of articles', () => {
    const ABC = ['A', 'B', 'C'];
    /** Every answer the rng can lead to, by giving it each of `steps` evenly spread values. */
    const outcomes = (used: string[], steps: number): string[] =>
      Array.from({ length: steps }, (_, step) =>
        pairKey(drawArticlePair(ABC, used, () => (step + 0.5) / steps)!),
      );

    it('needs two different articles', () => {
      expect(drawArticlePair([], [], lcg(1))).toBeNull();
      expect(drawArticlePair(['A'], [], lcg(1))).toBeNull();
      expect(drawArticlePair(['A', 'A'], [], lcg(1))).toBeNull();
      expect(outcomes([], 6).sort()).toEqual(['A→B', 'A→C', 'B→A', 'B→C', 'C→A', 'C→B']);
    });

    it('prefers a pair whose target was not a target yet, each such pair as likely as another', () => {
      expect(outcomes(['A→B'], 4).sort()).toEqual(['A→C', 'B→A', 'B→C', 'C→A']);
      expect(outcomes(['A→B', 'B→C'], 2).sort()).toEqual(['B→A', 'C→A']);
      // A target used by a pair from outside the theme counts as used too.
      expect(outcomes(['Kopi→A', 'A→B'], 2).sort()).toEqual(['A→C', 'B→C']);
    });

    it('then takes any pair not used yet, each as likely as another', () => {
      const used = ['A→B', 'B→C', 'C→A'];
      expect(outcomes(used, 3).sort()).toEqual(['A→C', 'B→A', 'C→B']);
      expect(outcomes([...used, 'A→C', 'C→B'], 4)).toEqual(['B→A', 'B→A', 'B→A', 'B→A']);
    });

    it('starts over when every pair was used, and is not misled by pairs of other articles', () => {
      const all = ['A→B', 'A→C', 'B→A', 'B→C', 'C→A', 'C→B'];
      expect(outcomes(all, 6).sort()).toEqual(all);
      expect(outcomes([...all, ...all, 'Kopi→Teh', 'A→A', 'rusak'], 6).sort()).toEqual(all);
    });
  });

  it('draws a distinct start and target from the theme, and no target twice while one is fresh', () => {
    const { source, id } = setUp();
    const drawn = drawRounds(source, id, ARTICLES.length, lcg(7));
    for (const pair of drawn) {
      expect(ARTICLES).toContain(pair.start);
      expect(ARTICLES).toContain(pair.target);
      expect(normalizeTitle(pair.start)).not.toBe(normalizeTitle(pair.target));
    }
    expect(new Set(drawn.map((pair) => pair.target)).size).toBe(ARTICLES.length);
  });

  it('repeats no pair until every pair was drawn, then starts over inside the theme', () => {
    const { source, id } = setUp();
    const every = ARTICLES.length * (ARTICLES.length - 1);
    const drawn = drawRounds(source, id, every + 3, lcg(99));
    expect(new Set(drawn.slice(0, every).map(pairKey)).size).toBe(every);
    for (const pair of drawn.slice(every)) expect(ARTICLES).toContain(pair.target);
  });

  it('draws the same pairs again from the same random numbers', () => {
    const { source, id } = setUp();
    expect(drawRounds(source, id, 12, lcg(5))).toEqual(drawRounds(source, id, 12, lcg(5)));
    expect(drawRounds(source, id, 12, lcg(5))).not.toEqual(drawRounds(source, id, 12, lcg(6)));
  });

  it('reads the theme anew each time: an edit shows at once, a deleted theme is gone', () => {
    const { source, themes, id } = setUp();
    const fewer = ARTICLES.map((title) => `${title} baru`);
    themes.update(id, { name: 'Nama baru', description: '', articles: fewer, icon: 'roket' }, 20);
    expect(source.get(id)).toMatchObject({ name: 'Nama baru', articles: fewer });
    expect(pickThemePair(source, id, 'hard', [], lcg(1))!.start).toMatch(/ baru$/);
    themes.remove(id, 30);
    expect(source.get(id)).toBeUndefined();
    expect(source.pairs(id, 'medium')).toEqual([]);
    expect(pickThemePair(source, id, 'medium', [], lcg(1))).toBeNull();
  });

  it('keeps the icon its maker chose, and shows the default for one the table cannot name', () => {
    const { db, themes, id } = setUp();
    expect(themes.find(id, null)!.icon).toBe('bintang');
    expect(themes.list({ search: '', ownerId: null, viewerId: null, cursor: null }).themes).toEqual(
      [expect.objectContaining({ id, icon: 'bintang' })],
    );
    themes.update(
      id,
      { name: 'Huruf Yunani', description: '', articles: ARTICLES, icon: 'roket' },
      20,
    );
    expect(themes.find(id, null)!.icon).toBe('roket');
    db.prepare("UPDATE themes SET icon = 'tidak-ada'").run();
    expect(themes.find(id, null)!.icon).toBe('buku');
  });

  it('does not offer a theme whose stored articles fell below the minimum', () => {
    const { db, source, id } = setUp();
    db.prepare('UPDATE themes SET articles = ? WHERE id = ?').run(
      JSON.stringify(ARTICLES.slice(0, 7)),
      userThemeKey(id),
    );
    expect(source.get(id)).toBeUndefined();
    expect(pickThemePair(source, id, 'medium', [], lcg(1))).toBeNull();
  });

  it('turns a search text into a pattern that takes its own wildcards literally', () => {
    expect(containsPattern('100%_a\\b')).toBe('%100\\%\\_a\\\\b%');
  });
});
