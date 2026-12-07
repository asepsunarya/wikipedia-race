import DOMPurify from 'dompurify';
import { sameTitle } from '@wiki-sprint/shared';
import { classifyLink } from './links';

const FORBIDDEN_TAGS = [
  'style',
  'form',
  'input',
  'button',
  'iframe',
  'object',
  'embed',
  'map',
  'area',
  'picture',
  'source',
];
const FORBIDDEN_ATTRS = ['style', 'background', 'usemap'];
const NAVIGATING_ATTRS = ['href', 'xlink:href', 'formaction', 'action', 'ping', 'target'];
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
  'track',
].join(', ');
const WIKIMEDIA_DOMAIN = '.wikimedia.org';
const WIKIMEDIA_ROOT_HOST = 'wikimedia.org';
const DESCRIPTOR = /^\d+(\.\d+)?[wx]$/;

const KEEP_EVEN_IF_EMPTY = 'img, table, hr';

/**
 * The only Wikipedia class names the article stylesheet (`.wiki-body` in styles.css) targets.
 * Every other class goes, so no article element can pick up one of the app's own rules.
 * Keep this list and those rules in step.
 */
const STYLED_CLASSES = new Set([
  'mw-parser-output',
  'mw-heading',
  'thumbinner',
  'thumbcaption',
  'gallery',
  'gallerybox',
  'gallerytext',
  'hatnote',
  'dablink',
  'rellink',
  'infobox',
  'infobox-above',
  'infobox-image',
  'infobox-full-data',
  'mw-image-border',
  'switcher-container',
  'switcher-label',
  'mw-empty-elt',
  'shortdescription',
  'navbar',
  'mw-jump-link',
  'noprint',
  'portalbox',
  'sistersitebox',
  'mw-cite-backlink',
]);

function keepStyledClasses(el: Element): void {
  const kept = [...el.classList].filter((name) => STYLED_CLASSES.has(name));
  if (kept.length === 0) el.removeAttribute('class');
  else el.setAttribute('class', kept.join(' '));
}

/** True when an inline style hides the element: `display: none` or `visibility: hidden`. */
function hiddenByStyle(style: string): boolean {
  return style.split(';').some((declaration) => {
    const colon = declaration.indexOf(':');
    if (colon === -1) return false;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration
      .slice(colon + 1)
      .replace(/!\s*important\s*$/i, '')
      .trim()
      .toLowerCase();
    return (
      (property === 'display' && value === 'none') ||
      (property === 'visibility' && value === 'hidden')
    );
  });
}

/**
 * Parses the raw HTML into an inert document and drops what Wikipedia hides
 * with inline styles, which are stripped later and would otherwise show.
 */
function withoutHidden(rawHtml: string): HTMLElement {
  const body = new DOMParser().parseFromString(rawHtml, 'text/html').body;
  for (const el of body.querySelectorAll('[style]')) {
    if (hiddenByStyle(el.getAttribute('style') ?? '')) el.remove();
  }
  return body;
}

/** Removes paragraphs and blocks that show nothing, innermost first. */
function removeEmptyBlocks(root: HTMLElement): void {
  for (const el of [...root.querySelectorAll('p, div')].reverse()) {
    if (el.textContent?.trim() === '' && el.querySelector(KEEP_EVEN_IF_EMPTY) === null) el.remove();
  }
}

function imageUrl(raw: string): string | null {
  const value = raw.trim();
  let absolute: string;
  if (value.startsWith('//')) absolute = `https:${value}`;
  else if (/^https:\/\//i.test(value)) absolute = value;
  else return null;
  try {
    const { protocol, hostname } = new URL(absolute);
    const allowed = hostname === WIKIMEDIA_ROOT_HOST || hostname.endsWith(WIKIMEDIA_DOMAIN);
    return protocol === 'https:' && allowed ? absolute : null;
  } catch {
    return null;
  }
}

function cleanSrcset(srcset: string): string | null {
  const candidates: string[] = [];
  let pos = 0;
  for (;;) {
    while (pos < srcset.length && /[\s,]/.test(srcset[pos]!)) pos++;
    if (pos >= srcset.length) break;
    const urlStart = pos;
    while (pos < srcset.length && !/\s/.test(srcset[pos]!)) pos++;
    let url = srcset.slice(urlStart, pos);
    let descriptor = '';
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      const comma = srcset.indexOf(',', pos);
      const end = comma === -1 ? srcset.length : comma;
      descriptor = srcset.slice(pos, end).trim();
      pos = end;
    }
    const safe = imageUrl(url);
    if (safe === null || (descriptor !== '' && !DESCRIPTOR.test(descriptor))) return null;
    candidates.push(descriptor === '' ? safe : `${safe} ${descriptor}`);
  }
  return candidates.length === 0 ? null : candidates.join(', ');
}

function prepareImage(img: HTMLImageElement): void {
  const src = img.getAttribute('src');
  const safeSrc = src === null ? null : imageUrl(src);
  if (safeSrc === null) {
    img.remove();
    return;
  }
  img.setAttribute('src', safeSrc);
  const srcset = img.getAttribute('srcset');
  if (srcset !== null) {
    const safeSrcset = cleanSrcset(srcset);
    if (safeSrcset === null) img.removeAttribute('srcset');
    else img.setAttribute('srcset', safeSrcset);
  }
  img.setAttribute('loading', 'lazy');
}

/** The articles a round forbids, and the words a link to one of them carries. */
export type BannedLinks = { titles: readonly string[]; label: string };

const NO_BANS: BannedLinks = { titles: [], label: '' };

function prepareLink(
  link: HTMLAnchorElement,
  currentTitle: string,
  namespaces: readonly string[],
  banned: BannedLinks,
) {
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
  if (kind.kind === 'article' && banned.titles.some((title) => sameTitle(title, kind.title))) {
    // Plain text that says why: it carries no title to follow, and cannot be focused.
    link.dataset['wikiBanned'] = '';
    link.setAttribute('role', 'link');
    link.setAttribute('aria-disabled', 'true');
    link.setAttribute('title', banned.label);
    return;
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

/**
 * The article as the reader shows it. A link to one of the `banned` articles stays as text,
 * marked as forbidden; nothing that reads the followable links finds it.
 */
export function prepareArticle(
  rawHtml: string,
  currentTitle: string,
  namespaces: readonly string[],
  banned: BannedLinks = NO_BANS,
): string {
  const clean = DOMPurify.sanitize(withoutHidden(rawHtml), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: FORBIDDEN_ATTRS,
  });
  const root = new DOMParser().parseFromString(clean, 'text/html').body;

  for (const el of root.querySelectorAll('*')) {
    for (const name of el.getAttributeNames()) {
      if (name.startsWith('data-wiki-')) el.removeAttribute(name);
    }
  }
  for (const el of root.querySelectorAll(HIDDEN_SELECTOR)) el.remove();
  for (const link of root.querySelectorAll('a'))
    prepareLink(link, currentTitle, namespaces, banned);
  for (const img of root.querySelectorAll('img')) prepareImage(img);
  removeEmptyBlocks(root);
  // After every step that reads Wikipedia's classes, and before the app adds its own.
  for (const el of root.querySelectorAll('[class]')) keepStyledClasses(el);
  for (const table of root.querySelectorAll('table')) {
    if (!table.parentElement?.closest('table')) wrapTable(table);
  }
  for (const el of root.querySelectorAll('*')) {
    for (const name of NAVIGATING_ATTRS) el.removeAttribute(name);
  }
  return root.innerHTML;
}
