import { useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { sameTitle } from '@wiki-sprint/shared';
import type { Article } from './api';
import namespaces from './namespaces.json';
import { prepareArticle } from './prepare';

const ARTICLE_LINK = '[data-wiki-title], [data-wiki-anchor]';

/** A link to tag in the article, with the words shown on the tag. */
export type LinkMark = { title: string; label: string };

/**
 * Renders a sanitised article. Article links report their title; links to a
 * section scroll to it inside this article only, never through the document,
 * because the ids come from Wikipedia. Without `onFollow` article links do
 * nothing. Links to `mark`'s title carry its label.
 */
export function ArticleView({
  article,
  onFollow,
  disabled,
  mark = null,
}: {
  article: Article;
  onFollow?: (title: string) => void;
  disabled: boolean;
  mark?: LinkMark | null;
}) {
  const body = useRef<HTMLDivElement>(null);
  const html = useMemo(
    () => prepareArticle(article.html, article.title, namespaces),
    [article.html, article.title],
  );

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [article.title]);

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
