import { useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { sameTitle } from '@wiki-sprint/shared';
import type { Article } from './api';
import namespaces from './namespaces.json';
import { prepareArticle } from './prepare';
import type { BannedLinks } from './prepare';

const ARTICLE_LINK = '[data-wiki-title], [data-wiki-anchor]';
/** The frame drawn around an image; it goes with the image when the image cannot load. */
const IMAGE_FRAME = 'figure, .thumbinner, .gallerybox';

function hideBrokenImage(image: HTMLImageElement): void {
  const frame = image.closest<HTMLElement>(IMAGE_FRAME) ?? image;
  frame.hidden = true;
}

/** A link to tag in the article, with the words shown on the tag. */
export type LinkMark = { title: string; label: string };

/**
 * Renders a sanitised article. Article links report their title; links to a
 * section scroll to it inside this article only, never through the document,
 * because the ids come from Wikipedia. Without `onFollow` article links do
 * nothing. Links to `mark`'s title carry its label. Links to `highlight` stand
 * out, and the first of them is scrolled into view. Links to a `banned` article are text that
 * cannot be followed. A new article opens at the
 * top of the page, unless the article sits in a pane of its own (`ownsPage` false).
 */
export function ArticleView({
  article,
  onFollow,
  disabled,
  mark = null,
  highlight = null,
  banned,
  ownsPage = true,
}: {
  article: Article;
  onFollow?: (title: string) => void;
  disabled: boolean;
  mark?: LinkMark | null;
  highlight?: string | null;
  banned?: BannedLinks;
  ownsPage?: boolean;
}) {
  const body = useRef<HTMLDivElement>(null);
  const html = useMemo(
    () => prepareArticle(article.html, article.title, namespaces, banned),
    [article.html, article.title, banned],
  );

  useEffect(() => {
    if (ownsPage) window.scrollTo({ top: 0 });
  }, [article.title, ownsPage]);

  useEffect(() => {
    const container = body.current;
    if (container === null) return;
    for (const image of container.querySelectorAll('img'))
      if (image.complete && image.naturalWidth === 0 && image.currentSrc !== '')
        hideBrokenImage(image);
    // An image's error does not bubble, so it is caught on the way down.
    const onError = (event: Event): void => {
      if (event.target instanceof HTMLImageElement) hideBrokenImage(event.target);
    };
    container.addEventListener('error', onError, true);
    return () => container.removeEventListener('error', onError, true);
  }, [html]);

  const markTitle = mark?.title ?? null;
  const markLabel = mark?.label ?? '';
  useEffect(() => {
    for (const link of body.current?.querySelectorAll('[data-wiki-title]') ?? []) {
      const title = link.getAttribute('data-wiki-title') ?? '';
      if (markTitle !== null && sameTitle(title, markTitle))
        link.setAttribute('data-mark', markLabel);
      else link.removeAttribute('data-mark');
    }
  }, [html, markTitle, markLabel]);

  useEffect(() => {
    let first = true;
    for (const link of body.current?.querySelectorAll('[data-wiki-title]') ?? []) {
      const title = link.getAttribute('data-wiki-title') ?? '';
      if (highlight === null || !sameTitle(title, highlight)) {
        link.removeAttribute('data-hint');
        continue;
      }
      link.setAttribute('data-hint', '');
      if (first) link.scrollIntoView?.({ block: 'center' });
      first = false;
    }
  }, [html, highlight]);

  function activate(target: EventTarget): boolean {
    const container = body.current;
    if (container === null || !(target instanceof Element)) return false;
    const link = target.closest(ARTICLE_LINK);
    if (link === null || !container.contains(link)) return false;
    const title = link.getAttribute('data-wiki-title');
    if (title !== null) {
      if (!disabled) onFollow?.(title);
      return true;
    }
    const fragment = link.getAttribute('data-wiki-anchor') ?? '';
    container.querySelector(`[id="${CSS.escape(fragment)}"]`)?.scrollIntoView();
    return true;
  }

  function onClick(event: MouseEvent): void {
    if (activate(event.target)) event.preventDefault();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && activate(event.target)) event.preventDefault();
  }

  return (
    <article className="wiki" aria-busy={disabled}>
      <h1 className="wiki-title" data-testid="article-title">
        {article.displayTitle}
      </h1>
      <div
        ref={body}
        className="wiki-body"
        data-testid="article"
        onClick={onClick}
        onKeyDown={onKeyDown}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  );
}
