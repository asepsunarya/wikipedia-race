import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { pairKey } from '@wiki-sprint/shared';
import type { ArticlePair, Difficulty, Rng } from '@wiki-sprint/shared';

const poolPairSchema = z.object({
  start: z.string().min(1),
  target: z.string().min(1),
  startGroup: z.string(),
  targetGroup: z.string(),
  inbound: z.number(),
});

const pairsSchema = z.array(poolPairSchema).min(1);

const poolsSchema = z.object({
  generatedAt: z.string(),
  pairs: z.object({
    easy: pairsSchema,
    medium: pairsSchema,
    hard: pairsSchema,
    professional: pairsSchema,
  }),
});

export type PoolPair = z.infer<typeof poolPairSchema>;
export type Pools = z.infer<typeof poolsSchema>;

export function loadPools(file: string): Pools {
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    throw new Error(`Pools file not found: ${file}. Run "npm run pools:build" to create it.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`Pools file ${file} is not valid JSON. Run "npm run pools:build" again.`);
  }
  const parsed = poolsSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `Pools file ${file} has the wrong shape (${parsed.error.message}). Run "npm run pools:build" again.`,
    );
  }
  return parsed.data;
}

export function pickPair(
  pools: Pools,
  difficulty: Difficulty,
  used: readonly string[],
  rng: Rng,
): ArticlePair {
  const all = pools.pairs[difficulty];
  const fresh = all.filter((p) => !used.includes(pairKey(p)));
  const candidates = fresh.length > 0 ? fresh : all;
  const chosen = candidates[Math.floor(rng() * candidates.length)];
  if (chosen === undefined) throw new RangeError(`No pairs for difficulty ${difficulty}`);
  return { start: chosen.start, target: chosen.target };
}
