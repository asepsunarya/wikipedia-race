import { describe, expect, it } from 'vitest';
import { INTRO_MS, MAX_STEPS_PER_ROUND } from './defaults';
import {
  applyMove,
  endRoundNow,
  finishSession,
  moveIsCurrent,
  playAgain,
  startRound,
  tick,
} from './round';
import { suggest } from './relay';
import { sessionResult } from './scoring';
import { addPlayer, setConnected, setPresenter, setWatching, updateSettings } from './session';
import { NOW, PAIR, T0, lobby, ok, playing, seqRng } from './testkit';
import type { RoundOutcome, SessionState } from './types';
import { selectView } from './view';

const EST = { settings: { mode: 'estafet', turnSec: 20 } } as const;
const START = T0 + INTRO_MS;
const holder = (s: SessionState) => s.round!.relay!.turnOrder[s.round!.relay!.turnIndex]!;

function nextRound(s: SessionState): SessionState {
  const at = s.round!.startedAt! + 1_000;
  const ended = ok(endRoundNow(s, s.hostId, at)).state;
  const started = ok(startRound(ended, ended.hostId, PAIR, at + 1_000, seqRng())).state;
  return tick(started, at + 1_000 + INTRO_MS);
}

function estafetSession(rounds: { steps: number; success: boolean }[]): SessionState {
  const history = rounds.map(({ steps, success }, index): RoundOutcome => ({
    index,
    mode: 'estafet',
    difficulty: 'medium',
    pair: PAIR,
    backAllowed: true,
    banned: [],
    endedBy: success ? 'complete' : 'timeout',
    timeLeftMs: 0,
    participants: ['a'],
    arrivals: [],
    routes: {},
    relayRoute: { route: Array.from({ length: steps + 1 }, () => 'Alfa'), steps, arrived: success },
    teamRoutes: null,
    points: {},
    scores: {},
    multiplier: 1,
    hinted: [],
    success,
    winner: null,
    teams: null,
  }));
  return { ...lobby(['A'], EST.settings), history };
}

describe('Estafet', () => {
  it('the turn order is shuffled once per session; the opener shifts by one each round', () => {
    let s = playing(['A', 'B', 'C'], EST);
    const order = s.relayOrder;
    expect([...order].sort()).toEqual(['a', 'b', 'c']);
    expect(s.round!.relay!.turnOrder).toEqual(order);
    s = nextRound(s);
    expect(s.relayOrder).toEqual(order);
    expect(s.round!.relay!.turnOrder).toEqual([order[1], order[2], order[0]]);
    s = nextRound(ok(addPlayer(s, { id: 'd', name: 'D' }, NOW, seqRng())).state);
    expect(s.relayOrder).toEqual([...order, 'd']);
    expect(s.round!.relay!.turnOrder[0]).toBe(order[2]);
  });

  it('a watcher in the order does not make the same player open two rounds running', () => {
    let s = playing(['A', 'B', 'C'], EST);
    const order = s.relayOrder as [string, string, string];
    const opener = (state: SessionState) => state.round!.relay!.turnOrder[0];
    expect(opener(s)).toBe(order[0]);
    const watchNext = (state: SessionState, id: string, watching: boolean) => {
      const at = state.round!.startedAt! + 1_000;
      const ended = ok(endRoundNow(state, state.hostId, at)).state;
      const marked = ok(setWatching(ended, ended.hostId, id, watching)).state;
      const started = ok(startRound(marked, marked.hostId, PAIR, at + 1_000, seqRng())).state;
      return tick(started, at + 1_000 + INTRO_MS);
    };
    s = watchNext(s, order[1], true);
    expect(s.round!.relay!.turnOrder).toEqual([order[2], order[0]]);
    s = watchNext(s, order[1], false);
    expect(opener(s)).toBe(order[0]);
    expect(s.round!.relay!.turnOrder).toEqual([order[0], order[1], order[2]]);
  });

  it('shuffles with the random source it is given', () => {
    const room = lobby(['A', 'B', 'C'], EST.settings);
    const orders = [
      [0, 0, 0],
      [0.99, 0.99, 0.99],
    ].map((values) => ok(startRound(room, 'a', PAIR, T0, seqRng(values))).state.relayOrder);
    expect(orders[0]).not.toEqual(orders[1]);
  });

  it('the presenter, watchers and late joiners are not in the order', () => {
    let room = ok(setWatching(lobby(['A', 'B', 'C', 'D'], EST.settings), 'd', 'd', true)).state;
    room = ok(setPresenter(room, 'a', true, seqRng())).state;
    const s = tick(ok(startRound(room, 'a', PAIR, T0, seqRng())).state, START);
    expect([...s.relayOrder].sort()).toEqual(['b', 'c']);
    expect([...s.round!.relay!.turnOrder].sort()).toEqual(['b', 'c']);
  });

  it('a player who became the presenter between rounds leaves the order', () => {
    let s = playing(['A', 'B', 'C'], EST);
    s = ok(endRoundNow(s, 'a', NOW)).state;
    s = ok(setPresenter(s, 'a', true, seqRng())).state;
    s = ok(startRound(s, 'a', PAIR, NOW + 1_000, seqRng())).state;
    expect([...s.relayOrder].sort()).toEqual(['b', 'c']);
    expect(s.round!.relay!.turnOrder).not.toContain('a');
  });

  it('only the player whose turn it is can move; then the turn passes', () => {
    const s = playing(['A', 'B'], EST);
    const [first, second] = s.round!.relay!.turnOrder as [string, string];
    expect(s.round!.relay!.turnEndsAt).toBe(START + 20_000 + 2_000);
    expect(applyMove(s, second, { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
      ok: false,
      reason: 'not-your-turn',
    });
    const moved = ok(applyMove(s, first, { via: 'link', toTitle: 'Beta' }, NOW)).state;
    expect(moved.round!.relay).toMatchObject({
      traveler: { route: ['Alfa', 'Beta'] },
      turnEndsAt: NOW + 22_000,
    });
    expect(holder(moved)).toBe(second);
  });

  it('a move from someone outside the round is inactive', () => {
    const s = ok(addPlayer(playing(['A', 'B'], EST), { id: 'w', name: 'W' }, NOW, seqRng())).state;
    expect(applyMove(s, 'w', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
      ok: false,
      reason: 'inactive',
    });
  });

  it('a turn that runs out passes on without a step', () => {
    const s = playing(['A', 'B'], EST);
    const next = tick(s, START + 22_000);
    expect(holder(next)).toBe(s.round!.relay!.turnOrder[1]);
    expect(next.round!.relay).toMatchObject({
      traveler: { route: ['Alfa'] },
      turnEndsAt: START + 42_000,
    });
  });

  it('others suggest one article each; suggestions clear when the team moves', () => {
    let s = playing(['A', 'B', 'C'], EST);
    const [h, x, y] = s.round!.relay!.turnOrder as [string, string, string];
    s = ok(suggest(ok(suggest(ok(suggest(s, x, 'Beta')).state, x, 'Gama')).state, y, 'Beta')).state;
    expect(s.round!.relay!.suggestions).toEqual({ [x]: 'Gama', [y]: 'Beta' });
    expect(suggest(s, h, 'Beta')).toEqual({ ok: false, reason: 'own-turn' });
    expect(suggest(s, 'zzz', 'Beta')).toEqual({ ok: false, reason: 'inactive' });
    expect(tick(s, START + 22_000).round!.relay!.suggestions).toEqual({ [x]: 'Gama', [y]: 'Beta' });
    expect(
      ok(applyMove(s, h, { via: 'link', toTitle: 'Gama' }, NOW)).state.round!.relay!.suggestions,
    ).toEqual({});
  });

  it('refuses suggestions from watchers and late joiners, and outside the playing phase', () => {
    const room = playing(['A', 'B'], EST);
    const late = ok(addPlayer(room, { id: 'w', name: 'W' }, NOW, seqRng())).state;
    expect(suggest(late, 'w', 'Beta')).toEqual({ ok: false, reason: 'inactive' });
    const intro = ok(startRound(lobby(['A', 'B'], EST.settings), 'a', PAIR, T0, seqRng())).state;
    expect(suggest(intro, 'b', 'Beta')).toEqual({ ok: false, reason: 'not-playing' });
    expect(suggest(lobby(['A', 'B'], EST.settings), 'b', 'Beta')).toEqual({
      ok: false,
      reason: 'not-playing',
    });
  });

  it('disconnected and dropped players are skipped', () => {
    let s = playing(['A', 'B', 'C'], EST);
    const [h, x, y] = s.round!.relay!.turnOrder as [string, string, string];
    s = setConnected(s, x, false, NOW);
    expect(holder(ok(applyMove(s, h, { via: 'link', toTitle: 'Beta' }, NOW)).state)).toBe(y);
    const passed = tick(setConnected(s, h, false, NOW), NOW + 250);
    expect(holder(passed)).toBe(y);
    expect(passed.round!.relay!.turnEndsAt).toBe(NOW + 250 + 20_000);
    const dropped = tick(s, NOW + 20_000);
    expect(dropped.round!.dropped).toEqual([x]);
    expect(
      holder(ok(applyMove(dropped, h, { via: 'link', toTitle: 'Beta' }, NOW + 20_000)).state),
    ).toBe(y);
  });

  describe('a passed turn gets a full deadline from the moment it passes', () => {
    const TEN = { settings: { mode: 'estafet', turnSec: 10 } } as const;

    function outage(reconnecting: 'holder' | 'other') {
      let s = playing(['A', 'B', 'C'], TEN);
      const [first] = s.round!.relay!.turnOrder as [string, string, string];
      s = ok(applyMove(s, first, { via: 'link', toTitle: 'Beta' }, NOW)).state;
      const [, second, third] = s.round!.relay!.turnOrder as [string, string, string];
      const everyone = [first, second, third];
      for (const id of everyone) s = setConnected(s, id, false, NOW + 11_000);
      s = tick(s, NOW + 12_500);
      const back = NOW + 26_000;
      const returning = reconnecting === 'holder' ? second : third;
      return { s: tick(setConnected(s, returning, true, back), back), back, second, third };
    }

    it.each(['holder', 'other'] as const)(
      'a room that comes back (%s first) gets a full turn that lasts',
      (who) => {
        const { s, back, second, third } = outage(who);
        expect(holder(s)).toBe(who === 'holder' ? second : third);
        expect(s.round!.relay!.turnEndsAt).toBe(back + 10_000);
        expect(holder(tick(s, back + 250))).toBe(holder(s));
      },
    );

    it('a late tick passes the turn once and gives a full turn from that tick', () => {
      const s = playing(['A', 'B', 'C'], TEN);
      const late = START + 12_000 + 35_000;
      const next = tick(s, late);
      expect(holder(next)).toBe(s.round!.relay!.turnOrder[1]);
      expect(next.round!.relay!.turnEndsAt).toBe(late + 10_000);
    });

    it('the only eligible player keeps the turn with a fresh deadline', () => {
      let s = playing(['A', 'B'], TEN);
      const [first, second] = s.round!.relay!.turnOrder as [string, string];
      s = setConnected(s, second, false, NOW);
      const at = START + 12_000;
      const next = tick(s, at);
      expect(holder(next)).toBe(first);
      expect(next.round!.relay!.turnEndsAt).toBe(at + 10_000);
    });
  });

  it('reaching the target succeeds; the timer fails the round; an empty room fails it', () => {
    let s = playing(['A'], EST);
    for (const title of ['Beta', 'Delta'])
      s = ok(applyMove(s, 'a', { via: 'link', toTitle: title }, NOW)).state;
    const done = ok(applyMove(s, 'a', { via: 'link', toTitle: 'Epsilon' }, NOW)).state;
    expect(done.history[0]).toMatchObject({
      success: true,
      endedBy: 'complete',
      relayRoute: { route: ['Alfa', 'Beta', 'Delta', 'Epsilon'], steps: 3, arrived: true },
      routes: {},
    });
    expect(tick(s, s.round!.endsAt!).history[0]).toMatchObject({
      success: false,
      endedBy: 'timeout',
    });
    expect(tick(setConnected(s, 'a', false, NOW), NOW + 20_000).history[0]).toMatchObject({
      success: false,
      endedBy: 'timeout',
    });
  });

  it('a round the host ends is a failure with the route so far', () => {
    const s = ok(applyMove(playing(['A'], EST), 'a', { via: 'link', toTitle: 'Beta' }, NOW)).state;
    expect(ok(endRoundNow(s, 'a', NOW)).state.history[0]).toMatchObject({
      success: false,
      endedBy: 'host',
      relayRoute: { route: ['Alfa', 'Beta'], steps: 1, arrived: false },
    });
  });

  it('Back is a turn like any other, and unavailable on Professional', () => {
    let s = playing(['A', 'B'], EST);
    s = ok(applyMove(s, holder(s), { via: 'link', toTitle: 'Beta' }, NOW)).state;
    s = ok(applyMove(s, holder(s), { via: 'back' }, NOW)).state;
    expect(s.round!.relay!.traveler).toMatchObject({
      route: ['Alfa', 'Beta', 'Alfa'],
      trail: ['Alfa'],
    });
    expect(applyMove(s, holder(s), { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'nothing-to-go-back',
    });
    let pro = playing(['A'], {
      settings: {
        mode: 'estafet',
        roundCount: 1,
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
      },
    });
    pro = ok(applyMove(pro, 'a', { via: 'link', toTitle: 'Beta' }, NOW)).state;
    expect(applyMove(pro, 'a', { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'back-disabled',
    });
  });

  it('uses the Estafet default timers', () => {
    expect(playing(['A'], EST).round!.timerSec).toBe(300);
  });

  it('the step count of a move is the team steps, whoever sends it', () => {
    let s = playing(['A', 'B'], EST);
    const [first, second] = s.round!.relay!.turnOrder as [string, string];
    expect([first, second, 'zzz'].map((id) => moveIsCurrent(s, id, 0, 0))).toEqual([
      true,
      true,
      true,
    ]);
    s = ok(applyMove(s, first, { via: 'link', toTitle: 'Beta' }, NOW)).state;
    expect([first, second].map((id) => moveIsCurrent(s, id, 0, 0))).toEqual([false, false]);
    expect([first, second].map((id) => moveIsCurrent(s, id, 0, 1))).toEqual([true, true]);
    expect(moveIsCurrent(s, second, 1, 1)).toBe(false);
  });

  it('everyone receives the shared position, turn and suggestions', () => {
    let s = ok(addPlayer(playing(['A', 'B'], EST), { id: 'w', name: 'W' }, NOW, seqRng())).state;
    const [h, x] = s.round!.relay!.turnOrder as [string, string];
    s = ok(suggest(s, x, 'Beta')).state;
    for (const viewer of [h, x, 'w']) {
      expect(selectView(s, viewer, NOW).round).toMatchObject({
        me: null,
        board: [],
        relay: {
          current: 'Alfa',
          route: ['Alfa'],
          steps: 0,
          turnPlayerId: h,
          suggestions: [{ playerId: x, title: 'Beta' }],
        },
      });
    }
  });

  it('the presenter sees the same shared state', () => {
    let s = playing(['A', 'B', 'C'], EST);
    s = ok(setPresenter(ok(endRoundNow(s, 'a', NOW)).state, 'a', true, seqRng())).state;
    s = tick(ok(startRound(s, 'a', PAIR, NOW + 1, seqRng())).state, NOW + 1 + INTRO_MS);
    expect(selectView(s, 'a', NOW).round).toMatchObject({
      me: null,
      board: [],
      relay: { current: 'Alfa', turnPlayerId: s.round!.relay!.turnOrder[0] },
    });
  });

  it('session result counts successes and total team steps', () => {
    expect(
      sessionResult(
        estafetSession([
          { steps: 3, success: true },
          { steps: 5, success: false },
        ]),
      ),
    ).toEqual({ mode: 'estafet', successes: 1, rounds: 2, totalSteps: 8 });
  });

  it('play again and a mode change clear the order', () => {
    const played = ok(
      finishSession(ok(endRoundNow(playing(['A', 'B'], EST), 'a', NOW)).state, 'a'),
    ).state;
    expect(played.relayOrder).toHaveLength(2);
    expect(ok(playAgain(played, 'a')).state.relayOrder).toEqual([]);
    const room = ok(startRound(lobby(['A', 'B'], EST.settings), 'a', PAIR, T0, seqRng())).state;
    const lobbyAgain = { ...room, phase: 'lobby' as const, round: null };
    const changed = ok(
      updateSettings(lobbyAgain, 'a', { ...lobbyAgain.settings, mode: 'balapan' }, seqRng()),
    ).state;
    expect(changed.relayOrder).toEqual([]);
  });
});

describe('Estafet step limit', () => {
  it("refuses the shared traveler's move after the last allowed step", () => {
    let s = playing(['A'], EST);
    for (let step = 0; step < MAX_STEPS_PER_ROUND; step += 1)
      s = ok(
        applyMove(s, 'a', { via: 'link', toTitle: step % 2 === 0 ? 'Beta' : 'Alfa' }, NOW),
      ).state;
    const relay = s.round!.relay!;
    expect(relay.traveler.route).toHaveLength(MAX_STEPS_PER_ROUND + 1);
    expect(applyMove(s, 'a', { via: 'link', toTitle: 'Gama' }, NOW)).toEqual({
      ok: false,
      reason: 'step-limit',
    });
  });
});
