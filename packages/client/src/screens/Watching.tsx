import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { sameTitle } from '@wiki-sprint/shared';
import type { ClientView, PlayerId, RoundView } from '@wiki-sprint/shared';
import { createNavigator } from '../article/navigator';
import type { NavState, Navigator } from '../article/navigator';
import { Avatar } from '../components/Avatar';
import { ArticleColumn, NavProblem, articles } from '../components/reader';
import type { Navigation } from '../components/reader';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { measureBlocks, scrollTopFor } from '../watch/anchor';
import { GAP, knownRoute, wentBack } from '../watch/target';
import type { Sighting } from '../watch/target';

/** How long the link a watched player clicked stays marked before their next article opens. */
export const CLICK_SHOW_MS = 700;

const IDLE: NavState = { article: null, pending: null, error: null };
const NO_ROUTE: Sighting[] = [];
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
 * The watched player's article in a pane of its own, read-only. The pane scrolls to the anchor
 * the player reports for the step they are on. When they move on by a link, that link is marked
 * for a moment before the next article opens; Back, and a link this article does not show, just
 * open it.
 */
function WatchPane({
  targetId,
  name,
  title,
  step,
  start,
}: {
  targetId: PlayerId;
  name: string;
  title: string;
  step: number;
  /** The round's start article, where every player was at step 0. */
  start: string;
}) {
  const [shown, setShown] = useState({ title, step });
  const navigation = useWatchedArticle(shown.title);
  const article = navigation.nav.article;
  const pane = useRef<HTMLDivElement>(null);
  const reading = useSession((s) => s.reading[targetId]);
  const route = useSession((s) => s.seen.routes[targetId]) ?? NO_ROUTE;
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

  const seen = useRef({ openTitle, route });
  useEffect(() => {
    seen.current = { openTitle, route };
  });

  useEffect(() => {
    if (shown.step === step && sameTitle(shown.title, title)) return;
    const el = pane.current;
    const open = seen.current.openTitle;
    const byLink =
      step === shown.step + 1 &&
      open !== null &&
      sameTitle(open, shown.title) &&
      !wentBack(start, seen.current.route, step, title);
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
  }, [shown, title, step, start]);

  return (
    <div
      ref={pane}
      className="watch-pane"
      role="region"
      aria-label={t.watch.pane(name)}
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

/**
 * Live watching, for someone with nothing left to do in the round: the article of one player
 * still racing, scrolled where they are, beside who it is, their way so far and the board.
 * On a wide screen the article takes the main area; on a narrow one everything is one column.
 */
export function Watching({
  view,
  round,
  targetId,
  onSwitch,
  clock,
  children,
}: {
  view: ClientView;
  round: RoundView;
  targetId: PlayerId;
  /** Moves to another player; null when there is nobody else to watch. */
  onSwitch: (() => void) | null;
  clock: ReactNode;
  children: ReactNode;
}) {
  const route = useSession((s) => s.seen.routes[targetId]) ?? NO_ROUTE;
  const seat = view.players.findIndex((p) => p.id === targetId);
  const name = view.players[seat]?.name ?? '';
  const row = round.board.find((r) => r.playerId === targetId);
  if (row === undefined || row.current === null) return null;
  const here = { step: row.steps, title: row.current };
  return (
    <div className="shell watch">
      <section className="watch-who" aria-label={t.watch.heading} data-testid="watch-who">
        <Avatar name={name} tone={seat} />
        <div className="watch-id" aria-live="polite">
          <p className="watch-name" data-testid="watch-name">
            {name}
          </p>
          <p className="tag">{t.watch.nowWatching}</p>
        </div>
        {onSwitch !== null && (
          <button type="button" className="btn btn-secondary btn-small" onClick={onSwitch}>
            {t.watch.switch}
          </button>
        )}
        <div className="watch-goal">
          <p className="watch-target">
            <span className="label">{t.play.target}</span>{' '}
            <span className="target-sign" data-testid="target">
              {round.pair.target}
            </span>
          </p>
          <p className="stat-pill">
            <span className="stat-label">{t.play.steps}</span>
            <span className="num stat-value" data-testid="watch-steps">
              {row.steps}
            </span>
          </p>
          {clock}
        </div>
      </section>
      <WatchPane
        key={targetId}
        targetId={targetId}
        name={name}
        title={row.current}
        step={row.steps}
        start={round.pair.start}
      />
      <div className="watch-side">
        <div className="panel">
          <h2 className="panel-tag">{t.watch.route}</h2>
          <ol className="route" data-testid="watch-route">
            {knownRoute(round.pair.start, [...route, here]).map((title, index) =>
              title === GAP ? (
                <li key={index}>
                  <span aria-hidden="true">…</span>
                  <span className="sr-only">{t.watch.unseen}</span>
                </li>
              ) : (
                <li key={index}>{title}</li>
              ),
            )}
          </ol>
          <p className="hint mt-3">{t.watch.readOnly}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
