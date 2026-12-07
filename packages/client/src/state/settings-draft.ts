import {
  ROUND_COUNT_MAX,
  defaultTimerSec,
  TIMER_MAX_SEC,
  TIMER_MIN_SEC,
  TIMER_STEP_SEC,
  sameTitle,
} from '@wiki-sprint/shared';
import type {
  ArticlePair,
  Mode,
  RoundConfig,
  SessionSettings,
  SettingsView,
} from '@wiki-sprint/shared';
import { ArticleError } from '../article/api';
import type { Article } from '../article/api';

export type PairRejection = 'same' | 'start-missing' | 'target-missing' | 'unreachable';
export type PairCheck = { ok: true; pair: ArticlePair } | { ok: false; reason: PairRejection };

const newRound = (): RoundConfig => ({ difficulty: 'medium', timerSec: null, pair: null });

export function toSettings(view: SettingsView): SessionSettings {
  return {
    mode: view.mode,
    roundCount: view.roundCount,
    perRound: view.perRound,
    turnSec: view.turnSec,
    teamPlay: view.teamPlay,
    rounds: view.rounds.map((round) => ({
      difficulty: round.difficulty,
      timerSec: round.timerSec,
      pair: round.pair,
    })),
  };
}

/** What the panel shows for settings the host has chosen and the server has not confirmed yet. */
export function previewView(s: SessionSettings): SettingsView {
  return {
    mode: s.mode,
    roundCount: s.roundCount,
    perRound: s.perRound,
    turnSec: s.turnSec,
    teamPlay: s.teamPlay,
    rounds: s.rounds.map((round) => ({
      difficulty: round.difficulty,
      timerSec: round.timerSec,
      effectiveTimerSec: round.timerSec ?? defaultTimerSec(s.mode, round.difficulty, s.teamPlay),
      pairKind: round.pair === null ? 'random' : 'custom',
      pair: round.pair,
    })),
  };
}

export function sameSettings(a: SessionSettings, b: SessionSettings): boolean {
  return (
    a.mode === b.mode &&
    a.roundCount === b.roundCount &&
    a.perRound === b.perRound &&
    a.turnSec === b.turnSec &&
    a.teamPlay === b.teamPlay &&
    a.rounds.length === b.rounds.length &&
    a.rounds.every((round, i) => {
      const other = b.rounds[i]!;
      return (
        round.difficulty === other.difficulty &&
        round.timerSec === other.timerSec &&
        round.pair?.start === other.pair?.start &&
        round.pair?.target === other.pair?.target
      );
    })
  );
}

/** Choosing a mode; how the teams play is kept only inside Tim Lawan Tim. */
export function withMode(s: SessionSettings, mode: Mode): SessionSettings {
  return { ...s, mode, teamPlay: mode === 'tim-lawan-tim' ? s.teamPlay : 'serentak' };
}

export function withRoundCount(s: SessionSettings, n: number): SessionSettings {
  const count = Math.min(Math.max(Math.trunc(n), 1), ROUND_COUNT_MAX);
  const rounds = s.rounds.slice(0, count);
  while (rounds.length < count) rounds.push(newRound());
  return { ...s, roundCount: count, rounds };
}

/**
 * Edits one round. `firstEditable` is the number of rounds already played; those keep their
 * configuration. When rounds share one configuration it lives in the first round, so that round
 * and every round still to be played take the change.
 */
export function withRound(
  s: SessionSettings,
  index: number,
  patch: Partial<RoundConfig>,
  firstEditable = 0,
): SessionSettings {
  const edited = (i: number) =>
    s.perRound ? i === index && i >= firstEditable : i === 0 || i >= firstEditable;
  return { ...s, rounds: s.rounds.map((round, i) => (edited(i) ? { ...round, ...patch } : round)) };
}

/**
 * Switching to per-round starts every unplayed round from the shared configuration; switching
 * back makes the next round's configuration the shared one. Played rounds are left alone.
 */
export function withPerRound(
  s: SessionSettings,
  perRound: boolean,
  firstEditable = 0,
): SessionSettings {
  const source = s.rounds[perRound ? 0 : firstEditable];
  if (source === undefined) return { ...s, perRound };
  const shared = { difficulty: source.difficulty, timerSec: source.timerSec };
  return {
    ...s,
    perRound,
    rounds: s.rounds.map((round, i) =>
      i >= firstEditable || (!perRound && i === 0) ? { ...round, ...shared } : round,
    ),
  };
}

export function timerOptions(): number[] {
  const steps = (TIMER_MAX_SEC - TIMER_MIN_SEC) / TIMER_STEP_SEC + 1;
  return Array.from({ length: steps }, (_, i) => TIMER_MIN_SEC + i * TIMER_STEP_SEC);
}

export function formatTimer(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/**
 * Loads both articles to prove they exist and to learn their canonical titles
 * (after redirects). Two titles that name the same article are rejected.
 */
export async function validatePair(
  start: string,
  target: string,
  load: (title: string) => Promise<Article>,
): Promise<PairCheck> {
  if (sameTitle(start, target)) return { ok: false, reason: 'same' };
  const [first, second] = await Promise.allSettled([load(start), load(target)]);
  const missing = (r: PromiseSettledResult<Article>) =>
    r.status === 'rejected' && r.reason instanceof ArticleError && r.reason.kind === 'missing';
  if (
    (first.status === 'rejected' && !missing(first)) ||
    (second.status === 'rejected' && !missing(second))
  )
    return { ok: false, reason: 'unreachable' };
  if (first.status === 'rejected') return { ok: false, reason: 'start-missing' };
  if (second.status === 'rejected') return { ok: false, reason: 'target-missing' };
  if (sameTitle(first.value.title, second.value.title)) return { ok: false, reason: 'same' };
  return { ok: true, pair: { start: first.value.title, target: second.value.title } };
}
