import { describe, expect, it } from 'vitest';
import { difficultyBand } from '@wiki-sprint/shared';
import { buildPairs } from './pool-builder';
import type { SeedInfo } from './pool-builder';

const GROUPS = ['geografi', 'makanan', 'sains'];
const BAND_INBOUND = [5_000, 800, 120];

function makeSeeds(): SeedInfo[] {
  const seeds: SeedInfo[] = [
    { title: 'Alfa', group: 'geografi', inbound: 120, links: [] },
    { title: 'Target', group: 'makanan', inbound: 5_000, links: [] },
  ];
  for (let i = 0; seeds.length < 60; i++) {
    seeds.push({
      title: `Seed ${i}`,
      group: GROUPS[i % GROUPS.length] ?? 'geografi',
      inbound: (BAND_INBOUND[Math.floor(i / 3) % BAND_INBOUND.length] ?? 0) + i,
      links: [],
    });
  }
  return seeds;
}

const SEEDS = makeSeeds();
const OPTS = { perDifficulty: 10, maxUsePerTitle: 2, seed: 1 };

function seedsWhere(patch: Record<string, Partial<SeedInfo>>): SeedInfo[] {
  return SEEDS.map((s) => ({ ...s, ...patch[s.title] }));
}

function count(titles: string[]): Record<string, number> {
  const uses: Record<string, number> = {};
  for (const t of titles) uses[t] = (uses[t] ?? 0) + 1;
  return uses;
}

describe('buildPairs', () => {
  it('difficultyBand follows the spec thresholds', () => {
    expect([49, 50, 299, 300, 1999, 2000, 152_847].map(difficultyBand)).toEqual([
      null,
      'hard',
      'hard',
      'medium',
      'medium',
      'easy',
      'easy',
    ]);
  });

  it('never pairs a start that links straight to the target', () => {
    const pairs = buildPairs(seedsWhere({ Alfa: { links: ['Target'] } }), OPTS);
    expect(pairs.easy.some((p) => p.start === 'Alfa' && p.target === 'Target')).toBe(false);
  });

  it('only pairs a target with starts that do not link to it', () => {
    const patch: Record<string, Partial<SeedInfo>> = {};
    for (const s of SEEDS) if (s.title !== 'Alfa') patch[s.title] = { links: ['target'] };
    const toTarget = buildPairs(seedsWhere(patch), { ...OPTS, perDifficulty: 1000 }).easy.filter(
      (p) => p.target === 'Target',
    );
    expect(toTarget.length).toBeGreaterThan(0);
    for (const p of toTarget) expect(p.start).toBe('Alfa');
  });

  it('puts each target in the band of its inbound count', () => {
    const medium = buildPairs(SEEDS, OPTS).medium;
    expect(medium.length).toBe(OPTS.perDifficulty);
    for (const p of medium) {
      expect(p.inbound).toBeGreaterThanOrEqual(300);
      expect(p.inbound).toBeLessThanOrEqual(1999);
    }
  });

  it('Professional uses the Hard band and always crosses topic groups', () => {
    const professional = buildPairs(SEEDS, OPTS).professional;
    expect(professional.length).toBe(OPTS.perDifficulty);
    for (const p of professional) {
      expect(difficultyBand(p.inbound)).toBe('hard');
      expect(p.startGroup).not.toBe(p.targetGroup);
    }
  });

  it('uses no title more than maxUsePerTitle times per difficulty and is deterministic', () => {
    const a = buildPairs(SEEDS, OPTS);
    const b = buildPairs(SEEDS, OPTS);
    expect(a).toEqual(b);
    const uses = count(a.hard.map((p) => p.target));
    expect(Math.max(...Object.values(uses))).toBeLessThanOrEqual(OPTS.maxUsePerTitle);
    const allUses = count(a.hard.flatMap((p) => [p.start, p.target]));
    expect(Math.max(...Object.values(allUses))).toBeLessThanOrEqual(OPTS.maxUsePerTitle);
  });

  it('records the groups and the target inbound count on each pair', () => {
    const byTitle = new Map(SEEDS.map((s) => [s.title, s]));
    for (const p of buildPairs(SEEDS, OPTS).easy) {
      expect(p.startGroup).toBe(byTitle.get(p.start)?.group);
      expect(p.targetGroup).toBe(byTitle.get(p.target)?.group);
      expect(p.inbound).toBe(byTitle.get(p.target)?.inbound);
    }
  });
});
