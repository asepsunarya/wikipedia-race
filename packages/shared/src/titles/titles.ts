const WIKI_PATH = '/wiki/';
const ARTICLE_BASE_URL = 'https://id.wikipedia.org/wiki/';

export function normalizeTitle(raw: string): string {
  const withoutFragment = raw.split('#')[0] ?? '';
  const tidy = withoutFragment.replaceAll('_', ' ').replace(/\s+/g, ' ').trim();
  const [first = '', ...rest] = tidy;
  return first.toLocaleUpperCase('id') + rest.join('');
}

export function sameTitle(a: string, b: string): boolean {
  return normalizeTitle(a) === normalizeTitle(b);
}

export function titleFromHref(href: string): string | null {
  if (!href.startsWith(WIKI_PATH)) return null;
  const encoded = href.slice(WIKI_PATH.length).split('#')[0]?.split('?')[0] ?? '';
  let decoded: string;
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  const title = normalizeTitle(decoded);
  return title === '' ? null : title;
}

export function isArticleTitle(title: string, namespaces: readonly string[]): boolean {
  const colon = title.indexOf(':');
  if (colon === -1) return true;
  const prefix = normalizeTitle(title.slice(0, colon)).toLocaleLowerCase('id');
  return !namespaces.some((ns) => normalizeTitle(ns).toLocaleLowerCase('id') === prefix);
}

/** Never throws: a lone surrogate, which `encodeURIComponent` refuses, becomes U+FFFD. */
export function articleUrl(title: string): string {
  const wellFormed = title.replace(/\p{Cs}/gu, '\uFFFD');
  return ARTICLE_BASE_URL + encodeURIComponent(wellFormed.replaceAll(' ', '_'));
}
