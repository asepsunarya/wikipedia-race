import { isArticleTitle, sameTitle, titleFromHref } from '@wiki-sprint/shared';

export type LinkKind =
  { kind: 'article'; title: string } | { kind: 'anchor'; fragment: string } | { kind: 'off' };

const OFF: LinkKind = { kind: 'off' };
const OFF_CLASSES = ['new', 'external', 'extiw', 'mw-selflink', 'mw-file-description', 'image'];

function fragmentOf(href: string): string | null {
  const hash = href.indexOf('#');
  if (hash === -1) return null;
  const raw = href.slice(hash + 1);
  try {
    return decodeURIComponent(raw) || null;
  } catch {
    return raw || null;
  }
}

export function classifyLink(
  link: { href: string | null; className: string },
  currentTitle: string,
  namespaces: readonly string[],
): LinkKind {
  const { href } = link;
  if (href === null) return OFF;
  const classes = link.className.split(/\s+/);
  if (classes.some((c) => OFF_CLASSES.includes(c))) return OFF;

  const fragment = fragmentOf(href);
  if (href.startsWith('#')) return fragment === null ? OFF : { kind: 'anchor', fragment };

  const title = titleFromHref(href);
  if (title === null || !isArticleTitle(title, namespaces)) return OFF;
  if (sameTitle(title, currentTitle)) {
    return fragment === null ? OFF : { kind: 'anchor', fragment };
  }
  return { kind: 'article', title };
}
