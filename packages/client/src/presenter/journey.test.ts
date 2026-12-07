import { describe, expect, it } from 'vitest';
import type { Journey } from '@wiki-sprint/shared';
import { CLICK_SHOW_MS } from '../watch/WatchPane';
import { ARTICLE_MIN_MS, GAP_MAX_MS, JOURNEY_MAX_MS, journeySchedule } from './journey';
import type { JourneyEvent } from './journey';

const at = (step: number, atMs: number, block = 0, offset = 0) => ({ step, atMs, block, offset });

function of(events: JourneyEvent[], kind: JourneyEvent['kind']): JourneyEvent[] {
  return events.filter((event) => event.kind === kind);
}

/** The times of the events of one kind, in order. */
function times(events: JourneyEvent[], kind: JourneyEvent['kind']): number[] {
  return of(events, kind).map((event) => event.atMs);
}

describe('journeySchedule', () => {
  it('opens each article, scrolls it as it was scrolled, marks the link, then opens the next', () => {
    const journey: Journey = {
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 1_000 },
      ],
      positions: [at(0, 100, 0, 0), at(0, 400, 2, 0.5), at(0, 900, 5, 0.25), at(1, 1_300, 1, 0)],
    };
    const { events, speed, durationMs } = journeySchedule(journey);
    expect(speed).toBe(1);
    expect(events).toEqual([
      { atMs: 0, kind: 'open', step: 0, title: 'Alfa', back: false },
      { atMs: 100, kind: 'scroll', step: 0, block: 0, offset: 0 },
      { atMs: 400, kind: 'scroll', step: 0, block: 2, offset: 0.5 },
      { atMs: 900, kind: 'scroll', step: 0, block: 5, offset: 0.25 },
      { atMs: 1_000, kind: 'click', step: 0, title: 'Beta' },
      { atMs: 1_000 + CLICK_SHOW_MS, kind: 'open', step: 1, title: 'Beta', back: false },
      { atMs: 1_300 + CLICK_SHOW_MS, kind: 'scroll', step: 1, block: 1, offset: 0 },
      { atMs: 1_000 + CLICK_SHOW_MS + ARTICLE_MIN_MS, kind: 'end', step: 1 },
    ]);
    expect(durationMs).toBe(1_000 + CLICK_SHOW_MS + ARTICLE_MIN_MS);
  });

  it(`cuts a gap with no movement to ${GAP_MAX_MS} ms, before, between and after the scrolling`, () => {
    const { events } = journeySchedule({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 60_000 },
      ],
      positions: [at(0, 5_000), at(0, 5_200, 1), at(0, 25_000, 2)],
    });
    expect(times(events, 'scroll')).toEqual([GAP_MAX_MS, GAP_MAX_MS + 200, 2 * GAP_MAX_MS + 200]);
    expect(times(events, 'click')).toEqual([3 * GAP_MAX_MS + 200]);
    expect(times(events, 'open')[1]).toBe(3 * GAP_MAX_MS + 200 + CLICK_SHOW_MS);
  });

  it('plays a short journey at the speed it happened, never slower', () => {
    const { events, speed } = journeySchedule({
      steps: [{ title: 'Alfa', atMs: 0 }],
      positions: [at(0, 0), at(0, 250, 1), at(0, 500, 2), at(0, 750, 3)],
    });
    expect(speed).toBe(1);
    expect(times(events, 'scroll')).toEqual([0, 250, 500, 750]);
  });

  it(`speeds a long journey up until it lasts ${JOURNEY_MAX_MS / 1000} s`, () => {
    // Three articles, each scrolled every 250 ms for 20 s: 60 s of movement with nothing to cut.
    const steps = ['Alfa', 'Beta', 'Gama'].map((title, index) => ({ title, atMs: index * 20_000 }));
    const positions = steps.flatMap((step, index) =>
      Array.from({ length: 80 }, (_, tick) => at(index, step.atMs + tick * 250, tick)),
    );
    const { events, speed, durationMs } = journeySchedule({ steps, positions });
    expect(speed).toBeGreaterThan(2);
    expect(durationMs).toBeGreaterThan(JOURNEY_MAX_MS - 50);
    expect(durationMs).toBeLessThanOrEqual(JOURNEY_MAX_MS + 1);
    expect(events.at(-1)).toEqual({ atMs: durationMs, kind: 'end', step: 2 });
    const scrolls = times(events, 'scroll');
    expect(scrolls).toEqual([...scrolls].sort((a, b) => a - b));
    expect(scrolls[1]! - scrolls[0]!).toBeLessThan(250);
    // The mark is never sped up.
    const [firstClick] = times(events, 'click');
    expect(times(events, 'open')[1]! - firstClick!).toBe(CLICK_SHOW_MS);
  });

  it(`keeps every article on screen at least ${ARTICLE_MIN_MS} ms, however fast it was left`, () => {
    const steps = ['Alfa', 'Beta', 'Gama', 'Delta'].map((title, index) => ({
      title,
      atMs: index * 150,
    }));
    const { events, durationMs } = journeySchedule({
      steps,
      positions: steps.map((step, index) => at(index, step.atMs)),
    });
    expect(times(events, 'open')).toEqual([0, 1, 2, 3].map((index) => index * ARTICLE_MIN_MS));
    expect(times(events, 'click')).toEqual(
      [1, 2, 3].map((index) => index * ARTICLE_MIN_MS - CLICK_SHOW_MS),
    );
    expect(durationMs).toBe(4 * ARTICLE_MIN_MS);
  });

  it('runs past its length only when the minimum times alone need it, every article at its minimum', () => {
    const count = 40;
    const steps = Array.from({ length: count }, (_, index) => ({
      title: `Artikel ${index}`,
      atMs: index * 10_000,
    }));
    const positions = steps.flatMap((step, index) =>
      Array.from({ length: 10 }, (_, tick) => at(index, step.atMs + tick * 300, tick)),
    );
    const { events, durationMs } = journeySchedule({ steps, positions });
    expect(durationMs).toBe(count * ARTICLE_MIN_MS);
    const opens = times(events, 'open');
    const firstScrolls = of(events, 'scroll').filter((event) => event.step === 0);
    expect(opens[1]).toBe(ARTICLE_MIN_MS);
    // The scrolling still takes time: it is spread over the article's reading time.
    expect(firstScrolls.at(-1)!.atMs).toBeGreaterThan(200);
    expect(firstScrolls.at(-1)!.atMs).toBeLessThanOrEqual(ARTICLE_MIN_MS - CLICK_SHOW_MS);
  });

  it('opens the earlier article of a Back step without marking a link', () => {
    const { events } = journeySchedule({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 2_000 },
        { title: 'Alfa', atMs: 4_000, back: true },
        { title: 'Gama', atMs: 6_000 },
      ],
      positions: [],
    });
    expect(of(events, 'click')).toEqual([
      { atMs: ARTICLE_MIN_MS - CLICK_SHOW_MS, kind: 'click', step: 0, title: 'Beta' },
      { atMs: 3 * ARTICLE_MIN_MS - CLICK_SHOW_MS, kind: 'click', step: 2, title: 'Gama' },
    ]);
    expect(of(events, 'open')[2]).toEqual({
      atMs: 2 * ARTICLE_MIN_MS,
      kind: 'open',
      step: 2,
      title: 'Alfa',
      back: true,
    });
  });

  it('shows an article with no recorded position from the top for its minimum time', () => {
    const { events, durationMs } = journeySchedule({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 45_000 },
      ],
      positions: [],
    });
    expect(events).toEqual([
      { atMs: 0, kind: 'open', step: 0, title: 'Alfa', back: false },
      { atMs: ARTICLE_MIN_MS - CLICK_SHOW_MS, kind: 'click', step: 0, title: 'Beta' },
      { atMs: ARTICLE_MIN_MS, kind: 'open', step: 1, title: 'Beta', back: false },
      { atMs: 2 * ARTICLE_MIN_MS, kind: 'end', step: 1 },
    ]);
    expect(durationMs).toBe(2 * ARTICLE_MIN_MS);
  });

  it('shows a journey that never left the start article, and keeps positions inside their article', () => {
    const lone = journeySchedule({ steps: [{ title: 'Alfa', atMs: 0 }], positions: [] });
    expect(lone.events).toEqual([
      { atMs: 0, kind: 'open', step: 0, title: 'Alfa', back: false },
      { atMs: ARTICLE_MIN_MS, kind: 'end', step: 0 },
    ]);
    // A position stamped after the step that left its article, or for a step that never was.
    const { events } = journeySchedule({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 500 },
      ],
      positions: [at(0, 200, 1), at(0, 900, 2), at(5, 300, 3)],
    });
    expect(of(events, 'scroll')).toEqual([
      { atMs: 200, kind: 'scroll', step: 0, block: 1, offset: 0 },
      { atMs: 500, kind: 'scroll', step: 0, block: 2, offset: 0 },
    ]);
    expect(times(events, 'click')).toEqual([500]);
  });
});
