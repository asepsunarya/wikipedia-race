import { describe, expect, it } from 'vitest';
import { JOURNEY_POSITIONS_MAX, journeySchema } from '@wiki-sprint/shared';
import { JourneyLog, ROOM_POSITIONS_BUDGET, positionsCap } from './journey';

const AT = { step: 0, block: 3, offset: 0.25 };

describe('JourneyLog', () => {
  it('gives the route its step times and Back marks, with the positions read on the way', () => {
    const log = new JourneyLog();
    log.read('p1', 120, AT);
    log.moved('p1', 4_000, false);
    log.read('p1', 4_300.4, { step: 1, block: 7, offset: 0.5 });
    log.moved('p1', 6_500, true);
    expect(log.journey('p1', ['Alfa', 'Beta', 'Alfa'])).toEqual({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 4_000 },
        { title: 'Alfa', atMs: 6_500, back: true },
      ],
      positions: [
        { ...AT, atMs: 120 },
        { step: 1, atMs: 4_300, block: 7, offset: 0.5 },
      ],
    });
  });

  it('keeps each player apart, and has the bare route for one it kept nothing of', () => {
    const log = new JourneyLog();
    log.read('p1', 100, AT);
    expect(log.journey('p2', ['Alfa'])).toEqual({
      steps: [{ title: 'Alfa', atMs: 0 }],
      positions: [],
    });
    expect(log.journey('p1', ['Alfa']).positions).toHaveLength(1);
  });

  it('lets a step whose time it did not keep take the time of the step before', () => {
    const log = new JourneyLog();
    log.moved('p1', 2_000, false);
    expect(log.journey('p1', ['Alfa', 'Beta', 'Gama']).steps.map((step) => step.atMs)).toEqual([
      0, 2_000, 2_000,
    ]);
  });

  it(`keeps at most ${JOURNEY_POSITIONS_MAX} positions of a player and drops the rest`, () => {
    const log = new JourneyLog();
    for (let index = 0; index < JOURNEY_POSITIONS_MAX; index++)
      expect(log.read('p1', index, { ...AT, block: index })).toBe(true);
    expect(log.read('p1', 9_999, { ...AT, block: 9_999 })).toBe(false);
    expect(log.read('p2', 1, AT)).toBe(true);
    const journey = log.journey('p1', ['Alfa']);
    expect(log.positionCount('p1')).toBe(JOURNEY_POSITIONS_MAX);
    expect(journey.positions.at(-1)).toMatchObject({ block: JOURNEY_POSITIONS_MAX - 1 });
    expect(journeySchema.safeParse(journey).success).toBe(true);
  });

  it('is empty again once cleared', () => {
    const log = new JourneyLog();
    log.read('p1', 100, AT);
    log.moved('p1', 500, false);
    log.clear();
    expect(log.positionCount('p1')).toBe(0);
    expect(log.journey('p1', ['Alfa', 'Beta'])).toEqual({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Beta', atMs: 0 },
      ],
      positions: [],
    });
  });

  it('shares one budget of reading positions among the players of a large round', () => {
    expect([1, 8, 20].map(positionsCap)).toEqual([1_500, 1_500, 1_500]);
    expect([50, 100].map(positionsCap)).toEqual([600, 300]);
    expect(positionsCap(0)).toBe(JOURNEY_POSITIONS_MAX);
    for (const players of [8, 20, 21, 50, 100])
      expect(players * positionsCap(players)).toBeLessThanOrEqual(ROOM_POSITIONS_BUDGET);
  });

  it('drops positions past the cap it is given, never past the protocol limit', () => {
    const log = new JourneyLog();
    const cap = positionsCap(100);
    for (let i = 0; i < cap; i += 1) expect(log.read('p1', i, AT, cap)).toBe(true);
    expect(log.read('p1', cap, AT, cap)).toBe(false);
    expect(log.positionCount('p1')).toBe(cap);
    expect(journeySchema.safeParse(log.journey('p1', ['Alfa'])).success).toBe(true);
    for (let i = 0; i < JOURNEY_POSITIONS_MAX + 5; i += 1) log.read('p2', i, AT, 10_000);
    expect(log.positionCount('p2')).toBe(JOURNEY_POSITIONS_MAX);
  });
});
