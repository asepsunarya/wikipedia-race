import { useCallback, useEffect, useRef, useState } from 'react';
import { sameTitle } from '@wiki-sprint/shared';
import type { ScrollMessage } from '@wiki-sprint/shared';
import { createNavigator } from '../article/navigator';
import type { NavState, Navigator } from '../article/navigator';
import { ArticleColumn, NavProblem, articles } from '../components/reader';
import type { Navigation } from '../components/reader';
import { t } from '../text/id';
import { measureBlocks, scrollTopFor } from './anchor';

/** How long the link a watched player clicked stays marked before their next article opens. */
export const CLICK_SHOW_MS = 700;

const IDLE: NavState = { article: null, pending: null, error: null };
const ARTICLE_BODY = '.wiki-body';

function scrollBehavior(smooth: boolean): ScrollBehavior {
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return smooth && !reduced ? 'smooth' : 'auto';
}

/**
 * The article with this title, loaded the way a player's own article is: through the navigator
 * and the shared cache. The watcher never moves, so no move is ever sent.
 */
function useWatchedArticle(title: string): Navigation {
  const [nav, setNav] = useState(IDLE);
  const [navigator, setNavigator] = useState<Navigator | null>(null);
  const wanted = useRef(title);

  useEffect(() => {
    const created = createNavigator({
      load: (name) => articles.get(name),
      sendMove: () => Promise.resolve({ ok: true }),
      position: () => ({ round: 0, step: 0, title: wanted.current }),
      onChange: setNav,
    });
    setNavigator(created);
    return () => created.dispose();
  }, []);

  useEffect(() => {
    wanted.current = title;
    void navigator?.sync();
  }, [navigator, title]);

  return { nav, navigator };
}

/** The link to `title` in the pane: the one in sight if there is one, else the first. */
function linkTo(pane: HTMLElement, title: string): HTMLElement | null {
  const frame = pane.getBoundingClientRect();
  const links = [...pane.querySelectorAll<HTMLElement>('[data-wiki-title]')].filter((link) =>
    sameTitle(link.getAttribute('data-wiki-title') ?? '', title),
  );
  const inSight = links.find((link) => {
    const rect = link.getBoundingClientRect();
    return rect.top >= frame.top && rect.bottom <= frame.bottom;
  });
  return inSight ?? links[0] ?? null;
}

/** Brings a link the pane does not show to its middle. */
function reveal(pane: HTMLElement, link: HTMLElement): void {
  const frame = pane.getBoundingClientRect();
  const rect = link.getBoundingClientRect();
  if (rect.top >= frame.top && rect.bottom <= frame.bottom) return;
  const top = pane.scrollTop + rect.top - frame.top - pane.clientHeight / 2;
  pane.scrollTo({ top: Math.max(top, 0), behavior: scrollBehavior(true) });
}

/**
 * Another player's article in a pane of its own, read-only: live while they race, or replayed
 * after the round. The pane scrolls to the anchor given for the step it shows. When the step
 * moves on by a link, that link is marked for a moment before the next article opens; Back, and
 * a link this article does not show, just open it.
 */
export function WatchPane({
  label,
  title,
  step,
  reading,
  back,
}: {
  label: string;
  title: string;
  step: number;
  /** Where the player is reading; it moves the pane only when it is for this step. */
  reading: ScrollMessage | undefined;
  /** This step was made with Back, as far as is known, so no link led to it. */
  back: boolean;
}) {
  const [shown, setShown] = useState({ title, step });
  const navigation = useWatchedArticle(shown.title);
  const article = navigation.nav.article;
  const pane = useRef<HTMLDivElement>(null);
  const current = article !== null && sameTitle(article.title, title) && shown.step === step;
  const openTitle = article?.title ?? null;

  useEffect(() => {
    if (pane.current !== null) pane.current.scrollTop = 0;
  }, [openTitle]);

  const follow = useCallback(
    (smooth: boolean): void => {
      const el = pane.current;
      const body = el?.querySelector(ARTICLE_BODY);
      if (el == null || body == null || !current || reading?.step !== step) return;
      const origin = el.getBoundingClientRect().top - el.scrollTop;
      const top = scrollTopFor(measureBlocks(body, origin), reading);
      if (top !== null) el.scrollTo({ top, behavior: scrollBehavior(smooth) });
    },
    [current, reading, step],
  );

  useEffect(() => follow(true), [follow, openTitle]);

  const latestFollow = useRef(follow);
  useEffect(() => {
    latestFollow.current = follow;
  });

  // Images load late and move the text; the anchor is put back where it belongs.
  useEffect(() => {
    const body = pane.current?.querySelector(ARTICLE_BODY);
    if (body == null) return;
    const observer = new ResizeObserver(() => latestFollow.current(false));
    observer.observe(body);
    return () => observer.disconnect();
  }, [openTitle]);

  const seen = useRef({ openTitle, back });
  useEffect(() => {
    seen.current = { openTitle, back };
  });

  useEffect(() => {
    if (shown.step === step && sameTitle(shown.title, title)) return;
    const el = pane.current;
    const open = seen.current.openTitle;
    const byLink =
      step === shown.step + 1 &&
      open !== null &&
      sameTitle(open, shown.title) &&
      !seen.current.back;
    const link = el !== null && byLink ? linkTo(el, title) : null;
    if (el === null || link === null) {
      setShown({ title, step });
      return;
    }
    void articles.get(title).catch(() => undefined);
    link.setAttribute('data-watch-click', '');
    reveal(el, link);
    const timer = setTimeout(() => setShown({ title, step }), CLICK_SHOW_MS);
    return () => {
      clearTimeout(timer);
      link.removeAttribute('data-watch-click');
    };
  }, [shown, title, step]);

  return (
    <div
      ref={pane}
      className="watch-pane"
      role="region"
      aria-label={label}
      tabIndex={0}
      data-testid="watch-pane"
    >
      {navigation.nav.error !== null && (
        <div className="watch-problem">
          <NavProblem {...navigation} text={t.watch.loadFailed} />
        </div>
      )}
      <ArticleColumn nav={navigation.nav} ownsPage={false} />
    </div>
  );
}
