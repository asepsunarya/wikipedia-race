import { describe, expect, it } from 'vitest';
import { defaultSettings } from './defaults';
import { addPlayer, createSession, setConnected, setWatching, updateSettings } from './session';
import { T0, lobby, ok, seqRng } from './testkit';
import type { SessionSettings, SessionState } from './types';

describe('session', () => {
  it('createSession starts in the lobby with the host as the only player', () => {
    const s = createSession('K7QM', { id: 'rani', name: 'Rani' }, T0);
    expect(s).toMatchObject({
      code: 'K7QM',
      phase: 'lobby',
      hostId: 'rani',
      round: null,
      history: [],
    });
    expect(s.players).toEqual([
      {
        id: 'rani',
        name: 'Rani',
        joinedAt: T0,
        role: 'player',
        watching: false,
        team: null,
        disconnectedAt: null,
      },
    ]);
  });

  it('addPlayer accepts 8 players and rejects the ninth', () => {
    const s = lobby(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    expect(s.players).toHaveLength(8);
    expect(addPlayer(s, { id: 'i', name: 'I' }, T0, seqRng())).toEqual({
      ok: false,
      reason: 'room-full',
    });
  });

  it('addPlayer counts only players toward the cap, not presenters', () => {
    const seven = lobby(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    const sevenPlusPresenter = {
      ...seven,
      players: [...seven.players, { ...seven.players[0]!, id: 'p', role: 'presenter' as const }],
    };
    expect(addPlayer(sevenPlusPresenter, { id: 'h', name: 'H' }, T0, seqRng()).ok).toBe(true);
    const eight = lobby(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    const eightPlusPresenter = {
      ...eight,
      players: [...eight.players, { ...eight.players[0]!, id: 'p', role: 'presenter' as const }],
    };
    expect(addPlayer(eightPlusPresenter, { id: 'i', name: 'I' }, T0, seqRng())).toEqual({
      ok: false,
      reason: 'room-full',
    });
  });

  it('lobby assigns host and rising joinedAt', () => {
    const s = lobby(['A', 'B', 'C']);
    expect(s.hostId).toBe('a');
    expect(s.players.map((p) => p.joinedAt)).toEqual([T0, T0 + 1, T0 + 2]);
  });

  it('setWatching: self or host only, lobby only', () => {
    const s = lobby(['A', 'B', 'C']);
    expect(ok(setWatching(s, 'b', 'b', true)).state.players[1]?.watching).toBe(true);
    expect(ok(setWatching(s, 'a', 'c', true)).state.players[2]?.watching).toBe(true);
    expect(setWatching(s, 'b', 'c', true)).toEqual({ ok: false, reason: 'not-host' });
    expect(setWatching({ ...s, phase: 'playing' }, 'b', 'b', true)).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    expect(setWatching(s, 'a', 'zzz', true)).toEqual({ ok: false, reason: 'unknown-player' });
  });

  it('setWatching is allowed in round-result and final', () => {
    const s = lobby(['A', 'B']);
    expect(setWatching({ ...s, phase: 'round-result' }, 'b', 'b', true).ok).toBe(true);
    expect(setWatching({ ...s, phase: 'final' }, 'b', 'b', true).ok).toBe(true);
  });

  it('updateSettings: host only, not while a round is running', () => {
    const s = lobby(['A', 'B']);
    const next = {
      ...defaultSettings(),
      roundCount: 1,
      rounds: [
        { difficulty: 'easy', timerSec: 60, pair: null, back: 'ikut', find: 'boleh', banned: [] },
      ],
    } as SessionSettings;
    expect(ok(updateSettings(s, 'a', next, seqRng())).state.settings).toEqual(next);
    expect(updateSettings(s, 'b', next, seqRng())).toEqual({ ok: false, reason: 'not-host' });
    expect(updateSettings({ ...s, phase: 'playing' }, 'a', next, seqRng())).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
  });

  it('updateSettings in round-result: mode fixed, roundCount not below history', () => {
    const base = lobby(['A', 'B']);
    const history = [{}, {}] as SessionState['history'];
    const s = { ...base, phase: 'round-result' as const, history };
    const same = { ...s.settings, roundCount: 2 };
    expect(updateSettings(s, 'a', { ...same, roundCount: 5 }, seqRng()).ok).toBe(true);
    expect(updateSettings(s, 'a', { ...same, mode: 'estafet' }, seqRng())).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    expect(updateSettings(s, 'a', { ...same, roundCount: 1 }, seqRng())).toEqual({
      ok: false,
      reason: 'invalid-settings',
    });
  });

  it('updateSettings in round-result keeps the configuration of rounds already played', () => {
    const base = lobby(['A', 'B']);
    const round = (difficulty: 'easy' | 'hard') => ({
      difficulty,
      timerSec: null,
      pair: null,
      back: 'ikut' as const,
      find: 'boleh' as const,
      banned: [],
    });
    const before = {
      ...base.settings,
      perRound: true,
      rounds: [round('easy'), round('easy'), round('easy')],
    };
    const s = {
      ...base,
      phase: 'round-result' as const,
      history: [{}] as SessionState['history'],
      settings: before,
    };
    const sent = { ...before, rounds: [round('hard'), round('hard'), round('easy')] };
    const result = ok(updateSettings(s, 'a', sent, seqRng()));
    expect(result.state.settings.rounds).toEqual([round('easy'), round('hard'), round('easy')]);
  });

  it('setConnected records when a player dropped and clears it on return', () => {
    const s = setConnected(lobby(['A', 'B']), 'b', false, T0 + 5);
    expect(s.players[1]?.disconnectedAt).toBe(T0 + 5);
    expect(setConnected(s, 'b', true, T0 + 9).players[1]?.disconnectedAt).toBeNull();
  });
});
