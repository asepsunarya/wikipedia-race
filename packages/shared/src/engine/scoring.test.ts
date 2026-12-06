import { describe, expect, it } from 'vitest';
import { endRoundNow, startRound, tick } from './round';
import { balapanPoints, sessionResult, standings } from './scoring';
import { INTRO_MS } from './defaults';
import { NOW, link, ok, playing, seqRng } from './testkit';
import type { RoundOutcome } from './types';

function fixtureTwoRounds(): RoundOutcome[] {
  // a and b tie on points (7) and rounds completed (2); a took fewer steps.
  // c and d never arrive and tie on everything.
  let s = playing(['A', 'B', 'C', 'D']);
  s = link(s, 'a', 'Epsilon');
  s = link(link(s, 'b', 'Beta'), 'b', 'Epsilon');
  s = ok(endRoundNow(s, 'a', NOW)).state;
  s = ok(startRound(s, 'a', { start: 'Gama', target: 'Zeta' }, NOW, seqRng())).state;
  s = tick(s, NOW + INTRO_MS);
  s = link(s, 'b', 'Zeta', NOW + INTRO_MS);
  s = link(s, 'a', 'Zeta', NOW + INTRO_MS);
  s = ok(endRoundNow(s, 'a', NOW + INTRO_MS)).state;
  return s.history;
}

describe('scoring', () => {
  it('balapanPoints: N for the first, down to 1; absentees get 0; the last round doubles', () => {
    expect(balapanPoints(['a', 'b', 'c'], ['b', 'a'], false)).toEqual({ a: 2, b: 3, c: 0 });
    expect(balapanPoints(['a', 'b', 'c'], ['b', 'a'], true)).toEqual({ a: 4, b: 6, c: 0 });
    expect(balapanPoints(['a'], [], false)).toEqual({ a: 0 });
  });

  it('standings: points, then rounds completed, then fewest steps; ties share a rank', () => {
    expect(standings(fixtureTwoRounds()).map((r) => [r.playerId, r.rank])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
      ['d', 3],
    ]);
  });

  it('standings: counts steps only in rounds that were completed', () => {
    const rows = standings(fixtureTwoRounds());
    expect(rows[0]).toEqual({
      playerId: 'a',
      points: 7,
      roundsCompleted: 2,
      totalSteps: 2,
      rank: 1,
    });
    expect(rows[1]).toEqual({
      playerId: 'b',
      points: 7,
      roundsCompleted: 2,
      totalSteps: 3,
      rank: 2,
    });
  });

  it('standings: more rounds completed beats fewer steps at equal points', () => {
    const [round] = fixtureTwoRounds();
    const base = round!;
    const outcome = (points: Record<string, number>, arrived: string[]): RoundOutcome => ({
      ...base,
      participants: ['x', 'y'],
      points,
      routes: {
        x: { route: ['Alfa'], steps: 0, arrived: arrived.includes('x') },
        y: { route: ['Alfa', 'Epsilon'], steps: 1, arrived: arrived.includes('y') },
      },
    });
    const rows = standings([outcome({ x: 1, y: 1 }, ['x', 'y']), outcome({ x: 1, y: 1 }, ['y'])]);
    expect(rows.map((r) => r.playerId)).toEqual(['y', 'x']);
  });

  it('sessionResult rejects modes that are not implemented yet', () => {
    const s = playing(['A'], { settings: { mode: 'estafet' } });
    expect(() => sessionResult(s)).toThrow(RangeError);
  });
});
