import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { difficultyBand, sameTitle } from '@wiki-sprint/shared';
import type { Difficulty } from '@wiki-sprint/shared';
import { buildPairs } from './lib/pool-builder.js';
import type { SeedInfo } from './lib/pool-builder.js';
import { createWikiClient, TITLES_PER_QUERY } from './lib/wiki-client.js';

const SEED_FILE = fileURLToPath(new URL('../data/seed-articles.json', import.meta.url));
const CACHE_DIR = fileURLToPath(new URL('../data/.cache/', import.meta.url));
const POOLS_FILE = fileURLToPath(new URL('../packages/server/data/pools.json', import.meta.url));
const API_CONTACT = process.env.API_CONTACT ?? 'https://booster.id';
const BUILD_OPTIONS = { perDifficulty: 200, maxUsePerTitle: 5, seed: 20261206 };
const MIN_PAIRS = 30;

type SeedFile = { groups: Record<string, string[]> };
type Seed = { title: string; group: string };

const wiki = createWikiClient({
  contact: API_CONTACT,
  cacheDir: CACHE_DIR,
  log: (message) => console.warn(message),
});

async function readSeeds(): Promise<Seed[]> {
  const file = JSON.parse(await readFile(SEED_FILE, 'utf8')) as SeedFile;
  const seeds: Seed[] = [];
  for (const [group, titles] of Object.entries(file.groups)) {
    for (const title of titles) {
      const twin = seeds.find((s) => sameTitle(s.title, title));
      if (twin) console.warn(`Skipped "${title}" (${group}): already listed in ${twin.group}`);
      else seeds.push({ title, group });
    }
  }
  return seeds;
}

async function validSeeds(seeds: Seed[]): Promise<Seed[]> {
  const valid: Seed[] = [];
  for (let i = 0; i < seeds.length; i += TITLES_PER_QUERY) {
    const batch = seeds.slice(i, i + TITLES_PER_QUERY);
    const checks = await wiki.checkTitles(batch.map((s) => s.title));
    for (const seed of batch) {
      const check = checks.get(seed.title);
      if (!check) console.warn(`Dropped "${seed.title}": no such article`);
      else if (check.disambiguation) console.warn(`Dropped "${seed.title}": disambiguation page`);
      else {
        if (check.title !== seed.title)
          console.warn(`"${seed.title}" is not canonical, using "${check.title}"`);
        if (valid.some((s) => s.title === check.title))
          console.warn(`Dropped "${seed.title}": same article as "${check.title}"`);
        else valid.push({ title: check.title, group: seed.group });
      }
    }
  }
  return valid;
}

async function collectInfo(seeds: Seed[]): Promise<SeedInfo[]> {
  const infos: SeedInfo[] = [];
  for (const [i, seed] of seeds.entries()) {
    const inbound = await wiki.inboundCount(seed.title);
    const links = await wiki.outgoingLinks(seed.title);
    infos.push({ ...seed, inbound, links });
    console.log(`[${i + 1}/${seeds.length}] ${seed.title}: ${inbound} inbound`);
  }
  return infos;
}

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
  const seeds = await validSeeds(await readSeeds());
  const infos = await collectInfo(seeds);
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
