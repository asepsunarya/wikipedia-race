import { normalizeTitle, sameTitle } from '@wiki-sprint/shared';
import type { Article } from './api';
import { LINK_QUERY_TITLES } from './api';
import namespaces from './namespaces.json';
import { prepareArticle } from './prepare';

/** How long a hint may take to find; after that the player is told it failed and keeps the hint. */
export const HINT_TIMEOUT_MS = 3_000;
/** Links of an article that are asked about, from its top; a longer article is not read to the end. */
export const HINT_MAX_LINKS = 300;
/** Lookups remembered; the oldest goes first. */
const CACHE_ENTRIES = 50;
/** Articles one lookup may open to check that their link to the target can be followed. */
export const HINT_MAX_LOADS = 3;

export type Hint = { kind: 'found'; title: string } | { kind: 'none' };

/** Asks which of `titles` link to `target`; rejects when it cannot tell, or when aborted. */
export type LinkingTo = (
  titles: readonly string[],
  target: string,
  signal: AbortSignal,
) => Promise<string[]>;

/**
 * The titles a reader of this article can follow, in the order they appear, each once. They are
 * read from the article as it is rendered, so a link the reader does not show is never here,
 * and neither is a link to one of the `banned` articles.
 */
export function followableTitles(article: Article, banned: readonly string[] = []): string[] {
  const html = prepareArticle(article.html, article.title, namespaces, {
    titles: banned,
    label: '',
  });
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const seen = new Set<string>();
  const titles: string[] = [];
  for (const link of body.querySelectorAll('[data-wiki-title]')) {
    const title = link.getAttribute('data-wiki-title') ?? '';
    const key = normalizeTitle(title);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    titles.push(title);
  }
  return titles;
}

/**
 * Finds one link in the open article that leads closer to the target: the target itself when
 * the article links to it, or else the earliest link whose article links to the target. The
 * article the player just came from is only given when no other link qualifies.
 *
 * The wiki also counts links the reader strips, such as those in a navigation box. So each link
 * it names is opened with `load`, the way the reader would open it, and only given when the
 * target is among the links the player could follow there; at most `HINT_MAX_LOADS` are opened.
 *
 * A link to an article the round forbids is never given, and neither is a link that leads to
 * the target only through one: a link that turns out to redirect to a forbidden article is
 * passed over.
 *
 * The first two links that qualify are remembered per article and target, so asking again from
 * the same article costs no request. A lookup that fails or runs out of time rejects, and is
 * not remembered.
 */
export function createHintFinder(deps: {
  linkingTo: LinkingTo;
  load: (title: string) => Promise<Article>;
  timeoutMs?: number;
}): {
  find(
    article: Article,
    target: string,
    previous: string | undefined,
    banned?: readonly string[],
  ): Promise<Hint>;
} {
  const timeoutMs = deps.timeoutMs ?? HINT_TIMEOUT_MS;
  const cache = new Map<string, string[]>();

  /** Up to two links that lead on, earliest first: with two, one is not where the player came from. */
  async function candidates(
    links: string[],
    target: string,
    banned: readonly string[],
  ): Promise<string[]> {
    const direct = links.find((title) => sameTitle(title, target));
    if (direct !== undefined) return [direct];
    const found: string[] = [];
    let loads = 0;
    const abort = new AbortController();
    const expired = new Promise<never>((_, reject) => {
      abort.signal.addEventListener('abort', () => reject(new Error('Hint lookup timed out')));
    });
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      const asked = links.slice(0, HINT_MAX_LINKS);
      const wanted = (): boolean => found.length < 2 && loads < HINT_MAX_LOADS;
      for (let from = 0; from < asked.length && wanted(); from += LINK_QUERY_TITLES) {
        const batch = asked.slice(from, from + LINK_QUERY_TITLES);
        const linking = await Promise.race([deps.linkingTo(batch, target, abort.signal), expired]);
        for (const title of linking) {
          if (!wanted()) break;
          loads += 1;
          const page = await Promise.race([deps.load(title), expired]);
          if (banned.some((title) => sameTitle(title, page.title))) continue;
          if (followableTitles(page, banned).some((onward) => sameTitle(onward, target)))
            found.push(title);
        }
      }
    } finally {
      clearTimeout(timer);
    }
    return found;
  }

  return {
    async find(article, target, previous, banned = []) {
      const key = [article.title, target, ...banned].map(normalizeTitle).join('\n');
      let found = cache.get(key);
      if (found === undefined) {
        found = await candidates(followableTitles(article, banned), target, banned);
        if (cache.size >= CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
        cache.set(key, found);
      }
      const onward = found.find((title) => previous === undefined || !sameTitle(title, previous));
      const title = onward ?? found[0];
      return title === undefined ? { kind: 'none' } : { kind: 'found', title };
    },
  };
}
