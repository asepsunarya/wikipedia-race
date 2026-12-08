import { describe, expect, it } from 'vitest';
import { INTRO_MS } from './defaults';
import { applyMove, startRound, tick } from './round';
import { standings } from './scoring';
import { addPlayer, updateSettings } from './session';
import { PAIR, T0, lobby, ok, seqRng } from './testkit';
import type { SessionState } from './types';
import { selectView } from './view';

const START = T0 + INTRO_MS;
/** How many players leave the start article in the crowd round below. */
const MOVERS = 90;

function names(count: number): string[] {
  return ['H', ...Array.from({ length: count - 1 }, (_, i) => `P${i + 1}`)];
}

function step(state: SessionState, id: string, title: string, now: number): SessionState {
  return ok(applyMove(state, id, { via: 'link', toTitle: title }, now)).state;
}

/**
 * One Balapan round of a hundred: player n of the first ninety arrives after 1 + n % 3 steps,
 * ten of them a second apart in groups, so that scores tie; the last ten never move, and the
 * clock ends the round.
 */
function crowdRound(): SessionState {
  const room = lobby(names(100), { capacity: 100, roundCount: 1 });
  let state = tick(ok(startRound(room, 'h', PAIR, T0, seqRng())).state, START);
  const ids = state.round!.participants;
  ids.slice(0, MOVERS).forEach((id, index) => {
    const at = START + 1_000 * (1 + Math.floor(index / 10));
    for (const title of ['Beta', 'Gama'].slice(0, index % 3)) state = step(state, id, title, at);
    state = step(state, id, 'Epsilon', at);
  });
  expect(state.phase).toBe('playing');
  return tick(state, state.round!.endsAt!);
}

describe('a Balapan round of a hundred players', () => {
  it('runs through arrival, scoring and standings', () => {
    const done = crowdRound();
    expect(done.phase).toBe('round-result');
    const outcome = done.history[0]!;
    expect(outcome.endedBy).toBe('timeout');
    expect(outcome.participants).toHaveLength(100);
    expect(outcome.arrivals).toHaveLength(MOVERS);
    expect(Object.keys(outcome.scores)).toHaveLength(100);
    const scores = outcome.participants.map((id) => outcome.scores[id]!.total);
    expect(scores.slice(0, MOVERS).every((total) => total >= 50 && total % 10 === 0)).toBe(true);
    expect(scores.slice(MOVERS)).toEqual(Array.from({ length: 10 }, () => 0));
    // One round that is also the last: its points count twice.
    expect(outcome.points.h).toBe(outcome.scores.h!.total * 2);
  });

  it('ranks everyone the same way every time, equal totals sharing a rank', () => {
    const [first, second] = [standings(crowdRound().history), standings(crowdRound().history)];
    expect(first).toEqual(second);
    expect(first).toHaveLength(100);
    first.forEach((row, index) => {
      const before = first[index - 1];
      if (before === undefined) return expect(row.rank).toBe(1);
      const tied =
        before.points === row.points &&
        before.roundsCompleted === row.roundsCompleted &&
        before.totalSteps === row.totalSteps;
      // A tie repeats the rank; otherwise the rank is the row's position, so ranks skip.
      expect(row.rank).toBe(tied ? before.rank : index + 1);
      expect(before.points).toBeGreaterThanOrEqual(row.points);
    });
    // Players tied on every count keep the order they joined the round in.
    const tiedLast = first.filter((row) => row.points === 0).map((row) => row.playerId);
    expect(tiedLast).toEqual(Array.from({ length: 10 }, (_, i) => `p${MOVERS + i}`));
    expect(new Set(first.filter((row) => row.points === 0).map((row) => row.rank)).size).toBe(1);
    expect(first.some((row, i) => i > 0 && row.rank === first[i - 1]!.rank)).toBe(true);
  });

  it('gives every viewer the whole board, with the order of arrival', () => {
    const room = lobby(names(100), { capacity: 100 });
    let state = tick(ok(startRound(room, 'h', PAIR, T0, seqRng())).state, START);
    state = step(state, 'p7', 'Epsilon', START + 1);
    state = step(state, 'p3', 'Epsilon', START + 2);
    const board = selectView(state, 'p50', START + 3).round!.board;
    expect(board).toHaveLength(100);
    const place = (id: string) => board.find((row) => row.playerId === id)?.place;
    expect([place('p7'), place('p3'), place('p50')]).toEqual([1, 2, null]);
  });

  it('keeps one view of a full room within a sane size', () => {
    const done = crowdRound();
    const bytes = (state: SessionState) =>
      Buffer.byteLength(JSON.stringify(selectView(state, 'p1', START)));
    // Short test ids and names; with the server's ids a result view is about 60 KB.
    expect(bytes(done)).toBeLessThan(64 * 1024);
  });
});

describe('Tim Lawan Tim with a hundred players', () => {
  it('splits them into two teams of fifty, and keeps late joiners balanced', () => {
    const room = lobby(names(97), { capacity: 100 });
    const rng = seqRng([0.9, 0.2, 0.55, 0.05, 0.7]);
    let state = ok(
      updateSettings(room, 'h', { ...room.settings, mode: 'tim-lawan-tim' }, rng),
    ).state;
    const size = (team: 'a' | 'b') => state.players.filter((p) => p.team === team).length;
    expect([size('a'), size('b')]).toEqual([49, 48]);
    for (const name of ['L1', 'L2', 'L3']) {
      state = ok(addPlayer(state, { id: name, name }, T0 + 900, rng)).state;
      expect(Math.abs(size('a') - size('b'))).toBeLessThanOrEqual(1);
    }
    expect([size('a'), size('b')]).toEqual([50, 50]);
    expect(state.players.every((p) => p.team !== null)).toBe(true);
  });

  it('plays a round of fifty against fifty to a winner', () => {
    const room = lobby(names(100), { capacity: 100 });
    const teamed = ok(
      updateSettings(room, 'h', { ...room.settings, mode: 'tim-lawan-tim' }, seqRng([0.4, 0.9])),
    ).state;
    let state = tick(ok(startRound(teamed, 'h', PAIR, T0, seqRng())).state, START);
    const teamA = state.players.filter((p) => p.team === 'a').map((p) => p.id);
    expect(teamA).toHaveLength(50);
    teamA.forEach((id, index) => {
      expect(state.phase).toBe('playing');
      state = step(state, id, 'Epsilon', START + 1 + index);
    });
    expect(state.phase).toBe('round-result');
    expect(state.history[0]).toMatchObject({ winner: 'a', endedBy: 'complete' });
    expect(state.history[0]!.arrivals).toHaveLength(50);
  });
});
