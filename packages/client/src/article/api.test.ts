import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ArticleError,
  START_JITTER_MAX_MS,
  START_JITTER_MIN_PLAYERS,
  fetchArticle,
  linkingTo,
  searchTitles,
  startJitterMs,
  type ApiDeps,
} from './api';

const json = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
const deps = (fetchImpl: typeof fetch): ApiDeps => ({
  apiContact: 'https://booster.id',
  fetchImpl,
  sleep: async () => {},
});
const mockFetch = (impl: () => Promise<Response>) => vi.fn<typeof fetch>(impl);

describe('fetchArticle', () => {
  it('asks id.wikipedia.org for the parsed article and identifies itself', async () => {
    const fetchImpl = mockFetch(async () =>
      json({ parse: { title: 'Apa Itu?', displaytitle: '<i>Apa Itu?</i>', text: '<p>x</p>' } }),
    );
    const article = await fetchArticle('apa_Itu?', { apiContact: 'https://booster.id', fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0]!;
    const parsed = new URL(url as string);
    expect(parsed.origin + parsed.pathname).toBe('https://id.wikipedia.org/w/api.php');
    expect(Object.fromEntries(parsed.searchParams)).toMatchObject({
      action: 'parse',
      page: 'apa_Itu?',
      prop: 'text|displaytitle',
      redirects: '1',
      maxage: '3600',
      smaxage: '3600',
      format: 'json',
      formatversion: '2',
      origin: '*',
    });
    expect(new Headers(init!.headers).get('Api-User-Agent')).toBe(
      'WikiSprint/1.0 (https://booster.id)',
    );
    expect(article).toEqual({ title: 'Apa Itu?', displayTitle: 'Apa Itu?', html: '<p>x</p>' });
  });

  it('reports a missing article without retrying', async () => {
    const fetchImpl = mockFetch(async () => json({ error: { code: 'missingtitle' } }));
    await expect(fetchArticle('Tidak Ada', deps(fetchImpl))).rejects.toMatchObject({
      kind: 'missing',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports an answer without article text as bad-response', async () => {
    const fetchImpl = mockFetch(async () => json({ unexpected: true }));
    await expect(fetchArticle('Beta', deps(fetchImpl))).rejects.toMatchObject({
      kind: 'bad-response',
    });
  });

  it('reports a non-JSON success body as bad-response', async () => {
    const fetchImpl = mockFetch(async () => new Response('<html>', { status: 200 }));
    await expect(fetchArticle('Beta', deps(fetchImpl))).rejects.toBeInstanceOf(ArticleError);
    await expect(fetchArticle('Beta', deps(fetchImpl))).rejects.toMatchObject({
      kind: 'bad-response',
    });
  });

  it('reports other HTTP failures as bad-response without retrying', async () => {
    const fetchImpl = mockFetch(async () => new Response('nope', { status: 500 }));
    await expect(fetchArticle('Beta', deps(fetchImpl))).rejects.toMatchObject({
      kind: 'bad-response',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries a plain-text 429 after 1 s, 2 s and 4 s, then gives up', async () => {
    const sleeps: number[] = [];
    const fetchImpl = mockFetch(
      async () => new Response('You are making too many requests', { status: 429 }),
    );
    await expect(
      fetchArticle('Beta', { ...deps(fetchImpl), sleep: async (ms) => void sleeps.push(ms) }),
    ).rejects.toMatchObject({ kind: 'rate-limited' });
    expect(sleeps).toEqual([1000, 2000, 4000]);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('honours Retry-After, retries network errors, and recovers', async () => {
    const sleeps: number[] = [];
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('slow down', { status: 429, headers: { 'Retry-After': '7' } }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        json({ parse: { title: 'Beta', displaytitle: 'Beta', text: '<p>b</p>' } }),
      );
    const article = await fetchArticle('Beta', {
      ...deps(fetchImpl),
      sleep: async (ms) => void sleeps.push(ms),
    });
    expect(article.title).toBe('Beta');
    expect(sleeps).toEqual([7000, 1000]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('gives up at once when Retry-After asks for more than 10 s', async () => {
    const sleeps: number[] = [];
    const fetchImpl = mockFetch(
      async () => new Response('slow down', { status: 429, headers: { 'Retry-After': '3600' } }),
    );
    await expect(
      fetchArticle('Beta', { ...deps(fetchImpl), sleep: async (ms) => void sleeps.push(ms) }),
    ).rejects.toMatchObject({ kind: 'rate-limited' });
    expect(sleeps).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('waits for a Retry-After of exactly 10 s', async () => {
    const sleeps: number[] = [];
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '10' } }))
      .mockResolvedValueOnce(json({ parse: { title: 'Beta', displaytitle: 'Beta', text: '' } }));
    await fetchArticle('Beta', { ...deps(fetchImpl), sleep: async (ms) => void sleeps.push(ms) });
    expect(sleeps).toEqual([10000]);
  });

  it('reports a persistent network error as network', async () => {
    const fetchImpl = mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchArticle('Beta', deps(fetchImpl))).rejects.toMatchObject({ kind: 'network' });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('does not retry an aborted request', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = mockFetch(async () => {
      throw new DOMException('Aborted', 'AbortError');
    });
    await expect(
      fetchArticle('Beta', { ...deps(fetchImpl), signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('passes the abort signal to fetch', async () => {
    const controller = new AbortController();
    const fetchImpl = mockFetch(async () =>
      json({ parse: { title: 'Beta', displaytitle: 'Beta', text: '' } }),
    );
    await fetchArticle('Beta', { ...deps(fetchImpl), signal: controller.signal });
    expect(fetchImpl.mock.calls[0]![1]!.signal).toBe(controller.signal);
  });
});

describe('searchTitles', () => {
  it('returns article titles and skips empty queries', async () => {
    const fetchImpl = mockFetch(async () =>
      json({
        query: {
          prefixsearch: [
            { ns: 0, title: 'Nasi goreng' },
            { ns: 0, title: 'Nasi goreng Jawa' },
          ],
        },
      }),
    );
    expect(await searchTitles('nasi gor', deps(fetchImpl))).toEqual([
      'Nasi goreng',
      'Nasi goreng Jawa',
    ]);
    expect(
      Object.fromEntries(new URL(fetchImpl.mock.calls[0]![0] as string).searchParams),
    ).toMatchObject({
      action: 'query',
      list: 'prefixsearch',
      pssearch: 'nasi gor',
      psnamespace: '0',
      pslimit: '8',
      origin: '*',
    });
    expect(await searchTitles('  ', deps(fetchImpl))).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('returns no suggestions when the answer has none', async () => {
    const fetchImpl = mockFetch(async () => json({ query: {} }));
    expect(await searchTitles('zzz', deps(fetchImpl))).toEqual([]);
  });
});

describe('linkingTo', () => {
  it('asks which of the titles link to the target, in one query', async () => {
    const fetchImpl = mockFetch(async () =>
      json({
        query: {
          pages: [
            { title: 'Beta' },
            { title: 'Gama', links: [{ ns: 0, title: 'Zeta' }] },
            { title: 'Tidak Ada', missing: true },
          ],
        },
      }),
    );
    expect(await linkingTo(['Beta', 'Gama', 'Tidak Ada'], 'Zeta', deps(fetchImpl))).toEqual([
      'Gama',
    ]);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(Object.fromEntries(new URL(url as string).searchParams)).toMatchObject({
      action: 'query',
      prop: 'links',
      titles: 'Beta|Gama|Tidak Ada',
      pltitles: 'Zeta',
      pllimit: 'max',
      redirects: '1',
      origin: '*',
    });
    expect(new Headers(init!.headers).get('Api-User-Agent')).toBe(
      'WikiSprint/1.0 (https://booster.id)',
    );
  });

  it('answers with the titles as they were asked, through normalisation and redirects', async () => {
    const fetchImpl = mockFetch(async () =>
      json({
        query: {
          normalized: [{ from: 'beta_lama', to: 'Beta lama' }],
          redirects: [{ from: 'Beta lama', to: 'Beta' }],
          pages: [
            { title: 'Beta', links: [{ ns: 0, title: 'Zeta' }] },
            { title: 'Gama', links: [{ ns: 0, title: 'Zeta' }] },
            { title: 'Delta' },
          ],
        },
      }),
    );
    expect(await linkingTo(['Delta', 'Gama', 'beta_lama'], 'Zeta', deps(fetchImpl))).toEqual([
      'Gama',
      'beta_lama',
    ]);
  });

  it('asks nothing for no titles, and reports an API error', async () => {
    const fetchImpl = mockFetch(async () => json({ error: { code: 'toomanyvalues' } }));
    expect(await linkingTo([], 'Zeta', deps(fetchImpl))).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(linkingTo(['Beta'], 'Zeta', deps(fetchImpl))).rejects.toMatchObject({
      kind: 'bad-response',
    });
  });
});

describe('retrying in a crowd', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const article = () =>
    json({ parse: { title: 'Beta', displaytitle: 'Beta', text: '<p>Beta</p>' } });

  it('spreads the backoff by up to its own length, a different wait for each device', async () => {
    const sleeps: number[] = [];
    const fetchImpl = mockFetch(async () => new Response('slow down', { status: 429 }));
    await expect(
      fetchArticle('Beta', {
        ...deps(fetchImpl),
        sleep: async (ms) => void sleeps.push(ms),
        random: () => 0.5,
      }),
    ).rejects.toBeInstanceOf(ArticleError);
    expect(sleeps).toEqual([1500, 3000, 6000]);
  });

  it('never waits less than Retry-After asks, and adds up to a second to it', async () => {
    const sleeps: number[] = [];
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '4' } }))
      .mockResolvedValueOnce(article());
    await fetchArticle('Beta', {
      ...deps(fetchImpl),
      sleep: async (ms) => void sleeps.push(ms),
      random: () => 0.25,
    });
    expect(sleeps).toEqual([4250]);
  });

  it('waits on the real clock: Retry-After first, then the jittered backoff', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '2' } }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(article());
    const loaded = fetchArticle('Beta', {
      apiContact: 'https://booster.id',
      fetchImpl,
      random: () => 0.5,
    });
    await vi.advanceTimersByTimeAsync(2_499);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    // The network error takes the first backoff: 1 s and half as much again.
    await vi.advanceTimersByTimeAsync(1_499);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    await expect(loaded).resolves.toMatchObject({ title: 'Beta' });
  });

  it('starts at once in a room of up to twenty, and at a random moment in a larger one', () => {
    expect(startJitterMs(8, () => 0.9)).toBe(0);
    expect(startJitterMs(START_JITTER_MIN_PLAYERS, () => 0.9)).toBe(0);
    expect(startJitterMs(START_JITTER_MIN_PLAYERS + 1, () => 0.5)).toBe(START_JITTER_MAX_MS / 2);
    expect(startJitterMs(100, () => 0)).toBe(0);
    expect(startJitterMs(100, () => 0.999)).toBeLessThan(START_JITTER_MAX_MS);
  });
});
