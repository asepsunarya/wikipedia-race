import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { BANNED_MAX, defaultTimerSec } from '@wiki-sprint/shared';
import type {
  BackRule,
  Difficulty,
  FindRule,
  RoundConfig,
  RoundConfigView,
  SettingsView,
} from '@wiki-sprint/shared';
import { formatTimer, timerOptions } from '../../state/settings-draft';
import { t } from '../../text/id';
import { BanAdder } from './BanAdder';
import { PairPicker } from './PairPicker';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'professional'];
const BACK_RULES: BackRule[] = ['ikut', 'boleh', 'tidak'];
const FIND_RULES: FindRule[] = ['boleh', 'tidak'];
const TIMERS = timerOptions();

/** What a round changes from the usual, in a few words: its own Back rule, no finding, its bans. */
export function roundMarks(round: RoundConfigView): string[] {
  return [
    ...(round.back === 'ikut' ? [] : [t.settings.backTag(round.backAllowed)]),
    ...(round.find === 'boleh' ? [] : [t.settings.findTag]),
    ...(round.bannedCount === 0 ? [] : [t.settings.bannedTag(round.bannedCount)]),
  ];
}

export function articleText(round: RoundConfigView, shared: boolean): string {
  if (round.pairKind === 'random') return t.settings.randomPair;
  if (round.pair === null || shared) return t.settings.hostPair;
  return `${round.pair.start} → ${round.pair.target}`;
}

type SelectProps = {
  rowHeadingId: string;
  label: string;
  value: string;
  describedBy?: string;
  onChange: (value: string) => void;
  children: ReactNode;
};

function RowSelect({ rowHeadingId, label, value, describedBy, onChange, children }: SelectProps) {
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
        aria-describedby={describedBy}
        value={value}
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
  choosable: boolean;
  shared: boolean;
  onChange: (patch: Partial<RoundConfig>) => void;
  /** A picker opens: an edit the server does not see until it is used. */
  onPicker: () => void;
};

function RoundRow({
  position,
  title,
  round,
  defaultTimer,
  choosable,
  shared,
  onChange,
  onPicker,
}: RowProps) {
  const headingId = useId();
  const [picking, setPicking] = useState(false);
  const [banning, setBanning] = useState(false);
  const backHintId = useId();
  const findHintId = useId();
  const full = round.banned.length >= BANNED_MAX;
  return (
    <li className="round-row" data-testid={`round-${position}`}>
      <div className="round-head">
        <h3 id={headingId} className="round-title">
          {title}
        </h3>
        {choosable &&
          roundMarks(round).map((mark) => (
            <span key={mark} className="round-mark" data-testid="round-mark">
              {mark}
            </span>
          ))}
      </div>
      <div className="round-controls">
        <RowSelect
          rowHeadingId={headingId}
          label={t.settings.difficulty}
          value={round.difficulty}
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
          onChange={(value) => onChange({ timerSec: value === '' ? null : Number(value) })}
        >
          <option value="">{t.settings.timerDefault(formatTimer(defaultTimer))}</option>
          {TIMERS.map((sec) => (
            <option key={sec} value={sec}>
              {formatTimer(sec)}
            </option>
          ))}
        </RowSelect>
        <RowSelect
          rowHeadingId={headingId}
          label={t.settings.back}
          value={round.back}
          describedBy={backHintId}
          onChange={(value) => onChange({ back: value as BackRule })}
        >
          {BACK_RULES.map((rule) => (
            <option key={rule} value={rule}>
              {t.settings.backOptions[rule]}
            </option>
          ))}
        </RowSelect>
        <RowSelect
          rowHeadingId={headingId}
          label={t.settings.find}
          value={round.find}
          describedBy={round.find === 'tidak' ? findHintId : undefined}
          onChange={(value) => onChange({ find: value as FindRule })}
        >
          {FIND_RULES.map((rule) => (
            <option key={rule} value={rule}>
              {t.settings.findOptions[rule]}
            </option>
          ))}
        </RowSelect>
      </div>
      <p id={backHintId} className="hint" data-testid="back-hint">
        {t.settings.backHint(t.difficulties[round.difficulty], round.backAllowed)}
      </p>
      {round.find === 'tidak' && (
        <p id={findHintId} className="hint" data-testid="find-hint">
          {t.settings.findHint}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 break-words">
          <span className="label mr-2">{t.settings.article}</span>
          <span className="font-medium">{articleText(round, shared)}</span>
        </p>
        {choosable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              aria-expanded={picking}
              onClick={() => {
                onPicker();
                setPicking(true);
              }}
            >
              {t.settings.choosePair}
            </button>
            {round.pairKind === 'custom' && (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => onChange({ pair: null })}
              >
                {t.settings.clearPair}
              </button>
            )}
          </div>
        )}
      </div>
      <div data-testid="banned-setting">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="ban-list">
            <span className="label">{t.settings.banned}</span>
            {round.banned.length === 0 && <span className="hint">{t.settings.bannedNone}</span>}
            {round.banned.map((banned) => (
              <span key={banned} className="ban-chip" data-testid="ban-chip">
                {banned}
                <button
                  type="button"
                  className="ban-remove"
                  aria-label={t.settings.bannedRemove(banned)}
                  onClick={() =>
                    onChange({ banned: round.banned.filter((other) => other !== banned) })
                  }
                >
                  <span aria-hidden="true">×</span>
                </button>
              </span>
            ))}
          </div>
          {!full && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              aria-expanded={banning}
              onClick={() => {
                onPicker();
                setBanning(true);
              }}
            >
              {t.settings.bannedAdd}
            </button>
          )}
        </div>
        <p className="hint mt-1">{full ? t.settings.bannedFull : t.settings.bannedHint}</p>
        {banning && !full && (
          <BanAdder
            banned={round.banned}
            pair={choosable ? round.pair : null}
            onCancel={() => setBanning(false)}
            onAdd={(banned) => {
              setBanning(false);
              onChange({ banned: [...round.banned, banned] });
            }}
          />
        )}
      </div>
      {picking && (
        <PairPicker
          initial={shared ? null : round.pair}
          shared={shared}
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
  /** Drawn on the room's shared screen: a host-made pair is not shown there. */
  shared: boolean;
  onRound: (index: number, patch: Partial<RoundConfig>) => void;
  onPicker: () => void;
};

export function RoundTable({ settings, firstRound, shared, onRound, onPicker }: TableProps) {
  const indexes = settings.perRound
    ? settings.rounds.map((_, index) => index).filter((index) => index >= firstRound)
    : [0];
  const sharedTitle = firstRound > 0 ? t.settings.nextRounds : t.settings.allRounds;
  return (
    <ol className="round-list" data-testid="rounds">
      {indexes.map((index) => {
        const round = settings.rounds[index]!;
        return (
          <RoundRow
            key={index}
            position={index + 1}
            title={settings.perRound ? t.settings.round(index + 1) : sharedTitle}
            round={round}
            defaultTimer={defaultTimerSec(settings.mode, round.difficulty, settings.teamPlay)}
            choosable={settings.perRound}
            shared={shared}
            onChange={(patch) => onRound(index, patch)}
            onPicker={onPicker}
          />
        );
      })}
    </ol>
  );
}
