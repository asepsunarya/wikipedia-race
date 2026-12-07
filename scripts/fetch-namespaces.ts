import { writeFile } from 'node:fs/promises';

const API_URL = 'https://id.wikipedia.org/w/api.php';
const CONTACT = process.env['API_CONTACT'] ?? 'https://booster.id';
const OUTPUT = new URL('../packages/client/src/article/namespaces.json', import.meta.url);
/** The same list for the server, which checks the titles of themes people make. */
const SHARED_OUTPUT = new URL('../packages/shared/src/titles/namespaces.ts', import.meta.url);
const SHARED_HEADER = `/**
 * The namespace names and aliases of the Indonesian Wikipedia, the main namespace left out.
 * Written by \`scripts/fetch-namespaces.ts\` together with the client's \`namespaces.json\`, which
 * holds the same list; do not edit either by hand.
 */
export const NON_ARTICLE_NAMESPACES: readonly string[] = `;

type Namespace = { id: number; name: string; canonical?: string };
type SiteInfo = {
  query?: {
    namespaces?: Record<string, Namespace>;
    namespacealiases?: { id: number; alias: string }[];
  };
};

const params = new URLSearchParams({
  action: 'query',
  meta: 'siteinfo',
  siprop: 'namespaces|namespacealiases',
  format: 'json',
  formatversion: '2',
});

const res = await fetch(`${API_URL}?${params.toString()}`, {
  headers: { 'User-Agent': `WikiSprint-namespaces/1.0 (${CONTACT})` },
});
if (!res.ok) throw new Error(`Wikipedia answered HTTP ${res.status}`);
const { query } = (await res.json()) as SiteInfo;
if (!query?.namespaces || !query.namespacealiases) throw new Error('Unexpected siteinfo response');

const names = new Set<string>();
for (const ns of Object.values(query.namespaces)) {
  if (ns.id === 0) continue;
  for (const name of [ns.name, ns.canonical]) if (name) names.add(name);
}
for (const alias of query.namespacealiases)
  if (alias.id !== 0 && alias.alias) names.add(alias.alias);

const sorted = [...names].sort((a, b) => a.localeCompare(b, 'id'));
await writeFile(OUTPUT, `${JSON.stringify(sorted, null, 2)}\n`);
await writeFile(SHARED_OUTPUT, `${SHARED_HEADER}${JSON.stringify(sorted, null, 2)};\n`);
console.log(`Wrote ${sorted.length} namespace names`);
