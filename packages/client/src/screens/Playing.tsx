import { useEffect, useRef, useState } from 'react';
import type { ClientView, MoveMessage, RoundView } from '@wiki-sprint/shared';
import { ArticleView } from '../article/ArticleView';
import { fetchArticle } from '../article/api';
import { createArticleCache } from '../article/cache';
import { createNavigator } from '../article/navigator';
import type { NavError, NavState, Navigator, ServerPosition } from '../article/navigator';
import { Board } from '../components/Board';
import { ArrowLeftIcon, CheckIcon } from '../components/icons';
import { LAST_SECONDS_MS, formatClock, useRemainingMs } from '../state/clock';
import type { ClientAck } from '../state/connection';
import { useSession } from '../state/store';
import { t } from '../text/id';

// Articles stay cached while the page is open, so Back and revisits are quick.
const articles = createArticleCache((title) =>
  fetchArticle(title, { apiContact: useSession.getState().apiContact }),
);

function sendMove(move: MoveMessage): Promise<ClientAck> {
  // The navigator explains a failed move itself, so the store shows no notice for it.
  return useSession.getState().send('move', move, { quiet: true });
}

/** The player's position in the latest server view, or null when they cannot move. */
function serverPosition(view: ClientView | null): ServerPosition | null {
  const round = view?.phase === 'playing' ? view.round : null;
  const title = round?.me?.trail.at(-1);
  if (!round?.me || title === undefined) return null;
  return { round: round.index, step: round.me.route.length - 1, title };
}

function errorText(error: NavError): string {
  if (error.kind === 'offline') return t.article.offline;
  if (error.kind === 'missing') return t.article.missing;
  if (error.kind === 'rate-limited') return t.article.rateLimited;
  return t.article.failed;
}

function Timer({ endsAt }: { endsAt: number }) {
  const left = useRemainingMs(endsAt);
  return (
    <p className="play-stat">
      <span className="label">{t.play.timer}</span>
      <span
        className={`num play-value${left <= LAST_SECONDS_MS ? ' play-value-stop' : ''}`}
        data-testid="timer"
        role="timer"
      >
        {formatClock(left)}
      </span>
    </p>
  );
}

function PlayBar({ round, steps }: { round: RoundView; steps: number }) {
  return (
    <div className="band">
      <div className="shell flex h-16 items-center gap-4">
        <p className="min-w-0 flex-1">
          <span className="label block">{t.play.target}</span>
          <span className="target-sign mt-1 max-w-full truncate" data-testid="target">
            {round.pair.target}
          </span>
        </p>
        {round.endsAt !== null && <Timer endsAt={round.endsAt} />}
        <p className="play-stat">
          <span className="label">{t.play.steps}</span>
          <span className="num play-value" data-testid="steps">
            {steps}
          </span>
        </p>
      </div>
    </div>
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

function Attribution() {
  return <p className="attribution">{t.attribution}</p>;
}

function Notice() {
  const notice = useSession((s) => s.notice);
  if (notice === null) return null;
  return (
    <p role="alert" className="notice">
      {notice}
    </p>
  );
}

/** The trail from the server, scrolled so the current article is in view. */
function Breadcrumb({ trail }: { trail: string[] }) {
  const scroller = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el !== null) el.scrollLeft = el.scrollWidth;
  }, [trail]);
  return (
    <nav ref={scroller} className="crumbs" aria-label={t.play.route}>
      <ol data-testid="breadcrumb">
        {trail.map((title, index) => (
          <li key={index}>{title}</li>
        ))}
      </ol>
    </nav>
  );
}

const IDLE: NavState = { article: null, pending: null, error: null };

/**
 * Owns the navigator for one round: created on mount, disposed on unmount, and
 * asked to fall back to the server's article whenever the player's position changes.
 */
function useNavigation(me: NonNullable<RoundView['me']>) {
  const [nav, setNav] = useState(IDLE);
  const [navigator, setNavigator] = useState<Navigator | null>(null);

  useEffect(() => {
    const created = createNavigator({
      load: (title) => articles.get(title),
      sendMove,
      position: () => serverPosition(useSession.getState().view),
      onChange: setNav,
    });
    setNavigator(created);
    return () => created.dispose();
  }, []);

  const step = me.route.length - 1;
  const title = me.trail.at(-1);
  useEffect(() => {
    void navigator?.sync();
  }, [navigator, step, title]);

  return { nav, navigator };
}

function Reader({
  view,
  round,
  me,
}: {
  view: ClientView;
  round: RoundView;
  me: NonNullable<RoundView['me']>;
}) {
  const { nav, navigator } = useNavigation(me);
  const previous = me.trail.at(-2);
  const canGoBack = round.backAllowed && previous !== undefined;
  return (
    <>
      <div className="play-sticky">
        <PlayBar round={round} steps={me.route.length - 1} />
        <div className="border-b border-line bg-paper">
          <div className="shell flex min-h-14 items-center gap-3 py-1">
            {canGoBack && (
              <button
                type="button"
                className="btn btn-secondary btn-small shrink-0 gap-2"
                disabled={nav.pending !== null}
                onClick={() => void navigator?.back(previous)}
              >
                <ArrowLeftIcon />
                {t.play.back}
              </button>
            )}
            <Breadcrumb trail={me.trail} />
            {nav.pending !== null && nav.article !== null && (
              <p className="shrink-0 text-sm text-muted" role="status">
                {t.play.loading}
              </p>
            )}
          </div>
          {nav.error !== null ? (
            <div className="shell pb-3">
              <div
                role="alert"
                className="notice flex flex-wrap items-center justify-between gap-3"
              >
                <p>{errorText(nav.error)}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => void navigator?.retry()}
                >
                  {t.article.retry}
                </button>
              </div>
            </div>
          ) : (
            <div className="shell empty:hidden">
              <Notice />
            </div>
          )}
        </div>
      </div>
      <div className="shell play-grid">
        <div className="read-column">
          {nav.article === null ? (
            <p className="py-10 text-muted" role="status">
              {nav.error === null ? t.play.loading : ''}
            </p>
          ) : (
            <ArticleView
              article={nav.article}
              disabled={nav.pending !== null}
              onFollow={(title) => void navigator?.follow(title)}
            />
          )}
          <Attribution />
        </div>
        <aside className="play-aside">
          <Board
            rows={round.board}
            players={view.players}
            youId={view.you.id}
            docked
            showArticles={
              view.settings.mode === 'tim-lawan-waktu' || view.settings.mode === 'tim-lawan-tim'
            }
            byTeam={view.settings.mode === 'tim-lawan-tim'}
          >
            <EndRoundButton view={view} />
          </Board>
        </aside>
      </div>
    </>
  );
}

function Spectator({ view, round }: { view: ClientView; round: RoundView }) {
  const me = round.me;
  return (
    <>
      <div className="play-sticky">
        <PlayBar round={round} steps={me === null ? 0 : me.route.length - 1} />
      </div>
      <div className="shell grid gap-10 pt-8 md:pt-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {me === null || !me.arrived ? (
            <div role="status">
              <h1 className="text-2xl font-semibold">{t.play.watchingTitle}</h1>
              <p className="mt-2 text-muted">{t.play.watchingBody}</p>
            </div>
          ) : (
            <div role="status" data-testid="arrived">
              <h1 className="flex items-center gap-2 text-2xl font-semibold text-go">
                <CheckIcon className="size-6" />
                {t.play.arrivedTitle}
              </h1>
              <p className="mt-2 text-muted">{t.play.arrivedBody(me.route.length - 1)}</p>
              <ol className="route mt-4" aria-label={t.play.route}>
                {me.route.map((title, index) => (
                  <li key={index}>{title}</li>
                ))}
              </ol>
            </div>
          )}
          <div className="mt-6">
            <Notice />
          </div>
        </div>
        <div className="lg:col-span-6 lg:col-start-7">
          <Board
            rows={round.board}
            players={view.players}
            youId={view.you.id}
            showArticles={
              view.settings.mode === 'tim-lawan-waktu' || view.settings.mode === 'tim-lawan-tim'
            }
            byTeam={view.settings.mode === 'tim-lawan-tim'}
          >
            <EndRoundButton view={view} />
          </Board>
        </div>
      </div>
    </>
  );
}

export function Playing({ view, round }: { view: ClientView; round: RoundView }) {
  const me = round.me;
  const dropped = round.board.some((row) => row.playerId === view.you.id && row.dropped);
  if (me === null || me.arrived || dropped) return <Spectator view={view} round={round} />;
  return <Reader key={round.index} view={view} round={round} me={me} />;
}
