import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { difficultyBand } from '@wiki-sprint/shared';
import type { Difficulty } from '@wiki-sprint/shared';
import { buildPairs } from './lib/pool-builder.js';
import type { SeedInfo } from './lib/pool-builder.js';
import { collectInfo, readSeedFile, seedsOf, validSeeds } from './lib/seeds.js';
import { createWikiClient } from './lib/wiki-client.js';

const SEED_FILE = fileURLToPath(new URL('../data/seed-articles.json', import.meta.url));
const CACHE_DIR = fileURLToPath(new URL('../data/.cache/', import.meta.url));
const POOLS_FILE = fileURLToPath(new URL('../packages/server/data/pools.json', import.meta.url));
const API_CONTACT = process.env.API_CONTACT ?? 'https://booster.id';
const BUILD_OPTIONS = { perDifficulty: 200, maxUsePerTitle: 5, seed: 20261206 };
const MIN_PAIRS = 30;

const wiki = createWikiClient({
  contact: API_CONTACT,
  cacheDir: CACHE_DIR,
  log: (message) => console.warn(message),
});

function bandSummary(infos: SeedInfo[]): string {
  const counts: Record<string, number> = { easy: 0, medium: 0, hard: 0, none: 0 };
  for (const info of infos) {
    const band = difficultyBand(info.inbound) ?? 'none';
    counts[band] = (counts[band] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([band, n]) => `${band} ${n}`)
    .join(', ');
}

async function main(): Promise<void> {
  const seeds = await validSeeds(wiki, seedsOf(await readSeedFile(SEED_FILE)));
  const infos = await collectInfo(wiki, seeds);
  console.log(`Valid seeds: ${infos.length}. Targets per band: ${bandSummary(infos)}`);
  const pairs = buildPairs(infos, BUILD_OPTIONS);
  const short: Difficulty[] = [];
  for (const [difficulty, list] of Object.entries(pairs) as [Difficulty, unknown[]][]) {
    console.log(`Pairs ${difficulty}: ${list.length}`);
    if (list.length < MIN_PAIRS) short.push(difficulty);
  }
  if (short.length > 0) {
    console.error(`Fewer than ${MIN_PAIRS} pairs for ${short.join(', ')}; pools.json not written`);
    process.exitCode = 1;
    return;
  }
  const pools = { generatedAt: new Date().toISOString(), pairs };
  await writeFile(POOLS_FILE, `${JSON.stringify(pools, null, 2)}\n`);
  console.log(`Wrote ${POOLS_FILE}`);
}

await main();
