import type { ClientView, RoundView } from '@wiki-sprint/shared';
import { useRemainingMs } from '../state/clock';
import { t } from '../text/id';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

export function Intro({ view, round }: { view: ClientView; round: RoundView }) {
  const left = Math.ceil(useRemainingMs(round.introEndsAt) / 1000);
  const setTeam = useSetTeam();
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
