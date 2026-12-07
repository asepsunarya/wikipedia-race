import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const API_URL = 'https://id.wikipedia.org/w/api.php';
const MIN_INTERVAL_MS = 2_000;
const FIRST_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 300_000;
const MAX_RETRIES = 8;
export const TITLES_PER_QUERY = 50;

type Params = Record<string, string>;

export type FetchResponse = {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
};
export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<FetchResponse>;

export type WikiClientOptions = {
  contact: string;
  cacheDir: string;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (message: string) => void;
};

export type TitleCheck = { title: string; disambiguation: boolean } | null;

export type WikiClient = {
  checkTitles(titles: string[]): Promise<Map<string, TitleCheck>>;
  inboundCount(title: string): Promise<number>;
  outgoingLinks(title: string): Promise<string[]>;
};

type QueryPage = {
  title: string;
  missing?: boolean;
  invalid?: boolean;
  pageprops?: { disambiguation?: string };
};
type QueryResponse = {
  error?: { code: string; info: string };
  continue?: Params;
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: QueryPage[];
    searchinfo?: { totalhits: number };
  };
};

function retryAfterMs(header: string | null): number | null {
  if (header === null || !/^\d+$/.test(header.trim())) return null;
  return Number(header.trim()) * 1000;
}

export function createWikiClient(opts: WikiClientOptions): WikiClient {
  const doFetch: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init));
  const sleep = opts.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const log = opts.log ?? (() => {});
  const headers = { 'User-Agent': `WikiSprint-pools/1.0 (${opts.contact})` };
  let lastRequestAt = -Infinity;

  async function politeFetch(url: string): Promise<string> {
    let backoff = FIRST_BACKOFF_MS;
    for (let attempt = 0; ; attempt++) {
      const wait = lastRequestAt + MIN_INTERVAL_MS - now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = now();
      const res = await doFetch(url, { headers });
      if (res.status === 200) return res.text();
      if (res.status !== 429) throw new Error(`Wikipedia answered HTTP ${res.status} for ${url}`);
      if (attempt >= MAX_RETRIES) throw new Error(`Wikipedia kept answering HTTP 429 for ${url}`);
      const retryAfter = retryAfterMs(res.headers.get('retry-after'));
      const delay = retryAfter ?? backoff;
      if (retryAfter === null) backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      log(`HTTP 429, waiting ${Math.round(delay / 1000)} s (retry ${attempt + 1}/${MAX_RETRIES})`);
      await sleep(delay);
    }
  }

  async function query(params: Params): Promise<QueryResponse> {
    const search = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      ...params,
    });
    const url = `${API_URL}?${search.toString()}`;
    const file = join(opts.cacheDir, `${createHash('sha256').update(url).digest('hex')}.json`);
    let body: string;
    try {
      body = await readFile(file, 'utf8');
    } catch {
      body = await politeFetch(url);
      const parsed = JSON.parse(body) as QueryResponse;
      if (parsed.error)
        throw new Error(`Wikipedia API error ${parsed.error.code}: ${parsed.error.info}`);
      await mkdir(opts.cacheDir, { recursive: true });
      await writeFile(file, body);
    }
    return JSON.parse(body) as QueryResponse;
  }

  return {
    async checkTitles(titles) {
      if (titles.length > TITLES_PER_QUERY)
        throw new RangeError(`At most ${TITLES_PER_QUERY} titles per query`);
      const data = await query({
        titles: titles.join('|'),
        redirects: '1',
        prop: 'pageprops',
        ppprop: 'disambiguation',
      });
      const follow = (list: { from: string; to: string }[] | undefined, title: string) =>
        list?.find((r) => r.from === title)?.to ?? title;
      const pages = new Map((data.query?.pages ?? []).map((p) => [p.title, p]));
      const result = new Map<string, TitleCheck>();
      for (const input of titles) {
        const title = follow(data.query?.redirects, follow(data.query?.normalized, input));
        const page = pages.get(title);
        result.set(
          input,
          page === undefined || page.missing || page.invalid
            ? null
            : { title: page.title, disambiguation: page.pageprops?.disambiguation !== undefined },
        );
      }
      return result;
    },

    async inboundCount(title) {
      const data = await query({
        list: 'search',
        srsearch: `linksto:"${title}"`,
        srnamespace: '0',
        srinfo: 'totalhits',
        srprop: '',
        srlimit: '1',
      });
      const hits = data.query?.searchinfo?.totalhits;
      if (hits === undefined) throw new Error(`No search total for "${title}"`);
      return hits;
    },

    async outgoingLinks(title) {
      const links: string[] = [];
      let next: Params = {};
      for (;;) {
        const data = await query({
          generator: 'links',
          titles: title,
          gplnamespace: '0',
          gpllimit: 'max',
          redirects: '1',
          ...next,
        });
        for (const page of data.query?.pages ?? []) if (!page.missing) links.push(page.title);
        if (data.continue === undefined) return [...new Set(links)];
        next = data.continue;
      }
    },
  };
}
