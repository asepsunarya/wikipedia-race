import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPACITY, GRACE_MS, INTRO_MS } from './defaults';
import { endRoundNow, startBlockedReason, startRound, tick } from './round';
import { addPlayer, setConnected, setPresenter, setWatching } from './session';
import { sessionResult, standings } from './scoring';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng } from './testkit';
import { selectView } from './view';

describe('presenter', () => {
  it('only the host can become the presenter, and only outside a round', () => {
    const s = lobby(['A', 'B']);
    expect(ok(setPresenter(s, 'a', true, seqRng())).state.players[0]).toMatchObject({
      role: 'presenter',
      team: null,
      watching: false,
    });
    expect(setPresenter(s, 'b', true, seqRng())).toEqual({ ok: false, reason: 'not-host' });
    expect(setPresenter(playing(['A', 'B']), 'a', true, seqRng())).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    const between = ok(endRoundNow(playing(['A', 'B']), 'a', NOW)).state;
    expect(setPresenter(between, 'a', true, seqRng()).ok).toBe(true);
  });

  it('the presenter is not a player: no seat, no round, no score', () => {
    let s = ok(
      setPresenter(lobby(['H', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']), 'h', true, seqRng()),
    ).state;
    s = ok(addPlayer(s, { id: 'p8', name: 'P8' }, T0, seqRng())).state;
    expect(addPlayer(s, { id: 'p9', name: 'P9' }, T0, seqRng())).toEqual({
      ok: false,
      reason: 'room-full',
    });
    expect(setPresenter(s, 'h', false, seqRng())).toEqual({ ok: false, reason: 'room-full' });
    s = ok(startRound(s, 'h', PAIR, T0, seqRng())).state;
    expect(s.round!.participants).not.toContain('h');
  });

  it('turning the presenter back into a player needs a free seat only', () => {
    const s = ok(setPresenter(lobby(['H', 'A']), 'h', true, seqRng())).state;
    expect(ok(setPresenter(s, 'h', false, seqRng())).state.players[0]).toMatchObject({
      role: 'player',
    });
  });

  it('a room with only a presenter cannot start', () => {
    const s = ok(setPresenter(lobby(['H']), 'h', true, seqRng())).state;
    expect(startBlockedReason(s)).toBe('no-players');
    expect(startRound(s, 'h', PAIR, T0, seqRng())).toEqual({ ok: false, reason: 'no-players' });
  });

  it('a round with a presenter host ends when every player has arrived', () => {
    let s = ok(setPresenter(lobby(['H', 'A', 'B']), 'h', true, seqRng())).state;
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = link(link(s, 'a', 'Epsilon'), 'b', 'Epsilon', NOW + 17_000);
    expect(s.history[0]).toMatchObject({ endedBy: 'complete', points: { a: 1000, b: 950 } });
    expect(standings(s.history).map((r) => r.playerId)).toEqual(['a', 'b']);
    expect(startRound(s, 'h', { start: 'Beta', target: 'Zeta' }, NOW, seqRng()).ok).toBe(true);
  });

  it('the presenter receives what a member watching receives, less the articles players are on', () => {
    let s = ok(setPresenter(lobby(['H', 'A', 'B', 'W']), 'h', true, seqRng())).state;
    s = ok(setWatching(s, 'h', 'w', true)).state;
    s = link(tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS), 'a', 'Beta');
    const view = selectView(s, 'h', NOW);
    const watcher = selectView(s, 'w', NOW).round!;
    expect(watcher.board.map((row) => row.current)).toEqual(['Beta', 'Alfa']);
    expect(view.round).toEqual({
      ...watcher,
      board: watcher.board.map((row) => ({ ...row, current: null })),
    });
    expect(view.round!.me).toBeNull();
    expect(view.you).toMatchObject({ role: 'presenter', participating: false });
    expect(JSON.stringify(view.round)).not.toContain('Beta');
  });

  it('in Balapan the presenter sees no article, even after players have arrived', () => {
    let s = ok(setPresenter(lobby(['H', 'A', 'B', 'C']), 'h', true, seqRng())).state;
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = link(link(link(s, 'b', 'Beta'), 'c', 'Gama'), 'a', 'Epsilon');
    expect(s.phase).toBe('playing');
    const view = selectView(s, 'h', NOW);
    expect(view.you).toMatchObject({ isHost: true, role: 'presenter', participating: false });
    expect(view.round!.board.map((r) => [r.current, r.route])).toEqual([
      [null, null],
      [null, null],
      [null, null],
    ]);
    expect(JSON.stringify(view)).not.toContain('Beta');
    expect(JSON.stringify(view)).not.toContain('Gama');
  });

  it('a presenter gone for the grace period is removed and the room gets a new host', () => {
    let s = ok(setPresenter(lobby(['H', 'A', 'B']), 'h', true, seqRng())).state;
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = tick(setConnected(s, 'h', false, NOW), NOW + GRACE_MS);
    expect([s.hostId, s.players.map((p) => p.id)]).toEqual(['a', ['a', 'b']]);
    expect(s.players[0]).toMatchObject({ role: 'player' });
  });

  it('a host presenter is kept until the grace period ends', () => {
    const s = tick(setConnected(lobby(['H', 'A']), 'h', false, NOW), NOW + GRACE_MS - 1);
    expect(s.hostId).toBe('h');
  });

  it('can be switched in the final phase', () => {
    const final = { ...lobby(['H', 'A']), phase: 'final' as const };
    expect(ok(setPresenter(final, 'h', true, seqRng())).state.players[0]).toMatchObject({
      role: 'presenter',
    });
  });

  it('asking for the role the host already has changes nothing, even in a full room', () => {
    const names = ['H', ...Array.from({ length: DEFAULT_CAPACITY - 1 }, (_, i) => `P${i}`)];
    const full = lobby(names);
    expect(ok(setPresenter(full, 'h', false, seqRng())).state).toBe(full);
    const shown = ok(setPresenter(lobby(['H', 'A']), 'h', true, seqRng())).state;
    expect(ok(setPresenter(shown, 'h', true, seqRng())).state).toBe(shown);
  });

  it('the presenter is not participating in the lobby or between rounds', () => {
    const shown = ok(setPresenter(lobby(['H', 'A']), 'h', true, seqRng())).state;
    expect(selectView(shown, 'h', NOW).you.participating).toBe(false);
    const between = ok(
      setPresenter(ok(endRoundNow(playing(['H', 'A']), 'h', NOW)).state, 'h', true, seqRng()),
    ).state;
    expect(selectView(between, 'h', NOW).you.participating).toBe(false);
  });

  it('a host presenter nobody can replace is kept past the grace period', () => {
    const shown = ok(setPresenter(lobby(['H', 'A']), 'h', true, seqRng())).state;
    const s = tick(
      setConnected(setConnected(shown, 'a', false, NOW), 'h', false, NOW),
      NOW + GRACE_MS,
    );
    expect(s.hostId).toBe('h');
    expect(s.players.map((p) => p.id)).toContain('h');
  });

  it('a host who played earlier has no standings row while presenter', () => {
    let s = link(link(playing(['H', 'A', 'B']), 'a', 'Epsilon'), 'h', 'Epsilon', NOW + 17_000);
    s = ok(endRoundNow(s, 'h', NOW + 17_000)).state;
    expect(standings(s.history).map((r) => r.playerId)).toEqual(['a', 'h', 'b']);
    s = ok(setPresenter(s, 'h', true, seqRng())).state;
    const expected = [
      { playerId: 'a', points: 1000, rank: 1 },
      { playerId: 'b', points: 0, rank: 2 },
    ];
    const result = sessionResult(s);
    expect(result.mode === 'balapan' && result.standings).toMatchObject(expected);
    for (const viewer of ['a', 'h']) {
      const view = selectView(s, viewer, NOW).session;
      expect(view?.mode === 'balapan' && view.standings).toMatchObject(expected);
      expect(JSON.stringify(view)).not.toContain('"h"');
    }
    expect(s.history[0]!.participants).toContain('h');
    s = ok(setPresenter(s, 'h', false, seqRng())).state;
    const back = sessionResult(s);
    expect(back.mode === 'balapan' && back.standings.map((r) => [r.playerId, r.points])).toEqual([
      ['a', 1000],
      ['h', 950],
      ['b', 0],
    ]);
  });

  it('a presenter who played earlier and was then removed leaves no row in the standings', () => {
    let s = link(playing(['A', 'B']), 'a', 'Epsilon');
    s = ok(endRoundNow(s, 'a', NOW)).state;
    s = ok(setPresenter(s, 'a', true, seqRng())).state;
    s = setConnected(s, 'a', false, NOW);
    s = tick(s, NOW + GRACE_MS);
    expect(s.players.map((p) => p.id)).toEqual(['b']);
    const result = sessionResult(s);
    expect(result.mode === 'balapan' && result.standings.map((r) => r.playerId)).toEqual(['b']);
  });
});
