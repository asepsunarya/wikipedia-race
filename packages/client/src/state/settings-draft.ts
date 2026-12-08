import {
  BANNED_MAX,
  ROUND_COUNT_MAX,
  backAllowedBy,
  defaultRoundConfig,
  defaultTimerSec,
  effectiveBans,
  isArticleTitle,
  isEndpoint,
  normalizeTitle,
  TIMER_MAX_SEC,
  TIMER_MIN_SEC,
  TIMER_STEP_SEC,
  sameTitle,
} from '@wiki-sprint/shared';
import type {
  ArticlePair,
  Difficulty,
  Mode,
  RoundConfig,
  SessionSettings,
  SettingsView,
  ThemeInfo,
} from '@wiki-sprint/shared';
import { ArticleError } from '../article/api';
import type { Article } from '../article/api';

export type PairRejection = 'same' | 'start-missing' | 'target-missing' | 'unreachable';
export type PairCheck = { ok: true; pair: ArticlePair } | { ok: false; reason: PairRejection };

export function toSettings(view: SettingsView): SessionSettings {
  return {
    mode: view.mode,
    roundCount: view.roundCount,
    perRound: view.perRound,
    turnSec: view.turnSec,
    teamPlay: view.teamPlay,
    theme: view.theme?.id ?? null,
    hints: view.hints,
    capacity: view.capacity,
    autoAdvance: view.autoAdvance,
    rounds: view.rounds.map((round) => ({
      difficulty: round.difficulty,
      timerSec: round.timerSec,
      pair: round.pair,
      back: round.back,
      find: round.find,
      banned: round.banned,
    })),
  };
}

/**
 * What the panel shows for settings the host has chosen and the server has not confirmed yet.
 * The settings hold a theme by its id; `themes` is where its name comes from.
 */
export function previewView(
  s: SessionSettings,
  themes: readonly Pick<ThemeInfo, 'id' | 'name'>[] = [],
): SettingsView {
  const theme = themes.find((candidate) => candidate.id === s.theme);
  return {
    mode: s.mode,
    roundCount: s.roundCount,
    perRound: s.perRound,
    turnSec: s.turnSec,
    teamPlay: s.teamPlay,
    theme: s.theme === null ? null : { id: s.theme, name: theme?.name ?? s.theme },
    hints: s.hints,
    capacity: s.capacity,
    autoAdvance: s.autoAdvance,
    rounds: s.rounds.map((round) => ({
      difficulty: round.difficulty,
      timerSec: round.timerSec,
      effectiveTimerSec: round.timerSec ?? defaultTimerSec(s.mode, round.difficulty, s.teamPlay),
      pairKind: round.pair === null ? 'random' : 'custom',
      pair: round.pair,
      back: round.back,
      backAllowed: backAllowedBy(round),
      find: round.find,
      bannedCount: round.banned.length,
      banned: round.banned,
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
    a.theme === b.theme &&
    a.hints === b.hints &&
    a.capacity === b.capacity &&
    a.autoAdvance === b.autoAdvance &&
    a.rounds.length === b.rounds.length &&
    a.rounds.every((round, i) => {
      const other = b.rounds[i]!;
      return (
        round.difficulty === other.difficulty &&
        round.timerSec === other.timerSec &&
        round.pair?.start === other.pair?.start &&
        round.pair?.target === other.pair?.target &&
        round.back === other.back &&
        round.find === other.find &&
        round.banned.length === other.banned.length &&
        round.banned.every((title, at) => title === other.banned[at])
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
  while (rounds.length < count) rounds.push(defaultRoundConfig());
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
 * A round that keeps a hand-picked pair never takes a ban on that pair's start or target.
 */
export function withPerRound(
  s: SessionSettings,
  perRound: boolean,
  firstEditable = 0,
): SessionSettings {
  const source = s.rounds[perRound ? 0 : firstEditable];
  if (source === undefined) return { ...s, perRound };
  const shared = {
    difficulty: source.difficulty,
    timerSec: source.timerSec,
    back: source.back,
    find: source.find,
  };
  const bansFor = (round: RoundConfig): string[] =>
    perRound && round.pair !== null ? effectiveBans(source.banned, round.pair) : source.banned;
  return {
    ...s,
    perRound,
    rounds: s.rounds.map((round, i) =>
      i >= firstEditable || (!perRound && i === 0)
        ? { ...round, ...shared, banned: bansFor(round) }
        : round,
    ),
  };
}

/**
 * The difficulties of the rounds still to play that the theme has no pairs for, each with the
 * difficulty its pairs come from instead. A round with a hand-picked pair draws nothing.
 */
export function themeFallbacks(
  settings: SettingsView,
  theme: ThemeInfo,
  firstEditable = 0,
): { wanted: Difficulty; used: Difficulty }[] {
  const drawn = settings.perRound
    ? settings.rounds.filter((round, i) => i >= firstEditable && round.pairKind === 'random')
    : settings.rounds.slice(0, 1);
  const wanted = [...new Set(drawn.map((round) => round.difficulty))];
  return wanted.flatMap((difficulty) => {
    const used = theme.fallbacks[difficulty];
    return used === undefined ? [] : [{ wanted: difficulty, used }];
  });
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

export type BanRejection =
  'full' | 'duplicate' | 'endpoint' | 'missing' | 'not-article' | 'unreachable';
export type BanCheck = { ok: true; title: string } | { ok: false; reason: BanRejection };

/**
 * Loads the article to prove it exists and to learn its canonical title (after redirects),
 * which is the title a player's move onto it carries. Refused: a fourth title, one that is not
 * an article of the main namespace, one already forbidden, and the start or target of the pair
 * the host picked for the round.
 */
export async function validateBan(
  typed: string,
  round: { banned: readonly string[]; pair: ArticlePair | null },
  namespaces: readonly string[],
  load: (title: string) => Promise<Article>,
): Promise<BanCheck> {
  if (round.banned.length >= BANNED_MAX) return { ok: false, reason: 'full' };
  if (!isArticleTitle(typed, namespaces)) return { ok: false, reason: 'not-article' };
  let title: string;
  try {
    title = normalizeTitle((await load(typed)).title);
  } catch (error) {
    const missing = error instanceof ArticleError && error.kind === 'missing';
    return { ok: false, reason: missing ? 'missing' : 'unreachable' };
  }
  if (!isArticleTitle(title, namespaces)) return { ok: false, reason: 'not-article' };
  if (round.banned.some((banned) => sameTitle(banned, title)))
    return { ok: false, reason: 'duplicate' };
  if (round.pair !== null && isEndpoint(round.pair, title))
    return { ok: false, reason: 'endpoint' };
  return { ok: true, title };
}
