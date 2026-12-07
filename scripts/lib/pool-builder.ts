import { difficultyBand, sameTitle } from '@wiki-sprint/shared';
import type { Difficulty } from '@wiki-sprint/shared';
import type { PoolPair } from '../../packages/server/src/pools/pools.js';

export type SeedInfo = { title: string; group: string; inbound: number; links: string[] };

export type BuildOptions = {
  perDifficulty: number;
  maxUsePerTitle: number;
  seed: number;
  /** Seeds of one topic group, as a theme has, cannot cross groups; the general pools must. */
  professionalCrossesGroups?: boolean;
};

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'professional'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

function candidates(
  seeds: SeedInfo[],
  difficulty: Difficulty,
  crossGroups: boolean,
): [SeedInfo, SeedInfo][] {
  const band = difficulty === 'professional' ? 'hard' : difficulty;
  const out: [SeedInfo, SeedInfo][] = [];
  for (const target of seeds) {
    if (difficultyBand(target.inbound) !== band) continue;
    for (const start of seeds) {
      if (sameTitle(start.title, target.title)) continue;
      if (start.links.some((link) => sameTitle(link, target.title))) continue;
      if (crossGroups && difficulty === 'professional' && start.group === target.group) continue;
      out.push([start, target]);
    }
  }
  return out;
}

export function buildPairs(seeds: SeedInfo[], opts: BuildOptions): Record<Difficulty, PoolPair[]> {
  const rng = mulberry32(opts.seed);
  const crossGroups = opts.professionalCrossesGroups ?? true;
  const result = {} as Record<Difficulty, PoolPair[]>;
  for (const difficulty of DIFFICULTIES) {
    const uses = new Map<string, number>();
    const usedUp = (title: string) => (uses.get(title) ?? 0) >= opts.maxUsePerTitle;
    const pairs: PoolPair[] = [];
    for (const [start, target] of shuffle(candidates(seeds, difficulty, crossGroups), rng)) {
      if (pairs.length >= opts.perDifficulty) break;
      if (usedUp(start.title) || usedUp(target.title)) continue;
      uses.set(start.title, (uses.get(start.title) ?? 0) + 1);
      uses.set(target.title, (uses.get(target.title) ?? 0) + 1);
      pairs.push({
        start: start.title,
        target: target.title,
        startGroup: start.group,
        targetGroup: target.group,
        inbound: target.inbound,
      });
    }
    result[difficulty] = pairs;
  }
  return result;
}
