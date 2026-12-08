import { describe, expect, it } from 'vitest';
import { MAX_STEPS_PER_ROUND, defaultSettings } from './defaults';
import {
  applyMove,
  endRoundNow,
  finishSession,
  moveIsCurrent,
  playAgain,
  startBlockedReason,
  startRound,
  takeHint,
  tick,
} from './round';
import { sessionResult } from './scoring';
import { addPlayer, setConnected, setWatching } from './session';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng } from './testkit';
import type { SessionSettings, SessionState } from './types';

describe('round lifecycle', () => {
  it('intro lasts 5 s, then the round timer runs from the end of the intro', () => {
    let s = ok(startRound(lobby(['A', 'B']), 'a', PAIR, T0, seqRng())).state;
    expect(s).toMatchObject({
      phase: 'intro',
      round: { index: 0, introEndsAt: T0 + 5_000, timerSec: 180, backAllowed: true },
    });
    expect(tick(s, T0 + 4_999).phase).toBe('intro');
    s = tick(s, T0 + 5_300);
    expect(s).toMatchObject({
      phase: 'playing',
      round: { startedAt: T0 + 5_000, endsAt: T0 + 185_000 },
    });
    expect(tick(s, T0 + 184_999).phase).toBe('playing');
    expect(tick(s, T0 + 185_000)).toMatchObject({
      phase: 'round-result',
      history: [{ endedBy: 'timeout', timeLeftMs: 0 }],
    });
  });

  it('tick returns the same reference when nothing changed', () => {
    const s = playing(['A', 'B']);
    expect(tick(s, NOW)).toBe(s);
  });

  /** A walks 4 steps in 1:00, B 3 steps in 2:00 with the hint, C 6 steps in 2:30; D never arrives. */
  function scoredRound(settings: Partial<SessionSettings> = {}): SessionState {
    let s = playing(['A', 'B', 'C', 'D'], { settings });
    const started = s.round!.startedAt!;
    const walk = (id: string, steps: number, at: number): void => {
      for (let step = 1; step < steps; step++) s = link(s, id, `${id}-${step}`, at);
      s = link(s, id, 'Epsilon', at);
    };
    s = ok(takeHint(s, 'b', NOW)).state;
    walk('a', 4, started + 60_000);
    walk('b', 3, started + 120_000);
    walk('c', 6, started + 150_000);
    return tick(s, s.round!.endsAt!);
  }

  it('Balapan: steps, time and the hint make the score; D does not arrive → 710 520 330 0', () => {
    const [outcome] = scoredRound().history;
    expect(outcome!.points).toEqual({ a: 710, b: 520, c: 330, d: 0 });
    expect(outcome!.multiplier).toBe(1);
    expect(outcome!.hinted).toEqual(['b']);
    expect(outcome!.scores).toEqual({
      a: { steps: 380, time: 330, penalty: 0, total: 710, tookMs: 60_000 },
      b: { steps: 500, time: 170, penalty: 150, total: 520, tookMs: 120_000 },
      c: { steps: 250, time: 80, penalty: 0, total: 330, tookMs: 150_000 },
      d: { steps: 0, time: 0, penalty: 0, total: 0, tookMs: null },
    });
  });

  it('Balapan: the last round counts double, after rounding → 1420 1040 660 0', () => {
    const [outcome] = scoredRound({
      roundCount: 1,
      rounds: [defaultSettings().rounds[0]!],
    }).history;
    expect(outcome!.points).toEqual({ a: 1420, b: 1040, c: 660, d: 0 });
    expect(outcome!.multiplier).toBe(2);
    expect(outcome!.scores['a']).toMatchObject({ steps: 380, time: 330, total: 710 });
  });

  it('ends the round at once when every active player has arrived', () => {
    let s = link(playing(['A', 'B']), 'a', 'Epsilon');
    expect(s.phase).toBe('playing');
    s = link(s, 'b', 'epsilon_');
    expect(s).toMatchObject({
      phase: 'round-result',
      history: [{ endedBy: 'complete', arrivals: ['a', 'b'] }],
    });
    expect(s.history[0]!.timeLeftMs).toBe(179_000); // endsAt (T0 + 185 dtk) − NOW (T0 + 6 dtk)
  });

  it('records every route with its step count', () => {
    let s = link(link(playing(['A', 'B']), 'a', 'Beta'), 'a', 'Epsilon');
    s = tick(s, s.round!.endsAt!);
    expect(s.history[0]!.routes).toEqual({
      a: { route: ['Alfa', 'Beta', 'Epsilon'], steps: 2, arrived: true },
      b: { route: ['Alfa'], steps: 0, arrived: false },
    });
  });

  it('Back counts as a step and reopens the previous article', () => {
    let s = link(link(playing(['A', 'B']), 'a', 'Beta'), 'a', 'Delta');
    s = ok(applyMove(s, 'a', { via: 'back' }, NOW)).state;
    expect(s.round!.travelers.a).toMatchObject({
      route: ['Alfa', 'Beta', 'Delta', 'Beta'],
      trail: ['Alfa', 'Beta'],
    });
  });

  it('rejects illegal moves', () => {
    const s = playing(['A', 'B']);
    expect(applyMove(s, 'a', { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'nothing-to-go-back',
    });
    expect(applyMove(s, 'zzz', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
      ok: false,
      reason: 'inactive',
    });
    expect(applyMove(lobby(['A']), 'a', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
      ok: false,
      reason: 'not-playing',
    });
    const arrived = link(s, 'a', 'Epsilon');
    expect(applyMove(arrived, 'a', { via: 'link', toTitle: 'Alfa' }, NOW)).toEqual({
      ok: false,
      reason: 'already-arrived',
    });
    const pro = playing(['A', 'B'], {
      settings: {
        rounds: [
          {
            difficulty: 'professional',
            timerSec: null,
            pair: null,
            back: 'ikut',
            find: 'boleh',
            banned: [],
          },
        ],
        roundCount: 1,
      },
    });
    expect(applyMove(link(pro, 'a', 'Beta'), 'a', { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'back-disabled',
    });
  });

  it('a move that arrives after the round ended changes nothing', () => {
    const ended = tick(playing(['A', 'B']), T0 + 185_000);
    expect(applyMove(ended, 'a', { via: 'link', toTitle: 'Epsilon' }, T0 + 185_001)).toEqual({
      ok: false,
      reason: 'not-playing',
    });
  });

  it('a move that reaches the server at the deadline, before tick ran, is rejected', () => {
    const s = playing(['A', 'B']);
    expect(applyMove(s, 'a', { via: 'link', toTitle: 'Epsilon' }, T0 + 185_000)).toEqual({
      ok: false,
      reason: 'not-playing',
    });
  });

  it('a player gone for 20 s stops blocking the round; an arrived player stays arrived', () => {
    let s = link(playing(['A', 'B', 'C']), 'a', 'Epsilon');
    s = setConnected(setConnected(s, 'a', false, NOW), 'c', false, NOW);
    expect(tick(s, NOW + 19_999).round!.dropped).toEqual([]);
    s = tick(s, NOW + 20_000);
    expect(s.round!.dropped).toEqual(['c']);
    expect(applyMove(s, 'c', { via: 'link', toTitle: 'Beta' }, NOW + 20_001)).toEqual({
      ok: false,
      reason: 'inactive',
    });
    s = link(s, 'b', 'Epsilon', NOW + 20_001);
    expect(s.history[0]).toMatchObject({
      endedBy: 'complete',
      arrivals: ['a', 'b'],
      points: { a: 1000, b: 940, c: 0 },
    });
  });

  it('ends as a timeout when everyone left and nobody arrived', () => {
    let s = playing(['A', 'B']);
    s = setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW);
    expect(tick(s, NOW + 20_000)).toMatchObject({
      phase: 'round-result',
      history: [{ endedBy: 'timeout', arrivals: [] }],
    });
  });

  it('host can end the round; others cannot', () => {
    const s = playing(['A', 'B']);
    expect(endRoundNow(s, 'b', NOW)).toEqual({ ok: false, reason: 'not-host' });
    expect(ok(endRoundNow(s, 'a', NOW)).state.history[0]).toMatchObject({
      endedBy: 'host',
      timeLeftMs: 0,
    });
  });

  it('endRoundNow only works while playing', () => {
    expect(endRoundNow(lobby(['A', 'B']), 'a', NOW)).toEqual({ ok: false, reason: 'wrong-phase' });
  });

  it('late joiner watches the running round and plays the next one', () => {
    let s = ok(addPlayer(playing(['A', 'B']), { id: 'c', name: 'C' }, NOW, seqRng())).state;
    expect(s.round!.participants).toEqual(['a', 'b']);
    s = ok(endRoundNow(s, 'a', NOW)).state;
    s = ok(startRound(s, 'a', { start: 'Beta', target: 'Zeta' }, NOW, seqRng())).state;
    expect(s.round).toMatchObject({ index: 1, participants: ['a', 'b', 'c'] });
    expect(s.usedPairs).toEqual(['Alfa→Epsilon', 'Beta→Zeta']);
  });

  it('startRound: host only, needs at least one active player', () => {
    const s = lobby(['A', 'B']);
    expect(startRound(s, 'b', PAIR, T0, seqRng())).toEqual({ ok: false, reason: 'not-host' });
    const allWatching = ok(
      setWatching(ok(setWatching(s, 'a', 'a', true)).state, 'a', 'b', true),
    ).state;
    expect(startBlockedReason(allWatching)).toBe('no-players');
    expect(startRound(allWatching, 'a', PAIR, T0, seqRng())).toEqual({
      ok: false,
      reason: 'no-players',
    });
  });

  it('startRound excludes disconnected players and rejects other phases', () => {
    const s = setConnected(lobby(['A', 'B']), 'b', false, T0);
    expect(ok(startRound(s, 'a', PAIR, T0, seqRng())).state.round!.participants).toEqual(['a']);
    const running = playing(['A', 'B']);
    expect(startRound(running, 'a', PAIR, NOW, seqRng())).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
  });

  it('startRound refuses once every configured round has been played', () => {
    const s = ok(endRoundNow(playing(['A'], { settings: { roundCount: 1 } }), 'a', NOW)).state;
    expect(startBlockedReason(s)).toBe('wrong-phase');
  });

  it('host leaving for 20 s hands the room to the longest-present connected player', () => {
    const s = setConnected(playing(['A', 'B', 'C']), 'a', false, NOW);
    expect(tick(s, NOW + 19_999).hostId).toBe('a');
    expect(tick(s, NOW + 20_000).hostId).toBe('b');
  });

  it('the host stays when nobody else is connected, and is never removed', () => {
    let s = setConnected(lobby(['A', 'B']), 'a', false, T0);
    s = setConnected(s, 'b', false, T0);
    const after = tick(s, T0 + 20_000);
    expect(after.hostId).toBe('a');
    expect(after.players.map((p) => p.id)).toEqual(['a']);
  });

  it('in the lobby a player gone for 20 s is removed', () => {
    const s = setConnected(lobby(['A', 'B']), 'b', false, T0);
    expect(tick(s, T0 + 19_999).players).toHaveLength(2);
    expect(tick(s, T0 + 20_000).players.map((p) => p.id)).toEqual(['a']);
  });

  it('outside the lobby a gone player stays on record', () => {
    const s = setConnected(playing(['A', 'B']), 'b', false, NOW);
    expect(tick(s, NOW + 20_000).players.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('finishSession and playAgain', () => {
    let s = ok(endRoundNow(link(playing(['A', 'B']), 'a', 'Epsilon'), 'a', NOW)).state;
    expect(finishSession(s, 'b')).toEqual({ ok: false, reason: 'not-host' });
    s = ok(finishSession(s, 'a')).state;
    expect(s.phase).toBe('final');
    expect(sessionResult(s)).toMatchObject({
      mode: 'balapan',
      standings: [
        { playerId: 'a', points: 1000, rank: 1 },
        { playerId: 'b', points: 0, rank: 2 },
      ],
    });
    expect(playAgain(s, 'b')).toEqual({ ok: false, reason: 'not-host' });
    s = ok(playAgain(s, 'a')).state;
    expect(s).toMatchObject({
      phase: 'lobby',
      history: [],
      round: null,
      usedPairs: ['Alfa→Epsilon'],
    });
    expect(s.settings).toEqual(defaultSettings());
  });

  it('finishSession and playAgain need the right phase', () => {
    expect(finishSession(lobby(['A']), 'a')).toEqual({ ok: false, reason: 'wrong-phase' });
    expect(playAgain(lobby(['A']), 'a')).toEqual({ ok: false, reason: 'wrong-phase' });
  });
});

describe('moveIsCurrent', () => {
  it("accepts a move sent for the running round at the player's step count", () => {
    const s = link(playing(['A', 'B']), 'a', 'Beta');
    expect(moveIsCurrent(s, 'a', 0, 1)).toBe(true);
    expect(moveIsCurrent(s, 'b', 0, 0)).toBe(true);
  });

  it('rejects a move made at an older step count, such as a repeated move', () => {
    const s = link(playing(['A', 'B']), 'a', 'Beta');
    expect(moveIsCurrent(s, 'a', 0, 0)).toBe(false);
    expect(moveIsCurrent(s, 'a', 0, 2)).toBe(false);
  });

  it('rejects a move sent for another round', () => {
    const s = playing(['A', 'B']);
    expect(moveIsCurrent(s, 'a', 1, 0)).toBe(false);
  });

  it('rejects a move when no round is running', () => {
    expect(moveIsCurrent(lobby(['A']), 'a', 0, 0)).toBe(false);
    const ended = ok(endRoundNow(playing(['A', 'B']), 'a', NOW)).state;
    expect(moveIsCurrent(ended, 'a', 0, 0)).toBe(false);
  });

  it('rejects a move from a player who is not in the round', () => {
    expect(moveIsCurrent(playing(['A', 'B']), 'zz', 0, 0)).toBe(false);
  });
});

describe('step limit', () => {
  it('refuses the move after the last allowed step and leaves the route as it was', () => {
    let s = playing(['A', 'B']);
    for (let step = 0; step < MAX_STEPS_PER_ROUND; step += 1)
      s = link(s, 'b', step % 2 === 0 ? 'Beta' : 'Alfa');
    const before = s.round!.travelers.b!;
    expect(before.route).toHaveLength(MAX_STEPS_PER_ROUND + 1);
    expect(applyMove(s, 'b', { via: 'link', toTitle: 'Gama' }, NOW)).toEqual({
      ok: false,
      reason: 'step-limit',
    });
    expect(applyMove(s, 'b', { via: 'back' }, NOW)).toEqual({ ok: false, reason: 'step-limit' });
    expect(s.round!.travelers.b).toBe(before);
    expect(
      ok(applyMove(s, 'a', { via: 'link', toTitle: 'Beta' }, NOW)).state.round!.travelers.a!.route,
    ).toEqual(['Alfa', 'Beta']);
  });
});
