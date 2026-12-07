import { describe, expect, it } from 'vitest';
import { INTRO_MS } from './defaults';
import { endRoundNow, startRound, tick } from './round';
import { sessionResult } from './scoring';
import { addPlayer, setConnected } from './session';
import { NOW, PAIR, T0, link, ok, playing, seqRng } from './testkit';
import type { SessionState } from './types';
import { selectView } from './view';

const TLW = { settings: { mode: 'tim-lawan-waktu' } } as const;

function threeRounds(successes: boolean[]): SessionState {
  let s = playing(['A', 'B'], TLW);
  successes.forEach((success, i) => {
    const at = NOW + i * 100_000;
    if (success) {
      s = link(link(s, 'a', 'Epsilon', at), 'b', 'Epsilon', at + 1_000);
    } else {
      s = ok(endRoundNow(s, 'a', at)).state;
    }
    if (i < successes.length - 1) {
      s = ok(startRound(s, 'a', PAIR, at + 2_000, seqRng())).state;
      s = tick(s, at + 2_000 + INTRO_MS);
    }
  });
  return s;
}

describe('Tim Lawan Waktu', () => {
  it('succeeds only when every active player arrives before the timer', () => {
    let s = link(link(playing(['A', 'B', 'C'], TLW), 'a', 'Epsilon'), 'b', 'Epsilon');
    expect(s.phase).toBe('playing');
    expect(tick(s, s.round!.endsAt!).history[0]).toMatchObject({
      success: false,
      endedBy: 'timeout',
      points: {},
    });
    s = link(s, 'c', 'Epsilon', NOW + 1_000);
    expect(s.history[0]).toMatchObject({
      success: true,
      endedBy: 'complete',
      points: {},
      timeLeftMs: T0 + 185_000 - (NOW + 1_000),
    });
  });

  it('a round the host ends early is not a success', () => {
    const s = ok(endRoundNow(link(playing(['A', 'B'], TLW), 'a', 'Epsilon'), 'a', NOW));
    expect(s.state.history[0]).toMatchObject({ success: false, endedBy: 'host', points: {} });
  });

  it('a player gone past the grace period does not block success', () => {
    let s = setConnected(playing(['A', 'B', 'C'], TLW), 'c', false, NOW);
    s = link(
      link(tick(s, NOW + 20_000), 'a', 'Epsilon', NOW + 20_001),
      'b',
      'Epsilon',
      NOW + 20_002,
    );
    expect(s.history[0]!.success).toBe(true);
  });

  it('a room where everyone left never succeeds', () => {
    let s = playing(['A', 'B'], TLW);
    s = tick(setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW), NOW + 20_000);
    expect(s.history[0]).toMatchObject({ success: false, endedBy: 'timeout' });
  });

  it('everyone sees every current article, and the routes of those who arrived', () => {
    let s = link(link(playing(['A', 'B', 'C'], TLW), 'b', 'Beta'), 'c', 'Epsilon');
    s = ok(addPlayer(s, { id: 'd', name: 'D' }, NOW, seqRng())).state;
    for (const viewer of ['a', 'd']) {
      const board = selectView(s, viewer, NOW).round!.board;
      expect(board.find((r) => r.playerId === 'a')).toMatchObject({ current: 'Alfa' });
      expect(board.find((r) => r.playerId === 'b')).toMatchObject({
        current: 'Beta',
        route: null,
      });
      expect(board.find((r) => r.playerId === 'c')).toMatchObject({
        current: 'Epsilon',
        route: ['Alfa', 'Epsilon'],
        arrived: true,
      });
    }
  });

  it('session result counts successful rounds and adds up the time left', () => {
    const s = threeRounds([true, false, true]);
    expect(s.history).toHaveLength(3);
    const left = s.history[0]!.timeLeftMs + s.history[2]!.timeLeftMs;
    expect(left).toBeGreaterThan(0);
    expect(sessionResult(s)).toEqual({
      mode: 'tim-lawan-waktu',
      successes: 2,
      rounds: 3,
      timeLeftMs: left,
    });
    expect(selectView(s, 'a', NOW).session).toEqual(sessionResult(s));
  });
});
