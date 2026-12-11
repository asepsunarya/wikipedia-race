import { useEffect, useRef } from 'react';
import type { ClientView, RoundView } from '@wiki-sprint/shared';
import { startJitterMs } from '../article/api';
import { articles } from '../components/reader';
import { useRemainingMs } from '../state/clock';
import { t } from '../text/id';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

/**
 * Loads the round's start article while the intro counts down, so it is there when the clock
 * starts: the clock is the server's and does not wait for a slow load. The load goes through
 * the cache the reader uses; a failure is left for the reader to show and retry. In a crowd
 * each browser waits a random moment first.
 */
function usePrefetchedStart(title: string, players: number, reads: boolean): void {
  // The wait is drawn once per round, whoever joins or leaves the room meanwhile.
  const wait = useRef({ title: '', ms: 0 });
  if (wait.current.title !== title)
    wait.current = { title, ms: startJitterMs(players, Math.random) };
  useEffect(() => {
    if (!reads) return;
    const timer = setTimeout(
      () => void articles.get(title).catch(() => undefined),
      wait.current.ms,
    );
    return () => clearTimeout(timer);
  }, [title, reads]);
}

/** Whoever sits the round out and is given the players' articles opens the start article too. */
function watchesFromStart(view: ClientView, round: RoundView): boolean {
  return view.you.role === 'player' && round.board.some((row) => row.current !== null);
}

export function Intro({ view, round }: { view: ClientView; round: RoundView }) {
  const left = Math.ceil(useRemainingMs(round.introEndsAt) / 1000);
  const setTeam = useSetTeam();
  usePrefetchedStart(
    round.pair.start,
    view.players.length,
    view.you.participating || round.relay !== null || watchesFromStart(view, round),
  );
  const lastRound = round.index === view.settings.roundCount - 1;
  return (
    <div className="shell screen-grid">
      <section className="panel panel-tail intro-panel" aria-labelledby="intro-heading">
        <h1 id="intro-heading" className="panel-tag">
          {t.intro.round(round.index + 1, view.settings.roundCount)}
        </h1>
        <p className="tag panel-corner" data-testid="intro-difficulty">
          {t.difficulties[round.difficulty]}
        </p>
        <dl className="intro-route">
          <div>
            <dt className="label">{t.intro.from}</dt>
            <dd className="intro-title mt-1" data-testid="intro-start">
              {round.pair.start}
            </dd>
          </div>
          <div>
            <dt className="label">{t.intro.to}</dt>
            <dd className="mt-2">
              <span className="target-sign intro-title" data-testid="intro-target">
                {round.pair.target}
              </span>
            </dd>
          </div>
        </dl>
        {round.banned.length > 0 && (
          <p className="intro-banned">
            <span className="label">{t.intro.banned}</span>
            <span className="banned-titles" data-testid="intro-banned">
              {round.banned.join(', ')}
            </span>
          </p>
        )}
        {!round.findAllowed && (
          <p className="intro-banned banned-titles" data-testid="intro-find">
            {t.play.findForbidden}
          </p>
        )}
        <p className="intro-countdown" role="timer">
          <span className="label">{t.intro.startsIn}</span>
          <span className="num count-badge" data-testid="intro-countdown">
            {left}
          </span>
        </p>
        {lastRound && view.settings.roundCount > 1 && view.settings.mode === 'balapan' && (
          <p className="hint mt-4">{t.intro.doublePoints}</p>
        )}
      </section>
      {view.settings.mode === 'tim-lawan-tim' && (
        <section className="panel intro-panel" aria-labelledby="intro-lineup">
          <h2 id="intro-lineup" className="panel-tag">
            {t.teams.lineup}
          </h2>
          <TeamColumns view={view} onSetTeam={setTeam} />
        </section>
      )}
    </div>
  );
}
