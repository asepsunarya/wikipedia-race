import { describe, expect, it } from 'vitest';
import { endRoundNow, startRound, takeHint, tick } from './round';
import { balapanScores, standings } from './scoring';
import type { ArrivalFacts } from './scoring';
import { setConnected } from './session';
import { GRACE_MS, INTRO_MS } from './defaults';
import { NOW, T0, link, ok, playing, seqRng, teamRelayPlaying } from './testkit';
import type { RoundOutcome } from './types';

function fixtureTwoRounds(): RoundOutcome[] {
  // a and b tie on points (1750) and rounds completed (2); a took fewer steps.
  // Round 1: b needs two steps but arrives at once (250 + 500); a needs one, 1:30 in (500 + 250).
  // c and d never arrive and tie on everything.
  const start = T0 + INTRO_MS;
  let s = playing(['A', 'B', 'C', 'D']);
  s = link(link(s, 'b', 'Beta', start), 'b', 'Epsilon', start);
  s = link(s, 'a', 'Epsilon', start + 90_000);
  s = ok(endRoundNow(s, 'a', start + 90_000)).state;
  s = ok(startRound(s, 'a', { start: 'Gama', target: 'Zeta' }, NOW, seqRng())).state;
  s = tick(s, NOW + INTRO_MS);
  s = link(s, 'b', 'Zeta', NOW + INTRO_MS);
  s = link(s, 'a', 'Zeta', NOW + INTRO_MS);
  s = ok(endRoundNow(s, 'a', NOW + INTRO_MS)).state;
  return s.history;
}

const ROUND_MS = 180_000;
const arrival = (steps: number, tookMs: number, hinted = false): ArrivalFacts => ({
  steps,
  tookMs,
  hinted,
});

describe('balapanScores', () => {
  it('the worked example: 3-minute round, fewest route 3 steps → 710 and 520', () => {
    const scores = balapanScores(
      ['a', 'b'],
      { a: arrival(4, 60_000), b: arrival(3, 120_000, true) },
      ROUND_MS,
    );
    expect(scores).toEqual({
      a: { steps: 380, time: 330, penalty: 0, total: 710, tookMs: 60_000 },
      b: { steps: 500, time: 170, penalty: 150, total: 520, tookMs: 120_000 },
    });
  });

  it('an arrival never scores under 50, and the hint takes off no more than leaves 50', () => {
    const scores = balapanScores(
      ['quick', 'slow', 'slowHinted', 'midHinted'],
      {
        quick: arrival(1, 0),
        slow: arrival(20, ROUND_MS),
        slowHinted: arrival(30, 179_000, true),
        midHinted: arrival(5, ROUND_MS, true),
      },
      ROUND_MS,
    );
    expect(scores['slow']).toMatchObject({ steps: 30, time: 20, penalty: 0, total: 50 });
    expect(scores['slowHinted']).toMatchObject({ steps: 20, time: 30, penalty: 0, total: 50 });
    expect(scores['midHinted']).toMatchObject({ steps: 100, time: 0, penalty: 50, total: 50 });
  });

  it('nobody arrived: everyone scores 0', () => {
    const none = { steps: 0, time: 0, penalty: 0, total: 0, tookMs: null };
    expect(balapanScores(['a', 'b'], {}, ROUND_MS)).toEqual({ a: none, b: none });
  });

  it('a single arrival has the fewest steps by definition and gets the full steps part', () => {
    const scores = balapanScores(['a', 'b'], { a: arrival(9, 90_000) }, ROUND_MS);
    expect(scores['a']).toEqual({ steps: 500, time: 250, penalty: 0, total: 750, tookMs: 90_000 });
    expect(scores['b']!.total).toBe(0);
  });

  it('a round without a usable duration gives no time part', () => {
    for (const duration of [0, -1_000]) {
      const scores = balapanScores(['a'], { a: arrival(2, 0, true) }, duration);
      expect(scores['a']).toMatchObject({ steps: 500, time: 0, penalty: 150, total: 350 });
    }
  });

  it('an arrival timed after the clock ran out gets no time part, not a negative one', () => {
    const scores = balapanScores(['a'], { a: arrival(1, ROUND_MS + 5_000) }, ROUND_MS);
    expect(scores['a']).toMatchObject({ steps: 500, time: 0, total: 500 });
  });

  it('the parts always add up to the total, and the total is the formula rounded to 10', () => {
    for (const fewest of [1, 2, 3, 7])
      for (const steps of [fewest, fewest + 1, fewest * 3, fewest * 11, 300])
        for (const tookMs of [0, 1_234, 59_999, 91_000, 179_999, ROUND_MS])
          for (const hinted of [false, true]) {
            const scores = balapanScores(
              ['best', 'x'],
              { best: arrival(fewest, 0), x: arrival(steps, tookMs, hinted) },
              ROUND_MS,
            );
            const { steps: stepsPart, time, penalty, total } = scores['x']!;
            const raw =
              (500 * fewest) / steps + (500 * (ROUND_MS - tookMs)) / ROUND_MS - (hinted ? 150 : 0);
            const label = JSON.stringify({ fewest, steps, tookMs, hinted });
            expect(stepsPart + time - penalty, label).toBe(total);
            expect(total, label).toBe(Math.round(Math.max(50, raw) / 10) * 10);
            expect(stepsPart % 10, label).toBe(0);
            expect(time, label).toBeGreaterThanOrEqual(0);
            expect(penalty, label).toBeGreaterThanOrEqual(0);
            expect(penalty, label).toBeLessThanOrEqual(hinted ? 150 : 0);
          }
  });
});

describe('round scores in the engine', () => {
  it('a player dropped from the round scores 0; the arrival is scored from its own time', () => {
    let s = playing(['A', 'B', 'C']);
    s = setConnected(s, 'c', false, NOW);
    s = tick(s, NOW + GRACE_MS);
    expect(s.round!.dropped).toEqual(['c']);
    s = link(s, 'a', 'Epsilon', NOW + GRACE_MS);
    s = tick(s, s.round!.endsAt!);
    const [outcome] = s.history;
    expect(outcome!.points).toEqual({ a: 940, b: 0, c: 0 });
    expect(outcome!.scores['c']).toEqual({ steps: 0, time: 0, penalty: 0, total: 0, tookMs: null });
    expect(outcome!.scores['a']!.tookMs).toBe(21_000);
  });

  it('the hint costs 150 in the outcome, and the outcome names who took it', () => {
    let s = ok(takeHint(playing(['A', 'B']), 'a', NOW)).state;
    s = link(link(s, 'a', 'Epsilon'), 'b', 'Epsilon');
    const [outcome] = s.history;
    expect(outcome!.hinted).toEqual(['a']);
    expect(outcome!.scores['a']).toMatchObject({ steps: 500, time: 500, penalty: 150, total: 850 });
    expect(outcome!.points).toEqual({ a: 850, b: 1000 });
  });

  it('the other modes have no points, scores or hint record', () => {
    const rounds = [
      playing(['A', 'B'], { settings: { mode: 'tim-lawan-waktu' } }),
      playing(['A', 'B'], { settings: { mode: 'estafet' } }),
      teamRelayPlaying(['A', 'B'], { a: 'a', b: 'b' }, { teamPlay: 'serentak' }),
    ];
    for (const round of rounds) {
      const s = ok(endRoundNow(round, 'a', NOW)).state;
      expect(s.history[0]).toMatchObject({ multiplier: 1, hinted: [] });
      expect(s.history[0]!.points).toEqual({});
      expect(s.history[0]!.scores).toEqual({});
    }
  });
});

describe('scoring', () => {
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
      points: 1750,
      roundsCompleted: 2,
      totalSteps: 2,
      rank: 1,
    });
    expect(rows[1]).toEqual({
      playerId: 'b',
      points: 1750,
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
});
