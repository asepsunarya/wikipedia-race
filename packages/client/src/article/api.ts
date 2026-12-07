const API_URL = 'https://id.wikipedia.org/w/api.php';
const RETRY_DELAYS_MS = [1000, 2000, 4000];
const SEARCH_LIMIT = '8';
const MAX_RETRY_AFTER_MS = 10_000;
/** Seconds the browser and Wikipedia's caches may keep a parsed article; a reload reads it there. */
const ARTICLE_CACHE_SEC = '3600';

export type Article = { title: string; displayTitle: string; html: string };

export class ArticleError extends Error {
  readonly kind: 'missing' | 'rate-limited' | 'network' | 'bad-response';

  constructor(kind: ArticleError['kind'], message?: string) {
    super(message ?? kind);
    this.name = 'ArticleError';
    this.kind = kind;
  }
}

export type ApiDeps = {
  apiContact: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
};

type ApiAnswer = {
  error?: { code?: string };
  parse?: { title?: string; displaytitle?: string; text?: string };
  query?: { prefixsearch?: { ns: number; title: string }[] };
};

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function retryAfterMs(header: string | null): number | null {
  if (header === null || !/^\d+$/.test(header.trim())) return null;
  return Number(header.trim()) * 1000;
}

function stripTags(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

async function callApi(params: Record<string, string>, deps: ApiDeps): Promise<ApiAnswer> {
  const doFetch = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  const sleep = deps.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const search = new URLSearchParams({
    ...params,
    format: 'json',
    formatversion: '2',
    origin: '*',
  });
  const url = `${API_URL}?${search.toString()}`;
  const headers = { 'Api-User-Agent': `WikiSprint/1.0 (${deps.apiContact})` };

  let backoffStep = 0;
  for (let attempt = 0; ; attempt++) {
    let failure: ArticleError;
    let retryAfter: number | null = null;
    try {
      const res = await doFetch(url, { headers, signal: deps.signal });
      if (res.status === 429) {
        failure = new ArticleError('rate-limited');
        retryAfter = retryAfterMs(res.headers.get('Retry-After'));
      } else if (!res.ok) {
        throw new ArticleError('bad-response', `HTTP ${res.status}`);
      } else {
        try {
          return (await res.json()) as ApiAnswer;
        } catch {
          throw new ArticleError('bad-response', 'Answer is not JSON');
        }
      }
    } catch (error) {
      if (error instanceof ArticleError) throw error;
      if (isAbort(error)) throw error;
      failure = new ArticleError('network');
    }

    if (attempt >= RETRY_DELAYS_MS.length) throw failure;
    if (retryAfter !== null && retryAfter > MAX_RETRY_AFTER_MS) throw failure;
    await sleep(retryAfter ?? RETRY_DELAYS_MS[backoffStep++]!);
  }
}

export async function fetchArticle(title: string, deps: ApiDeps): Promise<Article> {
  const answer = await callApi(
    {
      action: 'parse',
      page: title,
      prop: 'text|displaytitle',
      redirects: '1',
      maxage: ARTICLE_CACHE_SEC,
      smaxage: ARTICLE_CACHE_SEC,
    },
    deps,
  );
  const code = answer.error?.code;
  if (code === 'missingtitle' || code === 'invalidtitle') throw new ArticleError('missing');
  const { parse } = answer;
  if (typeof parse?.title !== 'string' || typeof parse.text !== 'string') {
    throw new ArticleError('bad-response', code);
  }
  return {
    title: parse.title,
    displayTitle: stripTags(parse.displaytitle ?? parse.title),
    html: parse.text,
  };
}

export async function searchTitles(query: string, deps: ApiDeps): Promise<string[]> {
  const trimmed = query.trim();
  if (trimmed === '') return [];
  const answer = await callApi(
    {
      action: 'query',
      list: 'prefixsearch',
      pssearch: trimmed,
      psnamespace: '0',
      pslimit: SEARCH_LIMIT,
    },
    deps,
  );
  if (answer.error) throw new ArticleError('bad-response', answer.error.code);
  return (answer.query?.prefixsearch ?? []).filter((hit) => hit.ns === 0).map((hit) => hit.title);
}
