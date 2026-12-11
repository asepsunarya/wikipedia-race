import { useEffect, useRef, useState } from 'react';
import { sameTitle } from '@wiki-sprint/shared';
import type { ClientView, MoveMessage, PlayerId, RelayView, RoundView } from '@wiki-sprint/shared';
import { createNavigator } from '../article/navigator';
import type { NavState, Navigator, ServerPosition } from '../article/navigator';
import { Board } from '../components/Board';
import { HintButton, HintLine, useHint } from '../components/Hint';
import type { HintControl } from '../components/Hint';
import { RelayPanel, relayRole } from '../components/RelayPanel';
import { RivalStrip, TeamProgress } from '../components/TeamRelay';
import { useScrollClearance } from '../components/scroll-clearance';
import { ArrowLeftIcon, CheckIcon } from '../components/icons';
import {
  ArticleColumn,
  BannedLine,
  EndRoundButton,
  FindLine,
  NavProblem,
  Notice,
  Timer,
  articles,
} from '../components/reader';
import type { Navigation } from '../components/reader';
import type { ClientAck } from '../state/connection';
import { useSession } from '../state/store';
import { noticeText, relayNoticeText, t } from '../text/id';
import { useReportReading } from '../watch/report';
import { followTarget, pickTarget, watchable } from '../watch/target';
import { Watching } from './Watching';

export { ArticleColumn, EndRoundButton, NavProblem } from '../components/reader';

async function sendMove(move: MoveMessage): Promise<ClientAck> {
  // The navigator re-syncs after a failed move, so the store shows no notice for it; only the
  // step limit and a forbidden article, which no retry can get past, are explained.
  // The notice about a forbidden article is about the click before this one.
  if (useSession.getState().notice === t.play.bannedMove) useSession.setState({ notice: null });
  const ack = await useSession.getState().send('move', move, { quiet: true });
  if (!ack.ok && (ack.reason === 'step-limit' || ack.reason === 'banned-article'))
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
      <BannedLine banned={round.banned} className="shell banned-line" />
      <FindLine allowed={round.findAllowed} className="shell banned-line" />
    </div>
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

/**
 * Target, timer and steps, then Back, the hint where the round has one, the trail and any
 * problem; it stays at the top.
 */
function ReaderHead({
  round,
  steps,
  trail,
  canGoBack,
  navigation,
  hint,
}: {
  round: RoundView;
  steps: number;
  trail: string[];
  canGoBack: boolean;
  navigation: Navigation;
  hint?: { control: HintControl; used: boolean; ready: boolean };
}) {
  const { nav, navigator } = navigation;
  const previous = trail.at(-2);
  const hintBusy = hint?.control.state.kind === 'looking';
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
              disabled={nav.pending !== null || hintBusy}
              onClick={() => {
                if (hint?.control.busy() !== true) void navigator?.back(previous);
              }}
            >
              <ArrowLeftIcon />
              {t.play.back}
            </button>
          )}
          {hint !== undefined && (
            <HintButton hint={hint.control} used={hint.used} ready={hint.ready} />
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
        {hint !== undefined && (
          <div className="shell empty:hidden">
            <HintLine hint={hint.control} ready={hint.ready} />
          </div>
        )}
      </div>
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
  const column = useRef<HTMLDivElement>(null);
  const at = me.trail.at(-1);
  // Only the article the server has the player on is reported, under the step count it has.
  const settled =
    nav.pending === null &&
    nav.article !== null &&
    at !== undefined &&
    sameTitle(nav.article.title, at);
  useReportReading(column, me.route.length - 1, settled);
  const step = me.route.length - 1;
  const hintUsed = round.board.some((row) => row.playerId === view.you.id && row.hinted);
  const hint = useHint({
    round: round.index,
    step,
    target: round.pair.target,
    article: settled ? nav.article : null,
    previous: me.route.at(-2),
    banned: round.banned,
    used: hintUsed,
  });
  return (
    <>
      <ReaderHead
        round={round}
        steps={me.route.length - 1}
        trail={me.trail}
        canGoBack={round.backAllowed}
        navigation={navigation}
        hint={round.hints ? { control: hint, used: hintUsed, ready: settled } : undefined}
      />
      <div className="shell play-grid">
        <ArticleColumn
          ref={column}
          nav={nav}
          onFollow={(title) => {
            // The link a hint is being found for belongs to this article: the player stays on it.
            if (!hint.busy()) void navigator?.follow(title);
          }}
          highlight={hint.state.kind === 'shown' ? hint.state.title : null}
        />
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
  const arrivedSeesOthers = mode === 'balapan' && me !== null && me.arrived;
  // It gives the same, from the start, to a member who was marked as watching before the round.
  const seesOthers =
    arrivedSeesOthers || (mode === 'balapan' && watchingByChoice && !view.you.participating);
  // Whoever has nothing to do and is given the article of someone still racing watches them live.
  const candidates = watchable(round, view.players, view.you.id);
  const [chosen, setChosen] = useState<PlayerId | null>(null);
  const target = followTarget(chosen, candidates, Math.random);
  if (target !== chosen) setChosen(target);
  const status = (
    <>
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
          {arrivedSeesOthers && <p className="hint mt-2">{t.play.watchOthersHint}</p>}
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
    </>
  );
  const board =
    round.teamRelays !== null ? (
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
    );
  if (target !== null)
    return (
      <Watching
        view={view}
        round={round}
        targetId={target}
        onSwitch={
          candidates.length > 1
            ? () => setChosen(pickTarget(candidates, Math.random, target))
            : null
        }
        candidates={candidates}
        onPick={setChosen}
        clock={round.endsAt !== null && <Timer endsAt={round.endsAt} />}
      >
        <div className="panel">{board}</div>
        <div className="panel">{status}</div>
      </Watching>
    );
  return (
    <>
      <div className="play-sticky">
        <PlayBar round={round} steps={me === null ? 0 : me.route.length - 1} />
      </div>
      <div className="shell screen-grid lg:grid-cols-12">
        <div className="panel panel-tail self-start lg:col-span-5">{status}</div>
        <div className="panel self-start lg:col-span-6 lg:col-start-7">{board}</div>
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
