import { normalizeTitle, sameTitle } from '@wiki-sprint/shared';
import type { Article } from './api';
import { LINK_QUERY_TITLES } from './api';
import namespaces from './namespaces.json';
import { prepareArticle } from './prepare';

/** How long a hint may take to find; after that the player is told it failed and keeps the hint. */
export const HINT_TIMEOUT_MS = 8_000;
/** Links of an article that are asked about, from its top; a longer article is not read to the end. */
export const HINT_MAX_LINKS = 300;
/** Lookups remembered; the oldest goes first. */
const CACHE_ENTRIES = 50;
/** Articles one lookup may open to check that their link to the target can be followed. */
export const HINT_MAX_LOADS = 3;
/** Articles that link to the target and are tried as the step between a link and the target. */
export const HINT_MAX_BRIDGES = LINK_QUERY_TITLES;
/** Articles one lookup may open to check a way to the target through such a step. */
export const HINT_BRIDGE_MAX_LOADS = 4;
/** Questions about batches of links that are with the wiki at the same time. */
export const HINT_QUERIES_AT_ONCE = 3;

export type Hint = { kind: 'found'; title: string } | { kind: 'none' };

/** Asks which of `titles` link to `target`; rejects when it cannot tell, or when aborted. */
export type LinkingTo = (
  titles: readonly string[],
  target: string,
  signal: AbortSignal,
) => Promise<string[]>;

/** Asks which articles link to `target`, the oldest first; rejects like `LinkingTo`. */
export type LinkedFrom = (target: string, signal: AbortSignal) => Promise<string[]>;

/** Asks, for each of `titles` that links to any of `targets`, which ones; rejects like `LinkingTo`. */
export type LinksAmong = (
  titles: readonly string[],
  targets: readonly string[],
  signal: AbortSignal,
) => Promise<Map<string, string[]>>;

/** The links found for one article, and whether a search for more would find no other. */
type Found = { titles: string[]; complete: boolean };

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
 * the article links to it, or else the earliest link whose article links to the target, or else
 * a link whose article links to an article that links to the target: a bridge. Among those, the
 * link with the bridge fewest links name comes first, then the earliest. The article the player
 * just came from is only given when no other link qualifies.
 *
 * The wiki also counts links the reader strips, such as those in a navigation box. So each link
 * it names is opened with `load`, the way the reader would open it, and only given when the
 * next article on the way is among the links the player could follow there; the same goes for
 * the article in between and the target. At most `HINT_MAX_LOADS` articles are opened for a way
 * of two steps, and `HINT_BRIDGE_MAX_LOADS` more for a way of three.
 *
 * The articles in between are the first `HINT_MAX_BRIDGES` the wiki lists as linking to the
 * target. They are only asked for when no link leads to the target in two steps.
 *
 * Questions about batches of links go out `HINT_QUERIES_AT_ONCE` at a time, and articles are
 * opened side by side, but the answers are read in the order of the article: the same link is
 * given whichever answer arrives first.
 *
 * A link to an article the round forbids is never given, and neither is a link that leads to
 * the target only through one: a link or an article in between that turns out to redirect to a
 * forbidden article is passed over.
 *
 * The links that qualify are remembered per article and target, so asking again from the same
 * article costs no request. A lookup that fails or runs out of time rejects, and is not
 * remembered; the time covers the whole lookup.
 */
export function createHintFinder(deps: {
  linkingTo: LinkingTo;
  linkedFrom: LinkedFrom;
  linksAmong: LinksAmong;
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
  const cache = new Map<string, Found>();

  async function search(
    article: Article,
    target: string,
    previous: string | undefined,
    banned: readonly string[],
  ): Promise<Found> {
    const links = followableTitles(article, banned);
    const direct = links.find((title) => sameTitle(title, target));
    if (direct !== undefined) return { titles: [direct], complete: true };

    const abort = new AbortController();
    const expired = new Promise<never>((_, reject) => {
      abort.signal.addEventListener('abort', () => reject(new Error('Hint lookup timed out')));
    });
    const inTime = <T>(answer: Promise<T>): Promise<T> => Promise.race([answer, expired]);
    const timer = setTimeout(() => abort.abort(), timeoutMs);

    const isBanned = (title: string): boolean => banned.some((other) => sameTitle(other, title));
    /** The reader of `page` may be there and can follow a link to `onward`. */
    const leads = (page: Article, onward: string): boolean =>
      !isBanned(page.title) &&
      followableTitles(page, banned).some((title) => sameTitle(title, onward));

    const asked = links.slice(0, HINT_MAX_LINKS);
    const batches: string[][] = [];
    for (let from = 0; from < asked.length; from += LINK_QUERY_TITLES)
      batches.push(asked.slice(from, from + LINK_QUERY_TITLES));
    /** The answers about the next few batches, asked together, in the order of the article. */
    const askTogether = <T>(from: number, ask: (batch: string[]) => Promise<T>): Promise<T[]> =>
      inTime(Promise.all(batches.slice(from, from + HINT_QUERIES_AT_ONCE).map(ask)));

    /** Up to two links whose article links to the target: with two, one is not where the player came from. */
    async function twoSteps(): Promise<string[]> {
      const found: string[] = [];
      let loads = 0;
      const wanted = (): number => Math.min(2 - found.length, HINT_MAX_LOADS - loads);
      for (let from = 0; from < batches.length && wanted() > 0; from += HINT_QUERIES_AT_ONCE) {
        const linking = (
          await askTogether(from, (batch) => deps.linkingTo(batch, target, abort.signal))
        ).flat();
        for (let next = 0; next < linking.length && wanted() > 0;) {
          const opened = linking.slice(next, next + wanted());
          next += opened.length;
          loads += opened.length;
          const pages = await inTime(Promise.all(opened.map((title) => deps.load(title))));
          opened.forEach((title, index) => {
            if (leads(pages[index]!, target)) found.push(title);
          });
        }
      }
      return found;
    }

    /**
     * Links whose article links to an article that links to the target. One is enough, unless
     * it is where the player came from: then a second is looked for.
     */
    async function threeSteps(): Promise<string[]> {
      const bridges = (await inTime(deps.linkedFrom(target, abort.signal)))
        .filter((title) => !sameTitle(title, article.title) && !isBanned(title))
        .slice(0, HINT_MAX_BRIDGES);
      if (bridges.length === 0) return [];
      const found: string[] = [];
      const enough = (): boolean =>
        found.length >= 2 ||
        found.some((title) => previous === undefined || !sameTitle(title, previous));
      /** Whether the reader of a bridge can follow a link to the target, once it was opened. */
      const reaches = new Map<string, boolean>();
      let loadsLeft = HINT_BRIDGE_MAX_LOADS;
      const open = async (bridge: string): Promise<boolean> => {
        loadsLeft -= 1;
        const reached = leads(await deps.load(bridge), target);
        reaches.set(normalizeTitle(bridge), reached);
        return reached;
      };

      const wanted = (): boolean => !enough() && loadsLeft > 0;
      for (let from = 0; from < batches.length && wanted(); from += HINT_QUERIES_AT_ONCE) {
        const answers = await askTogether(from, (batch) =>
          deps.linksAmong(batch, bridges, abort.signal),
        );
        const linking = answers.flatMap((answer) => [...answer]);
        // A bridge that many of the links name is mostly one from a navigation box, which the
        // reader does not show: the bridges fewest links name are tried first.
        const namers = new Map<string, number>();
        for (const bridge of linking.flatMap(([, named]) => named))
          namers.set(normalizeTitle(bridge), (namers.get(normalizeTitle(bridge)) ?? 0) + 1);
        const rarest = (one: string, other: string): number =>
          namers.get(normalizeTitle(one))! - namers.get(normalizeTitle(other))!;
        const candidates = linking
          .map(([title, named]) => ({
            title,
            named: named
              .filter((bridge) => !sameTitle(bridge, title) && !isBanned(bridge))
              .sort(rarest),
          }))
          .filter(({ named }) => named.length > 0)
          .sort((one, other) => rarest(one.named[0]!, other.named[0]!));
        for (const { title, named } of candidates) {
          if (!wanted()) break;
          const known = (bridge: string): boolean | undefined =>
            reaches.get(normalizeTitle(bridge));
          const via = [
            ...named.filter((bridge) => known(bridge) === true),
            ...named.filter((bridge) => known(bridge) === undefined),
          ];
          const first = via[0];
          if (first === undefined) continue;
          // The link itself has to be opened, and so has its bridge unless one is known to lead on.
          if (loadsLeft < (known(first) === true ? 1 : 2)) continue;
          loadsLeft -= 1;
          const [page] = await inTime(
            Promise.all([deps.load(title), known(first) === undefined ? open(first) : null]),
          );
          if (isBanned(page.title)) continue;
          const shown = followableTitles(page, banned);
          for (const bridge of via) {
            if (!shown.some((onward) => sameTitle(onward, bridge))) continue;
            const reached = known(bridge) ?? (loadsLeft > 0 && (await inTime(open(bridge))));
            if (reached) {
              found.push(title);
              break;
            }
          }
        }
      }
      return found;
    }

    try {
      const near = await twoSteps();
      if (near.length > 0) return { titles: near, complete: true };
      const far = await threeSteps();
      return { titles: far, complete: far.length !== 1 };
    } finally {
      clearTimeout(timer);
      // Whatever is still on its way is no longer wanted: a request that failed must not leave
      // its siblings retrying with no deadline.
      expired.catch(() => undefined);
      abort.abort();
    }
  }

  return {
    async find(article, target, previous, banned = []) {
      const key = [article.title, target, ...banned].map(normalizeTitle).join('\n');
      const cameFrom = (title: string): boolean =>
        previous !== undefined && sameTitle(title, previous);
      let found = cache.get(key);
      // A search that stopped at its first link looks again when that link is now the way back.
      if (found === undefined || (!found.complete && found.titles.every(cameFrom))) {
        cache.delete(key);
        found = await search(article, target, previous, banned);
        if (cache.size >= CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
        cache.set(key, found);
      }
      const title = found.titles.find((onward) => !cameFrom(onward)) ?? found.titles[0];
      return title === undefined ? { kind: 'none' } : { kind: 'found', title };
    },
  };
}
