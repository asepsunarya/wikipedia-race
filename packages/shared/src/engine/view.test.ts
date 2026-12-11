import { describe, expect, it } from 'vitest';
import { GRACE_MS, INTRO_MS, MAX_STEPS_PER_ROUND, defaultSettings } from './defaults';
import { applyMove, endRoundNow, finishSession, startRound, tick } from './round';
import { addPlayer, setConnected, setWatching, updateSettings } from './session';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng } from './testkit';
import type { SessionSettings, SessionState } from './types';
import { selectView } from './view';

const SEATS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const TITLE_MAX = 255;
const longTitle = (round: number, step: number) => `${round}-${step}`.padEnd(TITLE_MAX, 'x');

/** Ten finished rounds in which all eight seats walked the step limit on the longest titles. */
function tenRoundsAtTheLimits(): SessionState {
  const ended = ok(endRoundNow(playing(SEATS, { settings: { roundCount: 10 } }), 'a', NOW)).state;
  const [first] = ended.history;
  const route = (round: number) => ({
    route: Array.from({ length: MAX_STEPS_PER_ROUND + 1 }, (_, step) => longTitle(round, step)),
    steps: MAX_STEPS_PER_ROUND,
    arrived: false,
  });
  return {
    ...ended,
    history: Array.from({ length: 10 }, (_, index) => ({
      ...first!,
      index,
      routes: Object.fromEntries(SEATS.map((name) => [name.toLowerCase(), route(index)])),
      relayRoute: route(index),
    })),
  };
}

describe('selectView', () => {
  it("Balapan never sends another player's article or route before the round ends", () => {
    const s = link(link(playing(['A', 'B', 'C']), 'b', 'Beta'), 'b', 'Delta');
    const v = selectView(s, 'a', NOW);
    expect(v.round!.board.find((r) => r.playerId === 'b')).toEqual({
      playerId: 'b',
      steps: 2,
      arrived: false,
      place: null,
      dropped: false,
      hinted: false,
      current: null,
      route: null,
    });
    expect(JSON.stringify(v)).not.toContain('Delta');
    expect(selectView(s, 'b', NOW).round!.me).toEqual({
      route: ['Alfa', 'Beta', 'Delta'],
      trail: ['Alfa', 'Beta', 'Delta'],
      arrived: false,
    });
    expect(selectView(s, 'b', NOW).round!.board.find((r) => r.playerId === 'b')).toMatchObject({
      current: 'Delta',
      route: ['Alfa', 'Beta', 'Delta'],
    });
  });

  it('an arrived opponent shows as arrived, still without a route', () => {
    const v = selectView(link(playing(['A', 'B', 'C']), 'b', 'Epsilon'), 'a', NOW);
    expect(v.round!.board.find((r) => r.playerId === 'b')).toMatchObject({
      arrived: true,
      steps: 1,
      current: null,
      route: null,
    });
  });

  describe('Balapan, once the viewer has arrived', () => {
    const race = () =>
      link(link(link(playing(['A', 'B', 'C', 'D']), 'b', 'Beta'), 'c', 'Gama'), 'c', 'Delta');

    it("shows every other participant's current article, still without their route", () => {
      const s = link(link(race(), 'a', 'Epsilon'), 'd', 'Epsilon');
      const board = selectView(s, 'a', NOW).round!.board;
      expect(board).toEqual([
        {
          playerId: 'a',
          steps: 1,
          arrived: true,
          place: 1,
          dropped: false,
          hinted: false,
          current: 'Epsilon',
          route: ['Alfa', 'Epsilon'],
        },
        {
          playerId: 'b',
          steps: 1,
          arrived: false,
          place: null,
          dropped: false,
          hinted: false,
          current: 'Beta',
          route: null,
        },
        {
          playerId: 'c',
          steps: 2,
          arrived: false,
          place: null,
          dropped: false,
          hinted: false,
          current: 'Delta',
          route: null,
        },
        {
          playerId: 'd',
          steps: 1,
          arrived: true,
          place: 2,
          dropped: false,
          hinted: false,
          current: 'Epsilon',
          route: null,
        },
      ]);
      expect(JSON.stringify(selectView(s, 'a', NOW))).not.toContain('Gama');
    });

    it('switches to the open board in the very move that arrives', () => {
      const before = race();
      expect(selectView(before, 'a', NOW).round!.board.map((r) => r.current)).toEqual([
        'Alfa',
        null,
        null,
        null,
      ]);
      const after = link(before, 'a', 'Epsilon');
      expect(selectView(after, 'a', NOW).round!.board.map((r) => r.current)).toEqual([
        'Epsilon',
        'Beta',
        'Delta',
        'Alfa',
      ]);
    });

    it('a participant still racing sees no article of anyone else', () => {
      const s = link(race(), 'a', 'Epsilon');
      for (const viewer of ['b', 'c', 'd']) {
        const others = selectView(s, viewer, NOW).round!.board.filter((r) => r.playerId !== viewer);
        expect(others.map((r) => [r.current, r.route])).toEqual([
          [null, null],
          [null, null],
          [null, null],
        ]);
      }
      expect(JSON.stringify(selectView(s, 'b', NOW))).not.toContain('Delta');
      expect(JSON.stringify(selectView(s, 'd', NOW))).not.toContain('Beta');
    });

    it('a dropped participant sees no article of anyone else', () => {
      let s = setConnected(playing(['A', 'B', 'C']), 'c', false, NOW);
      s = tick(link(link(s, 'b', 'Beta'), 'a', 'Epsilon'), NOW + GRACE_MS);
      expect(s.round!.dropped).toEqual(['c']);
      s = setConnected(s, 'c', true, NOW + GRACE_MS);
      const v = selectView(s, 'c', NOW + GRACE_MS);
      expect(v.round!.board.filter((r) => r.playerId !== 'c').map((r) => r.current)).toEqual([
        null,
        null,
      ]);
      expect(JSON.stringify(v)).not.toContain('Beta');
    });

    it('a member watching by choice sees where every participant is, without their route', () => {
      let s = ok(setWatching(lobby(['A', 'B', 'W']), 'a', 'w', true)).state;
      s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      s = link(s, 'b', 'Beta');
      const racing = selectView(s, 'w', NOW);
      expect(racing.you.participating).toBe(false);
      expect(racing.round!.me).toBeNull();
      expect(racing.round!.board.map((r) => [r.current, r.route])).toEqual([
        ['Alfa', null],
        ['Beta', null],
      ]);
      const arrived = selectView(link(s, 'a', 'Epsilon'), 'w', NOW);
      expect(arrived.round!.board.map((r) => [r.current, r.route])).toEqual([
        ['Epsilon', null],
        ['Beta', null],
      ]);
    });

    it('a late joiner sees no article, even with players arrived', () => {
      let s = link(link(playing(['A', 'B']), 'b', 'Beta'), 'a', 'Epsilon');
      s = ok(addPlayer(s, { id: 'c', name: 'C' }, NOW, seqRng())).state;
      expect(JSON.stringify(selectView(s, 'c', NOW))).not.toContain('Beta');
    });

    it('a member who was disconnected when the round started sees no article on coming back', () => {
      let s = setConnected(lobby(['A', 'B', 'C']), 'c', false, T0);
      s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      s = setConnected(link(link(s, 'b', 'Beta'), 'a', 'Epsilon'), 'c', true, NOW);
      const v = selectView(s, 'c', NOW);
      expect([v.you.participating, v.round!.me]).toEqual([false, null]);
      expect(JSON.stringify(v)).not.toContain('Beta');
    });

    it('the presenter screen sees no article, with a watcher in the room or without', () => {
      let s = ok(setWatching(lobby(['A', 'B', 'W', 'P']), 'a', 'w', true)).state;
      s = { ...s, players: s.players.map((p) => (p.id === 'p' ? { ...p, role: 'presenter' } : p)) };
      s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      s = link(link(s, 'b', 'Beta'), 'a', 'Epsilon');
      const v = selectView(s, 'p', NOW);
      expect(v.round!.board.map((r) => [r.current, r.route])).toEqual([
        [null, null],
        [null, null],
      ]);
      expect(JSON.stringify(v)).not.toContain('Beta');
    });
  });

  it('a late joiner sees what an opponent sees', () => {
    const s = ok(
      addPlayer(link(playing(['A', 'B']), 'b', 'Beta'), { id: 'c', name: 'C' }, NOW, seqRng()),
    ).state;
    const v = selectView(s, 'c', NOW);
    expect(v.you.participating).toBe(false);
    expect(v.round!.me).toBeNull();
    expect(JSON.stringify(v)).not.toContain('Beta');
  });

  it('a custom pair stays hidden from non-hosts until the intro', () => {
    const pair = { start: 'Rendang', target: 'Albert Einstein' };
    const settings = {
      ...defaultSettings(),
      perRound: true,
      rounds: [
        { ...defaultSettings().rounds[0]!, difficulty: 'hard', pair },
        ...defaultSettings().rounds.slice(1),
      ],
    } as SessionSettings;
    const s = ok(updateSettings(lobby(['A', 'B']), 'a', settings, seqRng())).state;
    expect(selectView(s, 'a', T0).settings.rounds[0]).toMatchObject({
      pairKind: 'custom',
      pair,
      effectiveTimerSec: 240,
      timerSec: null,
    });
    expect(selectView(s, 'b', T0).settings.rounds[0]).toMatchObject({
      pairKind: 'custom',
      pair: null,
    });
    expect(JSON.stringify(selectView(s, 'b', T0))).not.toContain('Rendang');
    const intro = ok(startRound(s, 'a', pair, T0, seqRng())).state;
    expect(selectView(intro, 'b', T0).round!.pair).toEqual(pair);
  });

  it('after the round every route is public', () => {
    const s = ok(endRoundNow(link(playing(['A', 'B']), 'b', 'Beta'), 'a', NOW)).state;
    const v = selectView(s, 'a', NOW);
    expect(v.round).toBeNull();
    expect(v.outcomes[0]!.routes.b).toEqual({ route: ['Alfa', 'Beta'], steps: 1, arrived: false });
  });

  it('carries server time, host flag and the reason the host cannot start', () => {
    const v = selectView(lobby(['A', 'B']), 'a', T0 + 7);
    expect(v).toMatchObject({
      serverNow: T0 + 7,
      you: { id: 'a', isHost: true, role: 'player' },
      startBlocked: null,
    });
    expect(v.players[1]).toEqual({
      id: 'b',
      name: 'B',
      role: 'player',
      isHost: false,
      connected: true,
      watching: false,
      team: null,
    });
    expect(selectView(lobby(['A']), 'b', T0).you).toMatchObject({ isHost: false });
  });

  it('exposes the Balapan standings and the active round settings', () => {
    const v = selectView(playing(['A', 'B'], { pair: PAIR }), 'a', NOW);
    expect(v.session).toEqual({ mode: 'balapan', standings: [] });
    expect(v.round).toMatchObject({
      index: 0,
      pair: PAIR,
      backAllowed: true,
      timerSec: 180,
      endsAt: T0 + 5_000 + 180_000,
    });
  });

  it('keeps the view of a round at the step limit small, whatever the titles', () => {
    const long = (n: number) => `${n}`.padEnd(255, 'x');
    let s = playing(['A', 'B']);
    for (let step = 0; step < MAX_STEPS_PER_ROUND; step += 1) s = link(s, 'b', long(step));
    expect(applyMove(s, 'b', { via: 'link', toTitle: long(-1) }, NOW)).toMatchObject({ ok: false });
    expect(JSON.stringify(selectView(s, 'b', NOW)).length).toBeLessThan(256 * 1024);
  });

  it('sends the finished rounds only to the screens that draw them', () => {
    const lobbyView = selectView(lobby(['A', 'B']), 'a', T0);
    expect(lobbyView.outcomes).toEqual([]);
    const ended = ok(endRoundNow(link(playing(['A', 'B']), 'b', 'Beta'), 'a', NOW)).state;
    expect(selectView(ended, 'b', NOW).outcomes).toHaveLength(1);
    const next = ok(startRound(ended, 'a', { start: 'Gama', target: 'Zeta' }, NOW, seqRng())).state;
    expect(selectView(next, 'b', NOW).outcomes).toEqual([]);
    expect(selectView(ok(finishSession(ended, 'a')).state, 'b', NOW).outcomes).toHaveLength(1);
  });

  it('sends the routes of the round on screen only, so ten long rounds cost about one', () => {
    const state = tenRoundsAtTheLimits();
    const view = selectView(state, 'b', NOW);
    // One round's routes: 9 routes (8 seats and a relay) of 301 titles of 255 characters plus
    // JSON quoting, about 0.7 MB; the whole view stays under 0.8 MB.
    const oneRound = 9 * (MAX_STEPS_PER_ROUND + 1) * (TITLE_MAX + 3);
    expect(JSON.stringify(view).length).toBeLessThan(oneRound + 100 * 1024);
    expect(view.outcomes.at(-1)!.routes['b']!.route).toHaveLength(MAX_STEPS_PER_ROUND + 1);
    expect(JSON.stringify(view)).not.toContain(longTitle(0, 1));
    expect(view.outcomes.map((o) => o.routes['b']!.steps)).toEqual(Array(10).fill(300));
    expect(view.outcomes.map((o) => o.relayRoute!.steps)).toEqual(Array(10).fill(300));
  });

  it('sends no route titles in the final view, only what the final screen counts', () => {
    const final = ok(finishSession(tenRoundsAtTheLimits(), 'a')).state;
    const view = selectView(final, 'b', NOW);
    for (let round = 0; round < 10; round++)
      expect(JSON.stringify(view)).not.toContain(longTitle(round, 1));
    expect(JSON.stringify(view).length).toBeLessThan(64 * 1024);
    expect(view.outcomes.map((o) => o.relayRoute!.steps)).toEqual(Array(10).fill(300));
    expect(view.outcomes.map((o) => o.routes['b']!.arrived)).toEqual(Array(10).fill(false));
  });
});
