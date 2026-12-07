import { describe, expect, it } from 'vitest';
import { JOURNEY_POSITIONS_MAX, journeySchema } from '@wiki-sprint/shared';
import { JourneyLog } from './journey';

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
});
