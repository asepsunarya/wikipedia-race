import type { ClientView, RelayView, RoundView } from '@wiki-sprint/shared';
import { RelayPanel } from '../components/RelayPanel';
import { FinalResult } from '../screens/FinalResult';
import { ArticleColumn, EndRoundButton, NavProblem, useRelayNavigation } from '../screens/Playing';
import { RoundResult } from '../screens/RoundResult';
import { LAST_SECONDS_MS, formatClock, useRemainingMs } from '../state/clock';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { PresenterBoard } from './PresenterBoard';
import { PresenterLobby } from './PresenterLobby';
import { PresenterNotice } from './PresenterNotice';

function phaseLine(view: ClientView): string {
  switch (view.phase) {
    case 'lobby':
      return `${t.modes[view.settings.mode]} · ${t.presenter.rounds(view.settings.roundCount)}`;
    case 'intro':
    case 'playing':
    case 'round-result': {
      const index = view.round?.index ?? view.outcomes.length - 1;
      return t.intro.round(index + 1, view.settings.roundCount);
    }
    case 'final':
      return t.modes[view.settings.mode];
  }
}

/** The ink band across the top; outside the lobby it keeps the room code in view for latecomers. */
function Band({ view }: { view: ClientView }) {
  return (
    <header className="band">
      <div className="shell p-band">
        <p className="wordmark">{t.wordmark}</p>
        <div className="p-band-info">
          <p>{phaseLine(view)}</p>
          {view.phase !== 'lobby' && (
            <p className="flex items-baseline gap-3">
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
      <h1 className="sr-only">{t.intro.round(round.index + 1, view.settings.roundCount)}</h1>
      <div>
        <p className="tag p-tagline" data-testid="intro-difficulty">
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
        {lastRound && view.settings.roundCount > 1 && view.settings.mode === 'balapan' && (
          <p className="p-hint">{t.intro.doublePoints}</p>
        )}
      </div>
      <p className="p-countdown" role="timer">
        <span className="label">{t.intro.startsIn}</span>
        <span className="num p-countdown-value" data-testid="intro-countdown">
          {left}
        </span>
      </p>
    </div>
  );
}

function PresenterTimer({ endsAt }: { endsAt: number }) {
  const left = useRemainingMs(endsAt);
  return (
    <p className="p-timer">
      <span className="label">{t.play.timer}</span>
      <span
        className={`num p-timer-value${left <= LAST_SECONDS_MS ? ' is-stop' : ''}`}
        data-testid="presenter-timer"
        role="timer"
      >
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
          <p className="label">{t.play.target}</p>
          <p>
            <span className="target-sign p-title" data-testid="presenter-target">
              {round.pair.target}
            </span>
          </p>
          <p className="p-from">
            {t.presenter.from} {round.pair.start}
          </p>
        </div>
        {round.endsAt !== null && <PresenterTimer endsAt={round.endsAt} />}
      </div>
      <section aria-labelledby="presenter-board-heading">
        <div className="p-board-head">
          <h2 id="presenter-board-heading" className="label">
            {t.board.heading}
          </h2>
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
      <div className="min-w-0">
        <NavProblem {...navigation} />
        <ArticleColumn nav={navigation.nav} />
      </div>
      <aside className="p-relay-side">
        <div className="p-dest">
          <p className="label">{t.play.target}</p>
          <p>
            <span className="target-sign p-title" data-testid="presenter-target">
              {round.pair.target}
            </span>
          </p>
        </div>
        <div className="p-relay-stats">
          {round.endsAt !== null && <PresenterTimer endsAt={round.endsAt} />}
          <p className="p-timer">
            <span className="label">{t.play.steps}</span>
            <span className="num p-timer-value" data-testid="steps">
              {relay.steps}
            </span>
          </p>
          <EndRoundButton view={view} className="" />
        </div>
        <RelayPanel
          relay={relay}
          players={view.players}
          youId={view.you.id}
          clockOffsetMs={clockOffsetMs}
          access={{ role: 'onlooker' }}
          nameTestId="presenter-name"
        />
        <PresenterNotice className="" />
      </aside>
    </div>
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
      return view.round && <PresenterPlaying view={view} round={view.round} />;
    case 'round-result':
      return <RoundResult view={view} />;
    case 'final':
      return <FinalResult view={view} />;
  }
}

/**
 * The host's device as the room's big screen: titles, board and results, sized to be read
 * from across the room. Only the relay shows an article, the one the whole team shares.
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
