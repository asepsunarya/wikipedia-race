import DOMPurify from 'dompurify';
import { classifyLink } from './links';

const FORBIDDEN_TAGS = ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed'];
const HIDDEN_SELECTOR = [
  '.mw-editsection',
  'sup.reference',
  '.reflist',
  '.references',
  '.mw-references-wrap',
  '.navbox',
  '.navbox-styles',
  '.catlinks',
  '.toc',
  '#toc',
  '.ambox',
  '.authority-control',
  'video',
  'audio',
  'source',
  'track',
].join(', ');
const WIKIMEDIA_DOMAIN = '.wikimedia.org';
const BASE_URL = 'https://id.wikipedia.org/';

function isWikimediaUrl(raw: string): boolean {
  try {
    const url = new URL(raw, BASE_URL);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.hostname.endsWith(WIKIMEDIA_DOMAIN)
    );
  } catch {
    return false;
  }
}

function srcsetIsWikimedia(srcset: string): boolean {
  return srcset
    .split(/\s*,\s+/)
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
    .every((url) => url !== '' && isWikimediaUrl(url));
}

function prepareImage(img: HTMLImageElement): void {
  const src = img.getAttribute('src');
  if (src === null || !isWikimediaUrl(src)) {
    img.remove();
    return;
  }
  const srcset = img.getAttribute('srcset');
  if (srcset !== null && !srcsetIsWikimedia(srcset)) img.removeAttribute('srcset');
  img.setAttribute('loading', 'lazy');
}

function prepareLink(link: HTMLAnchorElement, currentTitle: string, namespaces: readonly string[]) {
  const kind = classifyLink(
    { href: link.getAttribute('href'), className: link.getAttribute('class') ?? '' },
    currentTitle,
    namespaces,
  );
  if (kind.kind === 'off') {
    link.replaceWith(...link.childNodes);
    return;
  }
  for (const name of link.getAttributeNames()) {
    if (name !== 'title') link.removeAttribute(name);
  }
  if (kind.kind === 'article') link.dataset['wikiTitle'] = kind.title;
  else link.dataset['wikiAnchor'] = kind.fragment;
  link.setAttribute('role', 'link');
  link.setAttribute('tabindex', '0');
}

function wrapTable(table: HTMLTableElement): void {
  const wrapper = table.ownerDocument.createElement('div');
  wrapper.className = 'wiki-scroll';
  table.replaceWith(wrapper);
  wrapper.append(table);
}

export function prepareArticle(
  rawHtml: string,
  currentTitle: string,
  namespaces: readonly string[],
): string {
  const fragment = DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: ['style'],
    RETURN_DOM_FRAGMENT: true,
  });
  const root = document.createElement('div');
  root.append(fragment ?? '');

  for (const el of root.querySelectorAll('[data-wiki-title], [data-wiki-anchor]')) {
    el.removeAttribute('data-wiki-title');
    el.removeAttribute('data-wiki-anchor');
  }
  for (const el of root.querySelectorAll(HIDDEN_SELECTOR)) el.remove();
  for (const link of root.querySelectorAll('a')) prepareLink(link, currentTitle, namespaces);
  for (const img of root.querySelectorAll('img')) prepareImage(img);
  for (const table of root.querySelectorAll('table')) {
    if (!table.parentElement?.closest('table')) wrapTable(table);
  }
  return root.innerHTML;
}
