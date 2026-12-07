import { useEffect, useRef, useState } from 'react';
import type { ClientView, MoveMessage, RelayView, RoundView } from '@wiki-sprint/shared';
import { ArticleView } from '../article/ArticleView';
import type { LinkMark } from '../article/ArticleView';
import { fetchArticle } from '../article/api';
import { createArticleCache } from '../article/cache';
import { createNavigator } from '../article/navigator';
import type { NavError, NavState, Navigator, ServerPosition } from '../article/navigator';
import { Board } from '../components/Board';
import { RelayPanel, relayRole } from '../components/RelayPanel';
import { RivalStrip, TeamProgress } from '../components/TeamRelay';
import { useScrollClearance } from '../components/scroll-clearance';
import { ArrowLeftIcon, CheckIcon, ClockIcon } from '../components/icons';
import { LAST_SECONDS_MS, formatClock, useRemainingMs } from '../state/clock';
import type { ClientAck } from '../state/connection';
import { useSession } from '../state/store';
import { noticeText, relayNoticeText, t } from '../text/id';

// Articles stay cached while the page is open, so Back and revisits are quick.
const articles = createArticleCache((title) =>
  fetchArticle(title, { apiContact: useSession.getState().apiContact }),
);

async function sendMove(move: MoveMessage): Promise<ClientAck> {
  // The navigator re-syncs after a failed move, so the store shows no notice for it; only the
  // step limit, which no retry can get past, is explained.
  const ack = await useSession.getState().send('move', move, { quiet: true });
  if (!ack.ok && ack.reason === 'step-limit')
    useSession.setState({ notice: noticeText(ack.reason) });
  return ack;
}

/** The player's position in the latest server view, or null when they cannot move. */
function serverPosition(view: ClientView | null): ServerPosition | null {
  const round = view?.phase === 'playing' ? view.round : null;
  const title = round?.me?.trail.at(-1);
  if (!round?.me || title === undefined) return null;
  return { round: round.index, step: round.me.route.length - 1, title };
}

/** Where the relay's shared traveler is: its step count and article, the same for every device. */
function relayPosition(view: ClientView | null): ServerPosition | null {
  const round = view?.phase === 'playing' ? view.round : null;
  const relay = round?.relay;
  const title = relay?.trail.at(-1);
  if (!round || !relay || title === undefined) return null;
  return { round: round.index, step: relay.steps, title };
}

/** A relay move that arrives after the turn has passed is explained; other refusals re-sync. */
async function sendRelayMove(move: MoveMessage): Promise<ClientAck> {
  useSession.setState({ notice: null });
  const ack = await sendMove(move);
  if (!ack.ok && ack.reason === 'not-your-turn') useSession.getState().explainTurnOver();
  return ack;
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
    <p className={`timer-pill${left <= LAST_SECONDS_MS ? ' is-stop' : ''}`}>
      <ClockIcon />
      <span className="sr-only">{t.play.timer}</span>
      <span className="num" data-testid="timer" role="timer">
        {formatClock(left)}
      </span>
    </p>
  );
}

function PlayBar({ round, steps }: { round: RoundView; steps: number }) {
  return (
    <div className="play-bar">
      <div className="shell play-bar-row">
        <p className="ribbon play-ribbon">
          <span className="ribbon-label">{t.play.target}</span>
          <span className="ribbon-title" data-testid="target">
            {round.pair.target}
          </span>
        </p>
        {round.endsAt !== null && <Timer endsAt={round.endsAt} />}
        <p className="stat-pill">
          <span className="stat-label">{t.play.steps}</span>
          <span className="num stat-value" data-testid="steps">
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
    <nav ref={scroller} className="crumbs" aria-label={t.play.route} data-testid="trail">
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
 * Owns the navigator for one round: created on mount, disposed on unmount, and asked to fall
 * back to the server's article whenever the position (`step`, `title`) changes.
 */
function useNavigation(
  locate: (view: ClientView | null) => ServerPosition | null,
  send: (move: MoveMessage) => Promise<ClientAck>,
  step: number,
  title: string | undefined,
) {
  const [nav, setNav] = useState(IDLE);
  const [navigator, setNavigator] = useState<Navigator | null>(null);

  useEffect(() => {
    const created = createNavigator({
      load: (title) => articles.get(title),
      sendMove: send,
      position: () => locate(useSession.getState().view),
      onChange: setNav,
    });
    setNavigator(created);
    return () => created.dispose();
  }, [locate, send]);

  useEffect(() => {
    void navigator?.sync();
  }, [navigator, step, title]);

  return { nav, navigator };
}

/** The relay's shared article, shown on every device in the room. */
export function useRelayNavigation(relay: RelayView) {
  return useNavigation(relayPosition, sendRelayMove, relay.steps, relay.trail.at(-1));
}

type Navigation = ReturnType<typeof useNavigation>;

/** Why the article did not change, with a way to try again. */
export function NavProblem({ nav, navigator }: Navigation) {
  if (nav.error === null) return null;
  return (
    <div role="alert" className="notice flex flex-wrap items-center justify-between gap-3">
      <p>{errorText(nav.error)}</p>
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

/** Target, timer and steps, then Back, the trail and any problem; it stays at the top. */
function ReaderHead({
  round,
  steps,
  trail,
  canGoBack,
  navigation,
}: {
  round: RoundView;
  steps: number;
  trail: string[];
  canGoBack: boolean;
  navigation: Navigation;
}) {
  const { nav, navigator } = navigation;
  const previous = trail.at(-2);
  const head = useRef<HTMLDivElement>(null);
  useScrollClearance(head);
  return (
    <div className="play-sticky" ref={head}>
      <PlayBar round={round} steps={steps} />
      <div className="play-trail">
        <div className="shell play-trail-row">
          {canGoBack && previous !== undefined && (
            <button
              type="button"
              className="btn btn-primary btn-small shrink-0 gap-2"
              disabled={nav.pending !== null}
              onClick={() => void navigator?.back(previous)}
            >
              <ArrowLeftIcon />
              {t.play.back}
            </button>
          )}
          <Breadcrumb trail={trail} />
          {nav.pending !== null && nav.article !== null && (
            <p className="loading-pill" role="status">
              {t.play.loading}
            </p>
          )}
        </div>
        {nav.error !== null ? (
          <div className="shell pb-3">
            <NavProblem {...navigation} />
          </div>
        ) : (
          <div className="shell empty:hidden">
            <Notice />
          </div>
        )}
      </div>
    </div>
  );
}

/** The open article in the reading column, with the attribution below it. */
export function ArticleColumn({
  nav,
  onFollow,
  mark = null,
}: {
  nav: NavState;
  onFollow?: (title: string) => void;
  mark?: LinkMark | null;
}) {
  return (
    <div className="read-column">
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
        />
      )}
      <Attribution />
    </div>
  );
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
  const navigation = useNavigation(serverPosition, sendMove, me.route.length - 1, me.trail.at(-1));
  const { nav, navigator } = navigation;
  const board = useRef<HTMLElement>(null);
  useScrollClearance(board, 'bottom');
  return (
    <>
      <ReaderHead
        round={round}
        steps={me.route.length - 1}
        trail={me.trail}
        canGoBack={round.backAllowed}
        navigation={navigation}
      />
      <div className="shell play-grid">
        <ArticleColumn nav={nav} onFollow={(title) => void navigator?.follow(title)} />
        <aside className="play-aside">
          <Board
            ref={board}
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

/**
 * The relay: everyone reads the shared article, in the team relay the one of their own team. A link click moves the team for the player whose
 * turn it is, and is a suggestion from any other player in the turn order; for anyone else it
 * does nothing.
 */
function RelayReader({
  view,
  round,
  relay,
}: {
  view: ClientView;
  round: RoundView;
  relay: RelayView;
}) {
  const navigation = useRelayNavigation(relay);
  const { nav, navigator } = navigation;
  const dock = useRef<HTMLElement>(null);
  useScrollClearance(dock, 'bottom');
  const send = useSession((s) => s.send);
  const clockOffsetMs = useSession((s) => s.clockOffsetMs);
  const you = view.you.id;
  const role = relayRole(view.you, relay);
  const mine = role === 'onlooker' ? undefined : relay.suggestions.find((s) => s.playerId === you);
  // In the team relay the relay in the view is the one of the viewer's own team.
  const ownTeam = view.players.find((p) => p.id === you)?.team ?? null;
  const follow = (title: string): void => void navigator?.follow(title);
  const suggest = (title: string): void =>
    void send('relay:suggest', { title }, { explain: relayNoticeText });
  // An onlooker gets no handler at all: a link click there does nothing.
  const onFollow = role === 'holder' ? follow : role === 'suggester' ? suggest : undefined;

  return (
    <>
      <ReaderHead
        round={round}
        steps={relay.steps}
        trail={relay.trail}
        canGoBack={role === 'holder' && round.backAllowed}
        navigation={navigation}
      />
      <div className="shell play-grid">
        <ArticleColumn
          nav={nav}
          onFollow={onFollow}
          mark={mine === undefined ? null : { title: mine.title, label: t.relay.yourSuggestion }}
        />
        <aside className="play-aside relay-aside" ref={dock}>
          {round.teamRelays !== null && ownTeam !== null && (
            <RivalStrip relays={round.teamRelays} own={ownTeam} />
          )}
          <RelayPanel
            relay={relay}
            players={view.players}
            youId={you}
            clockOffsetMs={clockOffsetMs}
            access={role === 'holder' ? { role, onPick: follow } : { role }}
          />
          <EndRoundButton view={view} className="mt-4 w-full" />
        </aside>
      </div>
    </>
  );
}

function Spectator({ view, round }: { view: ClientView; round: RoundView }) {
  const me = round.me;
  const mode = view.settings.mode;
  const watchingByChoice = view.players.some((p) => p.id === view.you.id && p.watching);
  // In Balapan the view gives an arrived player where the others are; the board labels it.
  const seesOthers = mode === 'balapan' && me !== null && me.arrived;
  return (
    <>
      <div className="play-sticky">
        <PlayBar round={round} steps={me === null ? 0 : me.route.length - 1} />
      </div>
      <div className="shell screen-grid lg:grid-cols-12">
        <div className="panel panel-tail self-start lg:col-span-5">
          {me === null || !me.arrived ? (
            <div role="status">
              <h1 className="screen-title">{t.play.watchingTitle}</h1>
              <p className="mt-2 text-muted">
                {watchingByChoice ? t.play.watchingByChoice : t.play.watchingBody}
              </p>
            </div>
          ) : (
            <div role="status" data-testid="arrived">
              <h1 className="screen-title flex items-center gap-2 text-go">
                <CheckIcon className="arrived-check" />
                {t.play.arrivedTitle}
              </h1>
              <p className="mt-2 text-muted">{t.play.arrivedBody(me.route.length - 1)}</p>
              {seesOthers && <p className="hint mt-2">{t.play.watchOthersHint}</p>}
              <ol className="route mt-4" aria-label={t.play.route}>
                {me.route.map((title, index) => (
                  <li key={index}>{title}</li>
                ))}
              </ol>
            </div>
          )}
          <div className="mt-6 empty:hidden">
            <Notice />
          </div>
        </div>
        <div className="panel self-start lg:col-span-6 lg:col-start-7">
          {round.teamRelays !== null ? (
            <>
              <TeamProgress relays={round.teamRelays} />
              <EndRoundButton view={view} />
            </>
          ) : (
            <Board
              rows={round.board}
              players={view.players}
              youId={view.you.id}
              showArticles={seesOthers || mode === 'tim-lawan-waktu' || mode === 'tim-lawan-tim'}
              articleLabel={seesOthers ? t.board.currentlyAt : undefined}
              byTeam={mode === 'tim-lawan-tim'}
            >
              <EndRoundButton view={view} />
            </Board>
          )}
        </div>
      </div>
    </>
  );
}

export function Playing({ view, round }: { view: ClientView; round: RoundView }) {
  if (round.relay !== null)
    return <RelayReader key={round.index} view={view} round={round} relay={round.relay} />;
  const me = round.me;
  const dropped = round.board.some((row) => row.playerId === view.you.id && row.dropped);
  if (me === null || me.arrived || dropped) return <Spectator view={view} round={round} />;
  return <Reader key={round.index} view={view} round={round} me={me} />;
}
