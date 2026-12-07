import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultTimerSec } from '@wiki-sprint/shared';
import type { Difficulty, RoundConfig, RoundConfigView, SettingsView } from '@wiki-sprint/shared';
import { formatTimer, timerOptions } from '../../state/settings-draft';
import { t } from '../../text/id';
import { PairPicker } from './PairPicker';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'professional'];
const TIMERS = timerOptions();

function articleText(round: RoundConfigView): string {
  if (round.pairKind === 'random') return t.settings.randomPair;
  return round.pair === null ? t.settings.hostPair : `${round.pair.start} → ${round.pair.target}`;
}

type SelectProps = {
  rowHeadingId: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  children: ReactNode;
};

function RowSelect({ rowHeadingId, label, value, disabled, onChange, children }: SelectProps) {
  const id = useId();
  return (
    <div>
      <label id={`${id}-label`} htmlFor={id} className="label block">
        {label}
      </label>
      <select
        id={id}
        className="field mt-1"
        aria-labelledby={`${rowHeadingId} ${id}-label`}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </div>
  );
}

type RowProps = {
  position: number;
  title: string;
  round: RoundConfigView;
  defaultTimer: number;
  editable: boolean;
  choosable: boolean;
  onChange: (patch: Partial<RoundConfig>) => void;
};

function RoundRow({
  position,
  title,
  round,
  defaultTimer,
  editable,
  choosable,
  onChange,
}: RowProps) {
  const headingId = useId();
  const [picking, setPicking] = useState(false);
  return (
    <li className="round-row" data-testid={`round-${position}`}>
      <h3 id={headingId} className="font-medium">
        {title}
      </h3>
      <div className="round-controls">
        <RowSelect
          rowHeadingId={headingId}
          label={t.settings.difficulty}
          value={round.difficulty}
          disabled={!editable}
          onChange={(value) => onChange({ difficulty: value as Difficulty })}
        >
          {DIFFICULTIES.map((difficulty) => (
            <option key={difficulty} value={difficulty}>
              {t.difficulties[difficulty]}
            </option>
          ))}
        </RowSelect>
        <RowSelect
          rowHeadingId={headingId}
          label={t.settings.timer}
          value={round.timerSec === null ? '' : String(round.timerSec)}
          disabled={!editable}
          onChange={(value) => onChange({ timerSec: value === '' ? null : Number(value) })}
        >
          <option value="">{t.settings.timerDefault(formatTimer(defaultTimer))}</option>
          {TIMERS.map((sec) => (
            <option key={sec} value={sec}>
              {formatTimer(sec)}
            </option>
          ))}
        </RowSelect>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 break-words">
          <span className="label mr-2">{t.settings.article}</span>
          <span className="font-medium">{articleText(round)}</span>
        </p>
        {choosable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={!editable}
              aria-expanded={picking}
              onClick={() => setPicking(true)}
            >
              {t.settings.choosePair}
            </button>
            {round.pairKind === 'custom' && (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                disabled={!editable}
                onClick={() => onChange({ pair: null })}
              >
                {t.settings.clearPair}
              </button>
            )}
          </div>
        )}
      </div>
      {picking && (
        <PairPicker
          initial={round.pair}
          onCancel={() => setPicking(false)}
          onUse={(pair) => {
            setPicking(false);
            onChange({ pair });
          }}
        />
      )}
    </li>
  );
}

type TableProps = {
  settings: SettingsView;
  /** Rounds before this index were played and are not shown. */
  firstRound: number;
  editable: boolean;
  onRound: (index: number, patch: Partial<RoundConfig>) => void;
};

export function RoundTable({ settings, firstRound, editable, onRound }: TableProps) {
  const indexes = settings.perRound
    ? settings.rounds.map((_, index) => index).filter((index) => index >= firstRound)
    : [0];
  const sharedTitle = firstRound > 0 ? t.settings.nextRounds : t.settings.allRounds;
  return (
    <ol className="border-t border-ink" data-testid="rounds">
      {indexes.map((index) => {
        const round = settings.rounds[index]!;
        return (
          <RoundRow
            key={index}
            position={index + 1}
            title={settings.perRound ? t.settings.round(index + 1) : sharedTitle}
            round={round}
            defaultTimer={defaultTimerSec(settings.mode, round.difficulty)}
            editable={editable}
            choosable={settings.perRound}
            onChange={(patch) => onRound(index, patch)}
          />
        );
      })}
    </ol>
  );
}
