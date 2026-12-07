import { readFile } from 'node:fs/promises';
import { sameTitle } from '@wiki-sprint/shared';
import type { SeedInfo } from './pool-builder.js';
import { TITLES_PER_QUERY } from './wiki-client.js';
import type { WikiClient } from './wiki-client.js';

export type ThemeText = { name: string; description: string };
export type SeedFile = { groups: Record<string, string[]>; themes?: Record<string, ThemeText> };
export type Seed = { title: string; group: string };

export async function readSeedFile(file: string): Promise<SeedFile> {
  return JSON.parse(await readFile(file, 'utf8')) as SeedFile;
}

/** Every curated title once, in the first group that lists it. */
export function seedsOf(file: SeedFile): Seed[] {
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

export async function validSeeds(wiki: WikiClient, seeds: Seed[]): Promise<Seed[]> {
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

export async function collectInfo(wiki: WikiClient, seeds: Seed[]): Promise<SeedInfo[]> {
  const infos: SeedInfo[] = [];
  for (const [i, seed] of seeds.entries()) {
    const inbound = await wiki.inboundCount(seed.title);
    const links = await wiki.outgoingLinks(seed.title);
    infos.push({ ...seed, inbound, links });
    console.log(`[${i + 1}/${seeds.length}] ${seed.title}: ${inbound} inbound`);
  }
  return infos;
}
