import type { BrowserContext, Route } from '@playwright/test';
import { LINKS, canonicalTitle, parseResponse } from '../fixtures/wiki';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'api-user-agent',
  'access-control-allow-methods': 'GET',
};

// A 1×1 transparent PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

function isLocal(url: URL): boolean {
  return url.hostname === '127.0.0.1';
}

/** A title as the API reads it: underscores are spaces, outer spaces do not count. */
function spaced(title: string): string {
  return title.replace(/_/g, ' ').trim();
}

function searchAnswer(prefix: string): unknown {
  const wanted = prefix.trim().toLowerCase();
  const hits = Object.keys(LINKS)
    .filter((title) => title.toLowerCase().startsWith(wanted))
    .map((title, index) => ({ ns: 0, title, pageid: index + 1 }));
  return { batchcomplete: true, query: { prefixsearch: hits } };
}

/** `prop=links` with `pltitles`: each asked page, with those of the targets it links to among its links. */
function linksAnswer(titles: string, targets: string[]): unknown {
  const asked = titles.split('|').map(spaced);
  const redirects = asked.flatMap((from) => {
    const to = canonicalTitle(from);
    return to === null || to === from ? [] : [{ from, to }];
  });
  const pages = [...new Set(asked.map((title) => canonicalTitle(title) ?? title))].map((title) => {
    if (!(title in LINKS)) return { ns: 0, title, missing: true };
    const links = targets.filter((target) => LINKS[title]!.includes(target));
    return links.length === 0
      ? { ns: 0, title }
      : { ns: 0, title, links: links.map((link) => ({ ns: 0, title: link })) };
  });
  return { batchcomplete: true, query: { redirects, pages } };
}

/** `prop=linkshere`: the target, with the articles of the graph that link to it. */
function linksHereAnswer(target: string): unknown {
  if (!(target in LINKS))
    return { batchcomplete: true, query: { pages: [{ ns: 0, title: target, missing: true }] } };
  const linkshere = Object.keys(LINKS)
    .filter((title) => LINKS[title]!.includes(target))
    .map((title, index) => ({ pageid: index + 1, ns: 0, title }));
  return {
    batchcomplete: true,
    query: {
      pages: [
        linkshere.length === 0 ? { ns: 0, title: target } : { ns: 0, title: target, linkshere },
      ],
    },
  };
}

/**
 * Serves the mock article graph in place of the Indonesian Wikipedia API and
 * blocks every other request that leaves the test server.
 * `failOnce` titles answer with HTTP 503 the first time they are parsed in this
 * context, however the client spells the title (spaces or underscores);
 * `onBlocked` hears the URL of every request that was blocked.
 */
export async function mockWikipedia(
  context: BrowserContext,
  opts: { failOnce?: string[]; onBlocked?: (url: string) => void } = {},
): Promise<void> {
  const failing = new Set((opts.failOnce ?? []).map(spaced));

  await context.route(
    (url) => !isLocal(url),
    (route) => {
      opts.onBlocked?.(route.request().url());
      return route.abort('blockedbyclient');
    },
  );

  await context.route('https://*.wikimedia.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }),
  );

  await context.route('https://id.wikipedia.org/**', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const params = new URL(route.request().url()).searchParams;
    if (params.get('action') === 'parse') {
      // The client asks for a cacheable answer, so a reload is served from the browser cache.
      if (params.get('maxage') === null || params.get('smaxage') === null) {
        await route.fulfill({
          status: 400,
          headers: CORS_HEADERS,
          json: { error: { code: 'badvalue' } },
        });
        return;
      }
      const page = params.get('page') ?? '';
      if (failing.delete(spaced(page))) {
        await route.fulfill({ status: 503, headers: CORS_HEADERS, body: 'Service Unavailable' });
        return;
      }
      await route.fulfill({ status: 200, headers: CORS_HEADERS, json: parseResponse(page) });
      return;
    }
    if (params.get('list') === 'prefixsearch') {
      const answer = searchAnswer(params.get('pssearch') ?? '');
      await route.fulfill({ status: 200, headers: CORS_HEADERS, json: answer });
      return;
    }
    if (params.get('prop') === 'links') {
      const targets = (params.get('pltitles') ?? '').split('|').map(spaced);
      const answer = linksAnswer(params.get('titles') ?? '', targets);
      await route.fulfill({ status: 200, headers: CORS_HEADERS, json: answer });
      return;
    }
    if (params.get('prop') === 'linkshere') {
      const answer = linksHereAnswer(spaced(params.get('titles') ?? ''));
      await route.fulfill({ status: 200, headers: CORS_HEADERS, json: answer });
      return;
    }
    await route.fulfill({
      status: 400,
      headers: CORS_HEADERS,
      json: { error: { code: 'badvalue' } },
    });
  });
}
