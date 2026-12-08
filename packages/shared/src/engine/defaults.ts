import { normalizeTitle, sameTitle } from '../titles/titles.js';
import type {
  ArticlePair,
  BackRule,
  Capacity,
  Difficulty,
  Mode,
  ResolvedRoundConfig,
  RoundConfig,
  SessionSettings,
  TeamPlay,
} from './types.js';

/** The room sizes a host may choose: how many players a room seats. */
export const CAPACITY_OPTIONS = [8, 20, 50, 100] as const;
export const DEFAULT_CAPACITY: Capacity = 8;
/** The largest room in which players take turns; a relay with a crowd leaves most of it waiting. */
export const TURN_BASED_CAPACITY_MAX: Capacity = 20;
/** Devices that may be a presenter screen in one room, the host's own included. */
export const MAX_PRESENTERS = 3;
export const INTRO_MS = 5_000;
/** How long a round's result shows before "Lanjut otomatis" moves the session on. */
export const AUTO_ADVANCE_MS = 20_000;
export const GRACE_MS = 20_000;
export const RELAY_LOAD_BUFFER_MS = 2_000;
export const ROOM_IDLE_MS = 1_800_000;
/** A room with someone connected is kept, but never longer than this after it was created. */
export const ROOM_MAX_AGE_MS = 12 * 60 * 60_000;
export const TIMER_MIN_SEC = 60;
export const TIMER_MAX_SEC = 600;
export const TIMER_STEP_SEC = 30;
export const TURN_SEC_OPTIONS = [10, 15, 20, 30] as const;
export const ROUND_COUNT_MAX = 10;
/** Articles the host may forbid in one round. */
export const BANNED_MAX = 3;
/** Far above honest play, where every step loads an article; it keeps routes, and views, bounded. */
export const MAX_STEPS_PER_ROUND = 300;

const DEFAULT_TIMER_SEC: Record<Difficulty, number> = {
  easy: 120,
  medium: 180,
  hard: 240,
  professional: 300,
};
const RELAY_EXTRA_SEC = 120;

/** Whether the two teams of Tim Lawan Tim each run a relay. In any other mode the choice is unused. */
export function isTeamRelay(settings: { mode: Mode; teamPlay: TeamPlay }): boolean {
  return settings.mode === 'tim-lawan-tim' && settings.teamPlay === 'estafet';
}

/** A shared position moved one turn at a time: Estafet, and each team in the team relay. */
export function playsByTurns(settings: { mode: Mode; teamPlay: TeamPlay }): boolean {
  return settings.mode === 'estafet' || isTeamRelay(settings);
}

export function isCapacity(value: unknown): value is Capacity {
  return (CAPACITY_OPTIONS as readonly unknown[]).includes(value);
}

/** Whether a room of this size may play this mode: the relays stop at 20 players. */
export function capacityAllowed(
  settings: { mode: Mode; teamPlay: TeamPlay },
  capacity: Capacity,
): boolean {
  return !playsByTurns(settings) || capacity <= TURN_BASED_CAPACITY_MAX;
}

export function defaultTimerSec(
  mode: Mode,
  difficulty: Difficulty,
  teamPlay: TeamPlay = 'serentak',
): number {
  const base = DEFAULT_TIMER_SEC[difficulty];
  return playsByTurns({ mode, teamPlay }) ? base + RELAY_EXTRA_SEC : base;
}

/** A round as it is before the host touches it. */
export function defaultRoundConfig(): RoundConfig {
  return {
    difficulty: 'medium',
    timerSec: null,
    pair: null,
    back: 'ikut',
    find: 'boleh',
    banned: [],
  };
}

/**
 * Whether Back may be used: the host's choice for the round, or, left to follow the difficulty,
 * allowed everywhere but in Professional.
 */
export function backAllowedBy(config: { difficulty: Difficulty; back: BackRule }): boolean {
  return config.back === 'ikut' ? config.difficulty !== 'professional' : config.back === 'boleh';
}

/** Whether `title` is the start or the target of the pair; neither can ever be forbidden. */
export function isEndpoint(pair: ArticlePair, title: string): boolean {
  return sameTitle(pair.start, title) || sameTitle(pair.target, title);
}

/** The forbidden titles that hold for a round with this pair: all but its start and target. */
export function effectiveBans(banned: readonly string[], pair: ArticlePair): string[] {
  return banned.filter((title) => !isEndpoint(pair, title));
}

export function defaultSettings(): SessionSettings {
  const round = defaultRoundConfig;
  return {
    mode: 'balapan',
    roundCount: 3,
    perRound: false,
    rounds: [round(), round(), round()],
    turnSec: 20,
    teamPlay: 'serentak',
    theme: null,
    hints: true,
    capacity: DEFAULT_CAPACITY,
    autoAdvance: false,
  };
}

export function effectiveRoundConfig(
  settings: SessionSettings,
  roundIndex: number,
): ResolvedRoundConfig {
  const config = settings.perRound ? settings.rounds[roundIndex] : settings.rounds[0];
  if (config === undefined) throw new RangeError(`No round config for round ${roundIndex}`);
  return {
    difficulty: config.difficulty,
    timerSec:
      config.timerSec ?? defaultTimerSec(settings.mode, config.difficulty, settings.teamPlay),
    pair: settings.perRound ? config.pair : null,
    backAllowed: backAllowedBy(config),
    findAllowed: config.find === 'boleh',
    banned: config.banned,
  };
}

export type InboundBand = 'easy' | 'medium' | 'hard';

export const INBOUND_BANDS: Record<InboundBand, readonly [number, number]> = {
  easy: [2000, Infinity],
  medium: [300, 1999],
  hard: [50, 299],
};

export function difficultyBand(inbound: number): InboundBand | null {
  for (const band of ['easy', 'medium', 'hard'] as const) {
    const [min, max] = INBOUND_BANDS[band];
    if (inbound >= min && inbound <= max) return band;
  }
  return null;
}

export function pairKey(pair: ArticlePair): string {
  return `${normalizeTitle(pair.start)}→${normalizeTitle(pair.target)}`;
}
