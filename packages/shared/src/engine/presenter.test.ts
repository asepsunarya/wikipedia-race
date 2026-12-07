import { describe, expect, it } from 'vitest';
import { GRACE_MS, INTRO_MS } from './defaults';
import { endRoundNow, startBlockedReason, startRound, tick } from './round';
import { addPlayer, setConnected, setPresenter, setWatching } from './session';
import { standings } from './scoring';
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
    s = link(link(s, 'a', 'Epsilon'), 'b', 'Epsilon');
    expect(s.history[0]).toMatchObject({ endedBy: 'complete', points: { a: 2, b: 1 } });
    expect(standings(s.history).map((r) => r.playerId)).toEqual(['a', 'b']);
    expect(startRound(s, 'h', { start: 'Beta', target: 'Zeta' }, NOW, seqRng()).ok).toBe(true);
  });

  it('the presenter receives exactly what a spectator without a team receives', () => {
    let s = ok(setPresenter(lobby(['H', 'A', 'B', 'W']), 'h', true, seqRng())).state;
    s = ok(setWatching(s, 'h', 'w', true)).state;
    s = link(tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS), 'a', 'Beta');
    const view = selectView(s, 'h', NOW);
    expect(view.round).toEqual(selectView(s, 'w', NOW).round);
    expect(view.round!.me).toBeNull();
    expect(view.you).toMatchObject({ role: 'presenter', participating: false });
    expect(JSON.stringify(view.round)).not.toContain('Beta');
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
});
