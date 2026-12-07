import type { Journey } from '@wiki-sprint/shared';
import { CLICK_SHOW_MS } from '../watch/WatchPane';

/** A stretch in which the player did nothing is shown no longer than this. */
export const GAP_MAX_MS = 600;
/** The replay of a whole journey aims to last no longer than this. */
export const JOURNEY_MAX_MS = 30_000;
/** Every article stays on screen at least this long, so it can be read. */
export const ARTICLE_MIN_MS = 1_200;

const BISECTIONS = 40;

/**
 * One thing the replay does, `atMs` after it starts: an article opens, the open article
 * scrolls to an anchor, the link to the next article is marked, or the replay ends.
 */
export type JourneyEvent =
  | { atMs: number; kind: 'open'; step: number; title: string; back: boolean }
  | { atMs: number; kind: 'scroll'; step: number; block: number; offset: number }
  | { atMs: number; kind: 'click'; step: number; title: string }
  | { atMs: number; kind: 'end'; step: number };

export type JourneySchedule = {
  events: JourneyEvent[];
  /** How many times faster than the cut recording the reading is played; never below 1. */
  speed: number;
  durationMs: number;
};

type Stay = {
  /** The reading positions of the article, timed from its opening with the idle gaps cut. */
  moments: { atMs: number; block: number; offset: number }[];
  /** How long the article was read once the gaps are cut; nothing when no position was kept. */
  readingMs: number;
  /** How long the link out of the article stays marked; nothing for Back and the last article. */
  markMs: number;
};

function cut(gapMs: number): number {
  return Math.min(Math.max(gapMs, 0), GAP_MAX_MS);
}

function stays({ steps, positions }: Journey): Stay[] {
  return steps.map((step, index) => {
    const next = steps[index + 1];
    const leftAt = next === undefined ? Infinity : Math.max(next.atMs, step.atMs);
    const read = positions
      .filter((position) => position.step === index)
      .map((position) => ({
        ...position,
        atMs: Math.min(Math.max(position.atMs, step.atMs), leftAt),
      }))
      .sort((a, b) => a.atMs - b.atMs);
    let clock = step.atMs;
    let readingMs = 0;
    const moments = read.map((position) => {
      readingMs += cut(position.atMs - clock);
      clock = position.atMs;
      return { atMs: readingMs, block: position.block, offset: position.offset };
    });
    if (read.length > 0 && next !== undefined) readingMs += cut(leftAt - clock);
    const markMs = next !== undefined && next.back !== true ? CLICK_SHOW_MS : 0;
    return { moments, readingMs, markMs };
  });
}

function stayMs(stay: Stay, speed: number): number {
  return Math.max(stay.readingMs / speed + stay.markMs, ARTICLE_MIN_MS);
}

function totalMs(all: Stay[], speed: number): number {
  return all.reduce((sum, stay) => sum + stayMs(stay, speed), 0);
}

/**
 * The slowest speed, never below real time, at which the journey fits its length. When the
 * articles' minimum times alone are longer than that, the speed at which every article takes
 * just its minimum: any faster would only blur the scrolling.
 */
function speedFor(all: Stay[]): number {
  if (totalMs(all, 1) <= JOURNEY_MAX_MS) return 1;
  let slow = 1;
  let fast = Math.max(1, ...all.map((stay) => stay.readingMs / (ARTICLE_MIN_MS - stay.markMs)));
  if (totalMs(all, fast) > JOURNEY_MAX_MS) return fast;
  for (let round = 0; round < BISECTIONS; round++) {
    const middle = (slow + fast) / 2;
    if (totalMs(all, middle) <= JOURNEY_MAX_MS) fast = middle;
    else slow = middle;
  }
  return fast;
}

/**
 * When the replay of a recorded journey shows what. Faster than it happened: a gap with no
 * movement is cut to `GAP_MAX_MS`, then the reading is sped up, never slowed, until the whole
 * journey lasts about `JOURNEY_MAX_MS`. Each article keeps at least `ARTICLE_MIN_MS`, the last
 * `CLICK_SHOW_MS` of it with the link the player took marked; a Back step opens the earlier
 * article without a mark. An article with no recorded position stays at its top for the
 * minimum time.
 */
export function journeySchedule(journey: Journey): JourneySchedule {
  const all = stays(journey);
  const speed = speedFor(all);
  const events: JourneyEvent[] = [];
  let openedAt = 0;
  all.forEach((stay, step) => {
    const here = journey.steps[step]!;
    const next = journey.steps[step + 1];
    const at = (afterMs: number): number => Math.round(openedAt + afterMs);
    events.push({
      atMs: at(0),
      kind: 'open',
      step,
      title: here.title,
      back: here.back === true,
    });
    for (const moment of stay.moments)
      events.push({
        atMs: at(moment.atMs / speed),
        kind: 'scroll',
        step,
        block: moment.block,
        offset: moment.offset,
      });
    const lastsMs = stayMs(stay, speed);
    if (next !== undefined && stay.markMs > 0)
      events.push({ atMs: at(lastsMs - stay.markMs), kind: 'click', step, title: next.title });
    openedAt += lastsMs;
  });
  const durationMs = Math.round(openedAt);
  events.push({ atMs: durationMs, kind: 'end', step: Math.max(journey.steps.length - 1, 0) });
  return { events, speed, durationMs };
}
