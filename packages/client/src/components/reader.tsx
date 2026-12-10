import { useMemo } from 'react';
import type { Ref } from 'react';
import type { ClientView } from '@wiki-sprint/shared';
import { ArticleView } from '../article/ArticleView';
import type { LinkMark } from '../article/ArticleView';
import type { BannedLinks } from '../article/prepare';
import { fetchArticle, linkedFrom, linkingTo, linksAmong } from '../article/api';
import { createArticleCache } from '../article/cache';
import { createHintFinder } from '../article/hint';
import type { NavError, NavState, Navigator } from '../article/navigator';
import { LAST_SECONDS_MS, formatClock, useRemainingMs } from '../state/clock';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { ClockIcon } from './icons';

// Articles stay cached while the page is open, so Back and revisits are quick.
export const articles = createArticleCache((title) =>
  fetchArticle(title, { apiContact: useSession.getState().apiContact, random: Math.random }),
);

// Hints are looked up by the player's own browser, the way it loads the articles themselves.
// The articles it opens to check a link go through the cache, so following the hint is quick.
const asking = (signal: AbortSignal) => ({
  apiContact: useSession.getState().apiContact,
  random: Math.random,
  signal,
});
export const hints = createHintFinder({
  load: (title) => articles.get(title),
  linkingTo: (titles, target, signal) => linkingTo(titles, target, asking(signal)),
  linkedFrom: (target, signal) => linkedFrom(target, asking(signal)),
  linksAmong: (titles, targets, signal) => linksAmong(titles, targets, asking(signal)),
});

function errorText(error: NavError): string {
  if (error.kind === 'offline') return t.article.offline;
  if (error.kind === 'missing') return t.article.missing;
  if (error.kind === 'rate-limited') return t.article.rateLimited;
  return t.article.failed;
}

export function Timer({ endsAt }: { endsAt: number }) {
  const left = useRemainingMs(endsAt);
  return (
    <p className={`timer-pill${left <= LAST_SECONDS_MS ? ' is-stop' : ''}`}>
      <ClockIcon />
      <span className="sr-only">{t.play.timer}</span>
      <span className="num" data-testid="timer" role="timer">
        {formatClock(left)}
      </span>
    </p>
  );
}

export function EndRoundButton({
  view,
  className = 'mt-6 w-full',
}: {
  view: ClientView;
  className?: string;
}) {
  const send = useSession((s) => s.send);
  if (!view.you.isHost) return null;
  return (
    <button
      type="button"
      className={`btn btn-stop ${className}`}
      onClick={() => void send('host:endRound', {})}
    >
      {t.play.endRound}
    </button>
  );
}

/** The articles the round forbids, on one line near the target; nothing when there are none. */
export function BannedLine({ banned, className }: { banned: string[]; className: string }) {
  if (banned.length === 0) return null;
  return (
    <p className={className} data-testid="banned">
      {t.play.banned(banned)}
    </p>
  );
}

/** Said near the target when the round forbids the browser's find-in-page; nothing otherwise. */
export function FindLine({ allowed, className }: { allowed: boolean; className: string }) {
  if (allowed) return null;
  return (
    <p className={className} data-testid="find-rule">
      {t.play.findForbidden}
    </p>
  );
}

function Attribution() {
  return <p className="attribution">{t.attribution}</p>;
}

export function Notice() {
  const notice = useSession((s) => s.notice);
  if (notice === null) return null;
  return (
    <p role="alert" className="notice">
      {notice}
    </p>
  );
}

/** An article reader's state and the navigator that moves it, once there is one. */
export type Navigation = { nav: NavState; navigator: Navigator | null };

/** Why the article did not change, with a way to try again; `text` words it for a non-player. */
export function NavProblem({ nav, navigator, text }: Navigation & { text?: string }) {
  if (nav.error === null) return null;
  return (
    <div role="alert" className="notice flex flex-wrap items-center justify-between gap-3">
      <p>{text ?? errorText(nav.error)}</p>
      <button
        type="button"
        className="btn btn-secondary btn-small"
        onClick={() => void navigator?.retry()}
      >
        {t.article.retry}
      </button>
    </div>
  );
}

const NO_TITLES: readonly string[] = [];

/**
 * The articles the round on screen forbids: the round in play, or, on the result screen, the
 * round just played, so a replay of it reads like the round did.
 */
function useBannedLinks(): BannedLinks {
  const titles = useSession((s) => {
    const view = s.view;
    if (view === null) return NO_TITLES;
    if (view.round !== null) return view.round.banned;
    return view.phase === 'round-result' ? (view.outcomes.at(-1)?.banned ?? NO_TITLES) : NO_TITLES;
  });
  const key = titles.join('\n');
  // A new view brings a new list with the same titles; the article is only prepared again when
  // the titles change.
  return useMemo(
    () => ({ titles: key === '' ? [] : key.split('\n'), label: t.play.bannedLink }),
    [key],
  );
}

/**
 * The open article in the reading column, with the attribution below it. `ref` is the column;
 * `ownsPage` false keeps the page where it is when the article changes. Every pane that shows
 * an article shows it through here, so the round's forbidden links look the same in all of them.
 */
export function ArticleColumn({
  nav,
  onFollow,
  mark = null,
  highlight = null,
  ownsPage = true,
  ref,
}: {
  nav: NavState;
  onFollow?: (title: string) => void;
  mark?: LinkMark | null;
  highlight?: string | null;
  ownsPage?: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  const banned = useBannedLinks();
  return (
    <div className="read-column" ref={ref}>
      {nav.article === null ? (
        <p className="py-10 text-muted" role="status">
          {nav.error === null ? t.play.loading : ''}
        </p>
      ) : (
        <ArticleView
          article={nav.article}
          disabled={nav.pending !== null}
          onFollow={onFollow}
          mark={mark}
          highlight={highlight}
          banned={banned}
          ownsPage={ownsPage}
        />
      )}
      <Attribution />
    </div>
  );
}
