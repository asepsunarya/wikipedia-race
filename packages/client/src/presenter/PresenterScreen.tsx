import type { ClientView, RelayView, RoundView, TeamRelayView } from '@wiki-sprint/shared';
import { RelayPanel } from '../components/RelayPanel';
import { FinalResult } from '../screens/FinalResult';
import { ArticleColumn, EndRoundButton, NavProblem, useRelayNavigation } from '../screens/Playing';
import { RoundResult } from '../screens/RoundResult';
import { ClockIcon } from '../components/icons';
import { BannedLine, FindLine } from '../components/reader';
import { Wordmark } from '../components/Logo';
import { LAST_SECONDS_MS, formatClock, useRemainingMs } from '../state/clock';
import { useSession } from '../state/store';
import { lobbyLine, modeLine, t } from '../text/id';
import { PresenterBoard } from './PresenterBoard';
import { PresenterLobby } from './PresenterLobby';
import { PresenterNotice } from './PresenterNotice';
import { PresenterTeamRelay } from './PresenterTeamRelay';
import { RouteReplay } from './RouteReplay';

function phaseLine(view: ClientView): string {
  switch (view.phase) {
    case 'lobby':
      return lobbyLine(view.settings);
    case 'intro':
    case 'playing':
    case 'round-result': {
      const index = view.round?.index ?? view.outcomes.length - 1;
      return t.intro.round(index + 1, view.settings.roundCount);
    }
    case 'final':
      return modeLine(view.settings);
  }
}

/** The bar across the top; outside the lobby it keeps the room code in view for latecomers. */
function Band({ view }: { view: ClientView }) {
  return (
    <header className="topbar">
      <div className="shell p-band">
        <Wordmark />
        <div className="p-band-info">
          <p className="info-pill">{phaseLine(view)}</p>
          {view.phase !== 'lobby' && (
            <p className="code-pill">
              <span className="label">{t.lobby.roomLabel}</span>
              <span className="num p-band-code">{view.code}</span>
            </p>
          )}
        </div>
      </div>
    </header>
  );
}

function PresenterIntro({ view, round }: { view: ClientView; round: RoundView }) {
  const left = Math.ceil(useRemainingMs(round.introEndsAt) / 1000);
  const lastRound = round.index === view.settings.roundCount - 1;
  return (
    <div className="shell p-intro">
      <div className="panel panel-tail p-intro-card">
        <h1 className="panel-tag">{t.intro.round(round.index + 1, view.settings.roundCount)}</h1>
        <p className="tag p-tagline panel-corner" data-testid="intro-difficulty">
          {t.difficulties[round.difficulty]}
        </p>
        <dl className="p-route">
          <div className="p-route-row">
            <dt className="label">{t.intro.from}</dt>
            <dd className="p-title" data-testid="intro-start">
              {round.pair.start}
            </dd>
          </div>
          <div className="p-route-row">
            <dt className="label">{t.intro.to}</dt>
            <dd>
              <span className="target-sign p-title" data-testid="presenter-target">
                {round.pair.target}
              </span>
            </dd>
          </div>
        </dl>
        {round.banned.length > 0 && (
          <p className="p-route-row p-banned">
            <span className="label">{t.intro.banned}</span>
            <span className="banned-titles" data-testid="presenter-banned">
              {round.banned.join(', ')}
            </span>
          </p>
        )}
        {!round.findAllowed && (
          <p className="p-route-row p-banned p-find">
            <span className="banned-titles" data-testid="presenter-find">
              {t.play.findForbidden}
            </span>
          </p>
        )}
        {lastRound && view.settings.roundCount > 1 && view.settings.mode === 'balapan' && (
          <p className="p-hint">{t.intro.doublePoints}</p>
        )}
      </div>
      <p className="p-countdown" role="timer">
        <span className="label">{t.intro.startsIn}</span>
        <span className="num count-badge p-countdown-value" data-testid="intro-countdown">
          {left}
        </span>
      </p>
    </div>
  );
}

function PresenterTimer({ endsAt }: { endsAt: number }) {
  const left = useRemainingMs(endsAt);
  return (
    <p className={`timer-pill p-timer${left <= LAST_SECONDS_MS ? ' is-stop' : ''}`}>
      <ClockIcon />
      <span className="sr-only">{t.play.timer}</span>
      <span className="num" data-testid="presenter-timer" role="timer">
        {formatClock(left)}
      </span>
    </p>
  );
}

function PresenterPlaying({ view, round }: { view: ClientView; round: RoundView }) {
  const arrived = round.board.filter((row) => row.arrived).length;
  // Per team, each column carries its own arrived count.
  const byTeam = view.settings.mode === 'tim-lawan-tim';
  return (
    <div className="shell p-play">
      <h1 className="sr-only">{t.intro.round(round.index + 1, view.settings.roundCount)}</h1>
      <div className="p-head">
        <div className="p-dest">
          <p className="ribbon p-ribbon">
            <span className="ribbon-label">{t.play.target}</span>
            <span className="ribbon-title" data-testid="presenter-target">
              {round.pair.target}
            </span>
          </p>
          <p className="p-from">
            {t.presenter.from} {round.pair.start}
          </p>
          <BannedLine banned={round.banned} className="p-from p-banned-line" />
          <FindLine allowed={round.findAllowed} className="p-from p-banned-line" />
        </div>
        {round.endsAt !== null && <PresenterTimer endsAt={round.endsAt} />}
      </div>
      <section className="panel p-board-panel" aria-labelledby="presenter-board-heading">
        <h2 id="presenter-board-heading" className="panel-tag">
          {t.board.heading}
        </h2>
        <div className="p-board-head">
          {!byTeam && (
            <p className="p-sub">{t.presenter.arrivedCount(arrived, round.board.length)}</p>
          )}
          <EndRoundButton view={view} className="ml-auto" />
        </div>
        <PresenterBoard
          rows={round.board}
          players={view.players}
          showArticles={
            view.settings.mode === 'tim-lawan-waktu' || view.settings.mode === 'tim-lawan-tim'
          }
          byTeam={byTeam}
        />
      </section>
      <PresenterNotice className="mt-6" />
    </div>
  );
}

/**
 * The team relay: the target and the round clock on top, then both teams side by side, with the
 * host's End round in the panel's head as on the board.
 */
function PresenterTeamRelayRound({
  view,
  round,
  relays,
}: {
  view: ClientView;
  round: RoundView;
  relays: TeamRelayView[];
}) {
  const clockOffsetMs = useSession((s) => s.clockOffsetMs);
  return (
    <div className="shell p-play p-team-play">
      <h1 className="sr-only">{t.intro.round(round.index + 1, view.settings.roundCount)}</h1>
      <div className="p-head">
        <div className="p-dest">
          <p className="ribbon p-ribbon">
            <span className="ribbon-label">{t.play.target}</span>
            <span className="ribbon-title" data-testid="presenter-target">
              {round.pair.target}
            </span>
          </p>
          <p className="p-from">
            {t.presenter.from} {round.pair.start}
          </p>
          <BannedLine banned={round.banned} className="p-from p-banned-line" />
          <FindLine allowed={round.findAllowed} className="p-from p-banned-line" />
        </div>
        {round.endsAt !== null && <PresenterTimer endsAt={round.endsAt} />}
      </div>
      <section className="panel p-board-panel" aria-labelledby="presenter-relays-heading">
        <h2 id="presenter-relays-heading" className="panel-tag">
          {t.presenter.teamRelayHeading}
        </h2>
        <div className="p-board-head">
          <EndRoundButton view={view} className="ml-auto" />
        </div>
        <PresenterTeamRelay relays={relays} players={view.players} clockOffsetMs={clockOffsetMs} />
      </section>
      <PresenterNotice className="mt-6" />
    </div>
  );
}

/**
 * The relay on the big screen: the shared article on the left; the target, the clocks, whose
 * turn it is and the suggestions on the right, with the host's End round always in view.
 */
function PresenterRelay({
  view,
  round,
  relay,
}: {
  view: ClientView;
  round: RoundView;
  relay: RelayView;
}) {
  const navigation = useRelayNavigation(relay);
  const clockOffsetMs = useSession((s) => s.clockOffsetMs);
  return (
    <div className="shell p-relay">
      <h1 className="sr-only">{t.intro.round(round.index + 1, view.settings.roundCount)}</h1>
      <div className="p-relay-read">
        <NavProblem {...navigation} />
        <ArticleColumn nav={navigation.nav} />
      </div>
      <aside className="p-relay-side">
        <div className="p-dest">
          <p className="ribbon p-ribbon">
            <span className="ribbon-label">{t.play.target}</span>
            <span className="ribbon-title" data-testid="presenter-target">
              {round.pair.target}
            </span>
          </p>
          <BannedLine banned={round.banned} className="p-from p-banned-line" />
          <FindLine allowed={round.findAllowed} className="p-from p-banned-line" />
        </div>
        <div className="p-relay-stats">
          {round.endsAt !== null && <PresenterTimer endsAt={round.endsAt} />}
          <p className="stat-pill p-stat">
            <span className="stat-label">{t.play.steps}</span>
            <span className="num stat-value" data-testid="steps">
              {relay.steps}
            </span>
          </p>
          <EndRoundButton view={view} className="" />
        </div>
        <div className="panel p-relay-panel">
          <RelayPanel
            screen
            relay={relay}
            players={view.players}
            youId={view.you.id}
            clockOffsetMs={clockOffsetMs}
            access={{ role: 'onlooker' }}
            nameTestId="presenter-name"
          />
        </div>
        <PresenterNotice className="" />
      </aside>
    </div>
  );
}

/** The round result as everyone sees it, with the replay of the routes above it. */
function PresenterRoundResult({ view }: { view: ClientView }) {
  const outcome = view.outcomes.at(-1);
  return (
    <>
      {outcome !== undefined && (
        <RouteReplay key={outcome.index} outcome={outcome} players={view.players} />
      )}
      <RoundResult view={view} />
    </>
  );
}

function Stage({ view }: { view: ClientView }) {
  switch (view.phase) {
    case 'lobby':
      return <PresenterLobby view={view} />;
    case 'intro':
      return view.round && <PresenterIntro view={view} round={view.round} />;
    case 'playing':
      if (view.round?.relay)
        return (
          <PresenterRelay
            key={view.round.index}
            view={view}
            round={view.round}
            relay={view.round.relay}
          />
        );
      if (view.round?.teamRelays)
        return (
          <PresenterTeamRelayRound view={view} round={view.round} relays={view.round.teamRelays} />
        );
      return view.round && <PresenterPlaying view={view} round={view.round} />;
    case 'round-result':
      return <PresenterRoundResult view={view} />;
    case 'final':
      return <FinalResult view={view} />;
  }
}

/**
 * A device as the room's big screen, the host's own or one the host designated: titles, board and results, sized to be read
 * from across the room. Only the relay shows an article, the one the whole team shares; the
 * team relay shows both teams' titles and no article.
 */
export function PresenterScreen({ view }: { view: ClientView }) {
  return (
    <div className="presenter" data-testid="presenter">
      <Band view={view} />
      <div className="p-stage">
        <Stage view={view} />
      </div>
    </div>
  );
}
