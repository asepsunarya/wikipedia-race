import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { collectInfo, readSeedFile, seedsOf, validSeeds } from './lib/seeds.js';
import { buildThemes } from './lib/theme-builder.js';
import { createWikiClient } from './lib/wiki-client.js';

const SEED_FILE = fileURLToPath(new URL('../data/seed-articles.json', import.meta.url));
const CACHE_DIR = fileURLToPath(new URL('../data/.cache/', import.meta.url));
const THEMES_FILE = fileURLToPath(new URL('../packages/server/data/themes.json', import.meta.url));
const API_CONTACT = process.env.API_CONTACT ?? 'https://booster.id';
const BUILD_OPTIONS = { perDifficulty: 60, maxUsePerTitle: 5, minPairs: 8, seed: 20261207 };

/** With WIKI_OFFLINE set the build reads the cache only and fails on anything not in it. */
const offlineFetch = (url: string): never => {
  throw new Error(`Not in the cache, and WIKI_OFFLINE is set: ${url}`);
};

const wiki = createWikiClient({
  contact: API_CONTACT,
  cacheDir: CACHE_DIR,
  log: (message) => console.warn(message),
  ...(process.env.WIKI_OFFLINE ? { fetch: offlineFetch } : {}),
});

async function main(): Promise<void> {
  const file = await readSeedFile(SEED_FILE);
  const infos = await collectInfo(wiki, await validSeeds(wiki, seedsOf(file)));
  const themes = buildThemes(infos, file.themes ?? {}, BUILD_OPTIONS);
  for (const theme of themes) {
    const counts = Object.entries(theme.pairs).map(([difficulty, pairs]) => {
      const standIn = theme.fallbacks[difficulty as keyof typeof theme.fallbacks];
      return `${difficulty} ${pairs.length}${standIn === undefined ? '' : ` (uses ${standIn})`}`;
    });
    console.log(`${theme.id}: ${theme.articles.length} articles; ${counts.join(', ')}`);
  }
  const output = {
    generatedAt: new Date().toISOString(),
    minPairs: BUILD_OPTIONS.minPairs,
    themes,
  };
  await writeFile(THEMES_FILE, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Wrote ${THEMES_FILE}`);
}

await main();
