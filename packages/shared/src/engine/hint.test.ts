import { describe, expect, it } from 'vitest';
import { GRACE_MS } from './defaults';
import { endRoundNow, moveIsCurrent, startRound, takeHint, tick } from './round';
import { setConnected, setWatching } from './session';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng, teamRelayPlaying } from './testkit';
import { selectView } from './view';

describe('takeHint', () => {
  it('a racing Balapan player takes the hint once per round', () => {
    const s = ok(takeHint(playing(['A', 'B']), 'a', NOW)).state;
    expect(s.round!.hinted).toEqual(['a']);
    expect(takeHint(s, 'a', NOW)).toEqual({ ok: false, reason: 'hint-used' });
    expect(ok(takeHint(s, 'b', NOW)).state.round!.hinted).toEqual(['a', 'b']);
  });

  it('the next round starts with the hint unused again', () => {
    let s = ok(takeHint(playing(['A', 'B']), 'a', NOW)).state;
    s = ok(endRoundNow(s, 'a', NOW)).state;
    s = tick(ok(startRound(s, 'a', PAIR, NOW, seqRng())).state, NOW + 5_000);
    expect(s.round!.hinted).toEqual([]);
    expect(takeHint(s, 'a', NOW + 5_000).ok).toBe(true);
  });

  it('only while the round is being played, and before its clock runs out', () => {
    const intro = ok(startRound(lobby(['A', 'B']), 'a', PAIR, T0, seqRng())).state;
    expect(takeHint(intro, 'a', T0)).toEqual({ ok: false, reason: 'not-playing' });
    expect(takeHint(lobby(['A']), 'a', T0)).toEqual({ ok: false, reason: 'not-playing' });
    const s = playing(['A', 'B']);
    expect(takeHint(s, 'a', s.round!.endsAt!)).toEqual({ ok: false, reason: 'not-playing' });
    const over = ok(endRoundNow(s, 'a', NOW)).state;
    expect(takeHint(over, 'a', NOW)).toEqual({ ok: false, reason: 'not-playing' });
  });

  it('not for someone outside the round, a dropped player or one who has arrived', () => {
    const watching = ok(setWatching(lobby(['A', 'B', 'C']), 'c', 'c', true)).state;
    let s = tick(ok(startRound(watching, 'a', PAIR, T0, seqRng())).state, T0 + 5_000);
    expect(takeHint(s, 'c', NOW)).toEqual({ ok: false, reason: 'inactive' });
    expect(takeHint(s, 'nobody', NOW)).toEqual({ ok: false, reason: 'inactive' });
    s = link(s, 'a', 'Epsilon');
    expect(takeHint(s, 'a', NOW)).toEqual({ ok: false, reason: 'already-arrived' });
    const gone = tick(setConnected(playing(['A', 'B', 'C']), 'b', false, NOW), NOW + GRACE_MS);
    expect(gone.round!.dropped).toEqual(['b']);
    expect(takeHint(gone, 'b', NOW + GRACE_MS)).toEqual({ ok: false, reason: 'inactive' });
  });

  it('Balapan only: every other mode refuses it', () => {
    const teams = { a: 'a', b: 'b' } as const;
    const rounds = [
      playing(['A', 'B'], { settings: { mode: 'tim-lawan-waktu' } }),
      playing(['A', 'B'], { settings: { mode: 'estafet' } }),
      teamRelayPlaying(['A', 'B'], teams, { teamPlay: 'serentak' }),
      teamRelayPlaying(['A', 'B'], teams),
    ];
    for (const round of rounds)
      expect(takeHint(round, 'a', NOW), round.settings.mode).toEqual({
        ok: false,
        reason: 'hint-disabled',
      });
  });

  it('refused, and nothing recorded, when the host turned hints off', () => {
    const s = playing(['A', 'B'], { settings: { hints: false } });
    expect(takeHint(s, 'a', NOW)).toEqual({ ok: false, reason: 'hint-disabled' });
    expect(s.round!.hinted).toEqual([]);
  });

  it('nothing is used up until a hint is recorded: a lookup that finds none records none', () => {
    const s = playing(['A', 'B']);
    expect(selectView(s, 'a', NOW).round!.board[0]!.hinted).toBe(false);
    const taken = ok(takeHint(s, 'a', NOW)).state;
    expect(s.round!.hinted).toEqual([]);
    expect(selectView(taken, 'a', NOW).round!.board[0]!.hinted).toBe(true);
  });

  it('a request names the round and step the player saw; a late one is stale', () => {
    const s = link(playing(['A', 'B']), 'a', 'Beta');
    expect(moveIsCurrent(s, 'a', 0, 1)).toBe(true);
    expect(moveIsCurrent(s, 'a', 0, 0)).toBe(false);
    expect(moveIsCurrent(s, 'a', 1, 1)).toBe(false);
  });
});

describe('the hint in the view', () => {
  it('the round says whether it offers the hint', () => {
    expect(selectView(playing(['A', 'B']), 'a', NOW).round!.hints).toBe(true);
    const off = playing(['A', 'B'], { settings: { hints: false } });
    expect(selectView(off, 'a', NOW).round!.hints).toBe(false);
    expect(selectView(off, 'a', NOW).settings.hints).toBe(false);
    const other = playing(['A', 'B'], { settings: { mode: 'tim-lawan-waktu' } });
    expect(selectView(other, 'a', NOW).round!.hints).toBe(false);
  });

  it('everyone who sees the board sees who took the hint, and nothing about which link', () => {
    const s = ok(takeHint(playing(['A', 'B', 'C']), 'a', NOW)).state;
    for (const viewer of ['a', 'b', 'c', 'someone-late']) {
      const board = selectView(s, viewer, NOW).round!.board;
      expect(board.map((row) => row.hinted)).toEqual([true, false, false]);
    }
    expect(selectView(s, 'b', NOW).round!.board[0]).toMatchObject({ current: null, route: null });
  });

  it('the round result carries the breakdown and who took the hint', () => {
    let s = ok(takeHint(playing(['A', 'B']), 'a', NOW)).state;
    s = link(link(s, 'a', 'Epsilon'), 'b', 'Epsilon');
    const outcome = selectView(s, 'b', NOW).outcomes.at(-1)!;
    expect(outcome.hinted).toEqual(['a']);
    expect(outcome.multiplier).toBe(1);
    expect(outcome.scores['a']).toEqual({
      steps: 500,
      time: 500,
      penalty: 150,
      total: 850,
      tookMs: 1_000,
    });
    expect(outcome.points['a']).toBe(850);
  });
});
