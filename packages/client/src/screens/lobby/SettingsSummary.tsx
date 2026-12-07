import { useId } from 'react';
import type { SettingsView } from '@wiki-sprint/shared';
import { formatTimer } from '../../state/settings-draft';
import { t } from '../../text/id';
import { articleText } from './RoundTable';

/** What the host set, as a few lines to read: the guest's view of the settings. */
export function SettingsSummary({ settings }: { settings: SettingsView }) {
  const id = useId();
  const indexes = settings.perRound ? settings.rounds.map((_, index) => index) : [0];
  return (
    <section className="panel" aria-labelledby={`${id}-heading`} data-testid="settings">
      <h2 id={`${id}-heading`} className="panel-tag">
        {t.settings.heading}
      </h2>
      <p className="hint">{t.settings.hint}</p>
      <dl className="settings-summary mt-3">
        <div>
          <dt className="label">{t.settings.mode}</dt>
          <dd data-testid="summary-mode">{t.modes[settings.mode]}</dd>
        </div>
        <div>
          <dt className="label">{t.settings.roundCount}</dt>
          <dd className="num" data-testid="summary-round-count">
            {settings.roundCount}
          </dd>
        </div>
        {settings.mode === 'estafet' && (
          <div>
            <dt className="label">{t.settings.turnSec}</dt>
            <dd data-testid="summary-turn">{t.settings.seconds(settings.turnSec)}</dd>
          </div>
        )}
      </dl>
      <ol className="settings-summary-rounds" data-testid="rounds">
        {indexes.map((index) => {
          const round = settings.rounds[index]!;
          return (
            <li key={index} data-testid={`round-${index + 1}`}>
              <span className="font-medium">
                {settings.perRound ? t.settings.round(index + 1) : t.settings.allRounds}
              </span>
              <span className="text-muted">
                {t.settings.roundLine(
                  t.difficulties[round.difficulty],
                  formatTimer(round.effectiveTimerSec),
                  articleText(round, false),
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
