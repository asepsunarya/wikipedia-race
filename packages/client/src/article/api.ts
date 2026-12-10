const API_URL = 'https://id.wikipedia.org/w/api.php';
const RETRY_DELAYS_MS = [1000, 2000, 4000];
const SEARCH_LIMIT = '8';
const MAX_RETRY_AFTER_MS = 10_000;
/** A wait asked for by Retry-After is stretched by up to this much, so a room does not return as one. */
const RETRY_AFTER_JITTER_MS = 1_000;
/** Above this many players a room spreads its first load of a round's start article. */
export const START_JITTER_MIN_PLAYERS = 20;
/** The longest a browser in such a room waits before that first load; the intro lasts longer. */
export const START_JITTER_MAX_MS = 3_000;

/**
 * How long this browser waits before it loads the start article of a round: nothing in a room
 * of up to 20, a random moment in a larger one, where everyone asking Wikipedia for the same
 * article at once, often from one office address, is what gets a room throttled.
 */
export function startJitterMs(players: number, random: () => number): number {
  return players > START_JITTER_MIN_PLAYERS ? Math.floor(random() * START_JITTER_MAX_MS) : 0;
}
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
  /**
   * Spreads the waits between attempts: each backoff lasts between once and twice its length,
   * and a Retry-After up to a second longer. Without it the waits are exact.
   */
  random?: () => number;
  signal?: AbortSignal;
};

type TitleMapping = { from: string; to: string };

type ApiAnswer = {
  error?: { code?: string };
  continue?: Record<string, string>;
  parse?: { title?: string; displaytitle?: string; text?: string };
  query?: {
    prefixsearch?: { ns: number; title: string }[];
    normalized?: TitleMapping[];
    redirects?: TitleMapping[];
    pages?: { title: string; links?: { title: string }[]; linkshere?: { title: string }[] }[];
  };
};

/** Titles one `prop=links` query may name; the API takes no more from an ordinary client. */
export const LINK_QUERY_TITLES = 50;
/** Further parts of a cut-off `prop=links` answer that are read; what lies beyond is left out. */
const LINK_QUERY_CONTINUES = 1;

function aborted(): DOMException {
  return new DOMException('Aborted', 'AbortError');
}

/** Waits `ms`, or rejects as an abort the moment `signal` aborts; no timer outlives either. */
function wait(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted) return Promise.reject(aborted());
  return new Promise<void>((resolve, reject) => {
    const stop = (): void => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** `waiting`, unless `signal` aborts first: then it rejects as an abort. */
function unlessAborted(waiting: Promise<void>, signal: AbortSignal | undefined): Promise<void> {
  if (signal === undefined) return waiting;
  if (signal.aborted) return Promise.reject(aborted());
  return new Promise<void>((resolve, reject) => {
    const stop = (): void => reject(aborted());
    signal.addEventListener('abort', stop, { once: true });
    waiting.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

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
  const { signal } = deps;
  const injected = deps.sleep;
  // A wait between attempts ends the moment the caller aborts, so no retry follows an abort.
  const sleep =
    injected === undefined
      ? (ms: number) => wait(ms, signal)
      : (ms: number) => unlessAborted(injected(ms), signal);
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
      const res = await doFetch(url, { headers, signal });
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
    const jitter = deps.random?.() ?? 0;
    if (retryAfter !== null) await sleep(retryAfter + Math.floor(jitter * RETRY_AFTER_JITTER_MS));
    else {
      const backoff = RETRY_DELAYS_MS[backoffStep++]!;
      await sleep(backoff + Math.floor(jitter * backoff));
    }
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

/** The spelling an answer uses for each title that was asked, after normalisation and redirects. */
function answeredTitle(query: NonNullable<ApiAnswer['query']>): (title: string) => string {
  const normalized = new Map((query.normalized ?? []).map(({ from, to }) => [from, to]));
  const redirects = new Map((query.redirects ?? []).map(({ from, to }) => [from, to]));
  return (title) => {
    const named = normalized.get(title) ?? title;
    return redirects.get(named) ?? named;
  };
}

/**
 * Which of `titles` are articles that link to `target`, in the order given. A title that is a
 * redirect counts as the article it leads to. At most `LINK_QUERY_TITLES` titles per call.
 */
export async function linkingTo(
  titles: readonly string[],
  target: string,
  deps: ApiDeps,
): Promise<string[]> {
  if (titles.length === 0) return [];
  const answer = await callApi(
    {
      action: 'query',
      prop: 'links',
      titles: titles.join('|'),
      pltitles: target,
      pllimit: 'max',
      redirects: '1',
    },
    deps,
  );
  if (answer.error) throw new ArticleError('bad-response', answer.error.code);
  const query = answer.query ?? {};
  const answered = answeredTitle(query);
  const linking = new Set(
    (query.pages ?? []).filter((page) => (page.links ?? []).length > 0).map((page) => page.title),
  );
  return titles.filter((title) => linking.has(answered(title)));
}

/**
 * For each of `titles` that links to any of `targets`: the targets it links to. The titles come
 * in the order given, spelled as they were asked; one that is a redirect counts as the article
 * it leads to. At most `LINK_QUERY_TITLES` titles and as many targets per call. An answer too
 * long for one request is read one part further; links beyond that are left out.
 */
export async function linksAmong(
  titles: readonly string[],
  targets: readonly string[],
  deps: ApiDeps,
): Promise<Map<string, string[]>> {
  const linking = new Map<string, string[]>();
  if (titles.length === 0 || targets.length === 0) return linking;
  const params = {
    action: 'query',
    prop: 'links',
    titles: titles.join('|'),
    pltitles: targets.join('|'),
    pllimit: 'max',
    redirects: '1',
  };
  const linked = new Map<string, string[]>();
  let answered = (title: string): string => title;
  let more: Record<string, string> | undefined = {};
  for (let part = 0; more !== undefined && part <= LINK_QUERY_CONTINUES; part++) {
    const answer = await callApi({ ...params, ...more }, deps);
    if (answer.error) throw new ArticleError('bad-response', answer.error.code);
    const query = answer.query ?? {};
    if (part === 0) answered = answeredTitle(query);
    for (const page of query.pages ?? []) {
      const links = (page.links ?? []).map((link) => link.title);
      if (links.length > 0) linked.set(page.title, [...(linked.get(page.title) ?? []), ...links]);
    }
    more = answer.continue;
  }
  for (const title of titles) {
    const links = linked.get(answered(title));
    if (links !== undefined) linking.set(title, links);
  }
  return linking;
}

/**
 * The articles that link to `target`, redirects left out, oldest page first: as many as one
 * request lists. A much-linked target has more; the oldest are the general articles.
 */
export async function linkedFrom(target: string, deps: ApiDeps): Promise<string[]> {
  const answer = await callApi(
    {
      action: 'query',
      prop: 'linkshere',
      titles: target,
      lhprop: 'title',
      lhnamespace: '0',
      lhshow: '!redirect',
      lhlimit: 'max',
    },
    deps,
  );
  if (answer.error) throw new ArticleError('bad-response', answer.error.code);
  return (answer.query?.pages ?? []).flatMap((page) =>
    (page.linkshere ?? []).map((link) => link.title),
  );
}
