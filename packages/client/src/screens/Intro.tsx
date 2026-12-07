import type { ClientView, RoundView } from '@wiki-sprint/shared';
import { useRemainingMs } from '../state/clock';
import { t } from '../text/id';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

export function Intro({ view, round }: { view: ClientView; round: RoundView }) {
  const left = Math.ceil(useRemainingMs(round.introEndsAt) / 1000);
  const setTeam = useSetTeam();
  const lastRound = round.index === view.settings.roundCount - 1;
  return (
    <div className="shell pt-10 md:pt-16">
      <div className="max-w-3xl">
        <div className="flex flex-wrap items-center gap-3">
          <p className="label">{t.intro.round(round.index + 1, view.settings.roundCount)}</p>
          <p className="tag" data-testid="intro-difficulty">
            {t.difficulties[round.difficulty]}
          </p>
        </div>
        <h1 className="sr-only">{t.intro.round(round.index + 1, view.settings.roundCount)}</h1>
        <dl className="mt-8 grid gap-6 border-t border-ink pt-6">
          <div>
            <dt className="label">{t.intro.from}</dt>
            <dd className="intro-title mt-2" data-testid="intro-start">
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
        <p className="mt-10 flex items-baseline gap-4 border-t border-line pt-6" role="timer">
          <span className="label">{t.intro.startsIn}</span>
          <span className="num text-5xl leading-none" data-testid="intro-countdown">
            {left}
          </span>
        </p>
        {lastRound && view.settings.roundCount > 1 && view.settings.mode === 'balapan' && (
          <p className="hint mt-4">{t.intro.doublePoints}</p>
        )}
        {view.settings.mode === 'tim-lawan-tim' && (
          <section className="mt-10" aria-labelledby="intro-lineup">
            <h2 id="intro-lineup" className="label mb-3">
              {t.teams.lineup}
            </h2>
            <TeamColumns view={view} onSetTeam={setTeam} />
          </section>
        )}
      </div>
    </div>
  );
}
