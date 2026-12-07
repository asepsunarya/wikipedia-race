import { describe, expect, it } from 'vitest';
import {
  GRACE_MS,
  INTRO_MS,
  MAX_STEPS_PER_ROUND,
  defaultSettings,
  defaultTimerSec,
  effectiveRoundConfig,
} from './defaults';
import {
  applyMove,
  endRoundNow,
  moveIsCurrent,
  startBlockedReason,
  startRound,
  tick,
} from './round';
import { suggest } from './relay';
import { sessionResult } from './scoring';
import { setConnected, setWatching, updateSettings } from './session';
import { setTeam } from './teams';
import { NOW, PAIR, T0, link, lobby, ok, seqRng } from './testkit';
import type { RelayState, SessionSettings, SessionState, TeamId } from './types';

const START = T0 + INTRO_MS;
const RELAY: SessionSettings = {
  ...defaultSettings(),
  mode: 'tim-lawan-tim',
  teamPlay: 'estafet',
  turnSec: 20,
};

function room(t: Record<string, TeamId>, settings: SessionSettings = RELAY): SessionState {
  const names = Object.keys(t).map((id) => id.toUpperCase());
  const seated = ok(updateSettings(lobby(names), 'a', settings, seqRng())).state;
  return Object.entries(t).reduce(
    (acc, [id, team]) => ok(setTeam(acc, acc.hostId, id, team)).state,
    seated,
  );
}

function relayRound(t: Record<string, TeamId>, settings: SessionSettings = RELAY): SessionState {
  const seated = room(t, settings);
  return tick(ok(startRound(seated, 'a', PAIR, T0, seqRng())).state, START);
}

const FOUR = { a: 'a', b: 'a', c: 'b', d: 'b' } as const;
const relayOf = (s: SessionState, team: TeamId): RelayState => s.round!.teamRelays![team];
const holder = (s: SessionState, team: TeamId): string =>
  relayOf(s, team).turnOrder[relayOf(s, team).turnIndex]!;
const other = (s: SessionState, team: TeamId): string =>
  relayOf(s, team).turnOrder.find((id) => id !== holder(s, team))!;
const route = (s: SessionState, team: TeamId): string[] => relayOf(s, team).traveler.route;

function nextRound(s: SessionState): SessionState {
  const at = s.round!.startedAt! + 1_000;
  const ended = ok(endRoundNow(s, s.hostId, at)).state;
  const started = ok(startRound(ended, ended.hostId, PAIR, at + 1_000, seqRng())).state;
  return tick(started, at + 1_000 + INTRO_MS);
}

describe('Tim Lawan Tim, estafet antar-tim', () => {
  describe('the setting', () => {
    it('defaults to serentak, which plays as before: every player travels alone', () => {
      expect(defaultSettings().teamPlay).toBe('serentak');
      const s = relayRound(FOUR, { ...RELAY, teamPlay: 'serentak' });
      expect(s.round!.teamRelays).toBeNull();
      expect(s.round!.relay).toBeNull();
      expect(Object.keys(s.round!.travelers).sort()).toEqual(['a', 'b', 'c', 'd']);
    });

    it('belongs to Tim Lawan Tim only: any other mode gets the default back', () => {
      for (const mode of ['balapan', 'tim-lawan-waktu', 'estafet'] as const) {
        const s = ok(updateSettings(lobby(['A', 'B']), 'a', { ...RELAY, mode }, seqRng())).state;
        expect(s.settings.teamPlay).toBe('serentak');
      }
      expect(room(FOUR).settings.teamPlay).toBe('estafet');
    });

    it('is fixed once the session has started, like the mode', () => {
      const ended = ok(endRoundNow(relayRound(FOUR), 'a', NOW)).state;
      expect(
        updateSettings(ended, 'a', { ...ended.settings, teamPlay: 'serentak' }, seqRng()),
      ).toEqual({ ok: false, reason: 'wrong-phase' });
      const turn = ok(updateSettings(ended, 'a', { ...ended.settings, turnSec: 10 }, seqRng()));
      expect(turn.state.settings).toMatchObject({ teamPlay: 'estafet', turnSec: 10 });
    });

    it('the default round timer is the relay one: the difficulty default plus the extra time', () => {
      for (const difficulty of ['easy', 'medium', 'hard', 'professional'] as const) {
        expect(defaultTimerSec('tim-lawan-tim', difficulty, 'estafet')).toBe(
          defaultTimerSec('estafet', difficulty),
        );
        expect(defaultTimerSec('tim-lawan-tim', difficulty, 'serentak')).toBe(
          defaultTimerSec('balapan', difficulty),
        );
        expect(defaultTimerSec('tim-lawan-tim', difficulty)).toBe(
          defaultTimerSec('balapan', difficulty),
        );
      }
      expect(effectiveRoundConfig(RELAY, 0).timerSec).toBe(300);
      expect(relayRound(FOUR).round!.timerSec).toBe(300);
      expect(defaultTimerSec('balapan', 'medium', 'estafet')).toBe(180);
    });

    it('needs a player in each team, as Tim Lawan Tim does; one is enough', () => {
      expect(startBlockedReason(room({ a: 'a', b: 'a' }))).toBe('team-empty');
      expect(startBlockedReason(room({ a: 'a', b: 'b' }))).toBeNull();
    });
  });

  describe('two relays side by side', () => {
    it('each team starts its own relay on the start article, with its own members in turn', () => {
      const s = relayRound(FOUR);
      expect(s.round!.relay).toBeNull();
      expect(s.round!.travelers).toEqual({});
      expect(route(s, 'a')).toEqual(['Alfa']);
      expect(route(s, 'b')).toEqual(['Alfa']);
      expect([...relayOf(s, 'a').turnOrder].sort()).toEqual(['a', 'b']);
      expect([...relayOf(s, 'b').turnOrder].sort()).toEqual(['c', 'd']);
    });

    it('the first turn of both teams waits for the intro and the article to load', () => {
      const s = relayRound(FOUR);
      expect(relayOf(s, 'a').turnEndsAt).toBe(START + 20_000 + 2_000);
      expect(relayOf(s, 'b').turnEndsAt).toBe(START + 20_000 + 2_000);
    });

    it('only the holder of a team steps, once; then the turn passes inside that team', () => {
      const s = relayRound(FOUR);
      const [first, second] = [holder(s, 'a'), other(s, 'a')];
      expect(applyMove(s, second, { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
        ok: false,
        reason: 'not-your-turn',
      });
      const moved = link(s, first, 'Beta');
      expect(route(moved, 'a')).toEqual(['Alfa', 'Beta']);
      expect(holder(moved, 'a')).toBe(second);
      expect(applyMove(moved, first, { via: 'link', toTitle: 'Gama' }, NOW + 1)).toEqual({
        ok: false,
        reason: 'not-your-turn',
      });
    });

    it('a step moves the stepping team only: the other article, turn and clock stay', () => {
      const s = relayRound(FOUR);
      const before = relayOf(s, 'b');
      const moved = link(s, holder(s, 'a'), 'Beta');
      expect(relayOf(moved, 'b')).toEqual(before);
      expect(relayOf(moved, 'a').turnEndsAt).toBe(NOW + 22_000);
      const both = link(moved, holder(moved, 'b'), 'Delta', NOW + 5_000);
      expect(route(both, 'a')).toEqual(['Alfa', 'Beta']);
      expect(route(both, 'b')).toEqual(['Alfa', 'Delta']);
      expect(relayOf(both, 'a').turnEndsAt).toBe(NOW + 22_000);
      expect(relayOf(both, 'b').turnEndsAt).toBe(NOW + 5_000 + 22_000);
    });

    it('a player can never step for the other team, whoever holds the turn there', () => {
      const s = relayRound(FOUR);
      // The non-holder of team A is refused on its own team's turn, and team B does not move.
      const refused = applyMove(s, other(s, 'a'), { via: 'link', toTitle: 'Beta' }, NOW);
      expect(refused).toEqual({ ok: false, reason: 'not-your-turn' });
      // The holder of team A moves team A, never team B.
      const moved = link(s, holder(s, 'a'), 'Beta');
      expect(route(moved, 'b')).toEqual(['Alfa']);
    });

    it('a move is current against the mover own team, not the other one', () => {
      const moved = link(relayRound(FOUR), holder(relayRound(FOUR), 'a'), 'Beta');
      expect(moveIsCurrent(moved, holder(moved, 'a'), 0, 1)).toBe(true);
      expect(moveIsCurrent(moved, holder(moved, 'a'), 0, 0)).toBe(false);
      expect(moveIsCurrent(moved, holder(moved, 'b'), 0, 0)).toBe(true);
      expect(moveIsCurrent(moved, holder(moved, 'b'), 0, 1)).toBe(false);
    });

    it('Back follows the relay rule: the holder may go back, never in Professional', () => {
      const s = link(relayRound(FOUR), holder(relayRound(FOUR), 'a'), 'Beta');
      const back = ok(applyMove(s, holder(s, 'a'), { via: 'back' }, NOW + 1)).state;
      expect(route(back, 'a')).toEqual(['Alfa', 'Beta', 'Alfa']);
      expect(applyMove(s, holder(s, 'b'), { via: 'back' }, NOW + 1)).toEqual({
        ok: false,
        reason: 'nothing-to-go-back',
      });
      const pro = {
        ...RELAY,
        rounds: RELAY.rounds.map((r) => ({ ...r, difficulty: 'professional' as const })),
      };
      const hard = link(relayRound(FOUR, pro), holder(relayRound(FOUR, pro), 'a'), 'Beta');
      expect(applyMove(hard, holder(hard, 'a'), { via: 'back' }, NOW + 1)).toEqual({
        ok: false,
        reason: 'back-disabled',
      });
    });

    it('a turn that runs out passes without a step, in that team only', () => {
      const s = link(relayRound(FOUR), holder(relayRound(FOUR), 'b'), 'Delta', START + 10_000);
      // Team A's first turn ends at START + 22 s; team B's new turn at START + 32 s.
      const [first, second] = [holder(s, 'a'), other(s, 'a')];
      const waitingB = holder(s, 'b');
      const before = tick(s, START + 21_999);
      expect(holder(before, 'a')).toBe(first);
      const after = tick(s, START + 22_000);
      expect(holder(after, 'a')).toBe(second);
      expect(route(after, 'a')).toEqual(['Alfa']);
      expect(relayOf(after, 'a').turnEndsAt).toBe(START + 22_000 + 20_000);
      expect(holder(after, 'b')).toBe(waitingB);
      expect(relayOf(after, 'b').turnEndsAt).toBe(START + 10_000 + 22_000);
    });

    it('a holder who lost the connection is skipped; a dropped one stays skipped', () => {
      const s = relayRound(FOUR);
      const [first, second] = [holder(s, 'a'), other(s, 'a')];
      const away = tick(setConnected(s, first, false, NOW), NOW + 250);
      expect(holder(away, 'a')).toBe(second);
      const stepped = link(away, second, 'Beta', NOW + 500);
      expect(holder(stepped, 'a')).toBe(second);
      const dropped = tick(stepped, NOW + GRACE_MS);
      expect(dropped.round!.dropped).toEqual([first]);
      expect(applyMove(dropped, first, { via: 'link', toTitle: 'Gama' }, NOW + GRACE_MS)).toEqual({
        ok: false,
        reason: 'inactive',
      });
    });

    it('the opener moves one place on each round, inside each team', () => {
      let s = relayRound(FOUR);
      const order = s.relayOrder;
      expect([...order].sort()).toEqual(['a', 'b', 'c', 'd']);
      const openers = (state: SessionState) => [holder(state, 'a'), holder(state, 'b')];
      const first = openers(s);
      s = nextRound(s);
      expect(s.relayOrder).toEqual(order);
      const second = openers(s);
      expect(second[0]).not.toBe(first[0]);
      expect(second[1]).not.toBe(first[1]);
      s = nextRound(s);
      expect(openers(s)).toEqual(first);
    });

    it('a team of one always holds the turn', () => {
      const s = relayRound({ a: 'a', b: 'a', c: 'b' });
      expect(relayOf(s, 'b').turnOrder).toEqual(['c']);
      const moved = link(link(s, 'c', 'Beta'), 'c', 'Gama', NOW + 1);
      expect(route(moved, 'b')).toEqual(['Alfa', 'Beta', 'Gama']);
      const expired = tick(moved, NOW + 1 + 22_000);
      expect(holder(expired, 'b')).toBe('c');
      expect(route(expired, 'b')).toEqual(['Alfa', 'Beta', 'Gama']);
      expect(relayOf(expired, 'b').turnEndsAt).toBe(NOW + 1 + 22_000 + 20_000);
    });

    it('watchers and late joiners hold no turn in either team', () => {
      const seated = ok(setWatching(room({ ...FOUR, e: 'a' }), 'a', 'e', true)).state;
      const s = tick(ok(startRound(seated, 'a', PAIR, T0, seqRng())).state, START);
      expect(relayOf(s, 'a').turnOrder).not.toContain('e');
      expect(applyMove(s, 'e', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
        ok: false,
        reason: 'inactive',
      });
      expect(suggest(s, 'e', 'Beta')).toEqual({ ok: false, reason: 'inactive' });
      expect(moveIsCurrent(s, 'e', 0, 0)).toBe(false);
    });

    it('each relay stops at the step limit of a round; the other one goes on', () => {
      const s = relayRound({ a: 'a', b: 'b' });
      const full = Array.from({ length: MAX_STEPS_PER_ROUND + 1 }, (_, i) => `Artikel ${i}`);
      const relays = s.round!.teamRelays!;
      const atLimit: SessionState = {
        ...s,
        round: {
          ...s.round!,
          teamRelays: {
            ...relays,
            a: { ...relays.a, traveler: { route: full, trail: full, arrivedAt: null } },
          },
        },
      };
      expect(applyMove(atLimit, 'a', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
        ok: false,
        reason: 'step-limit',
      });
      expect(route(link(atLimit, 'b', 'Beta'), 'b')).toEqual(['Alfa', 'Beta']);
    });
  });

  describe('suggestions', () => {
    it('come from team-mates only and stay inside the team; the holder makes none', () => {
      const s = relayRound(FOUR);
      expect(suggest(s, holder(s, 'a'), 'Beta')).toEqual({ ok: false, reason: 'own-turn' });
      const suggested = ok(suggest(s, other(s, 'a'), 'beta')).state;
      expect(relayOf(suggested, 'a').suggestions).toEqual({ [other(s, 'a')]: 'Beta' });
      expect(relayOf(suggested, 'b').suggestions).toEqual({});
      const both = ok(suggest(suggested, other(s, 'b'), 'Delta')).state;
      expect(relayOf(both, 'a').suggestions).toEqual({ [other(s, 'a')]: 'Beta' });
      expect(relayOf(both, 'b').suggestions).toEqual({ [other(s, 'b')]: 'Delta' });
    });

    it('a team-mate keeps one suggestion; a step of the team clears its own list only', () => {
      const s = relayRound(FOUR);
      let next = ok(suggest(s, other(s, 'a'), 'Beta')).state;
      next = ok(suggest(next, other(s, 'a'), 'Gama')).state;
      next = ok(suggest(next, other(s, 'b'), 'Delta')).state;
      expect(relayOf(next, 'a').suggestions).toEqual({ [other(s, 'a')]: 'Gama' });
      const moved = link(next, holder(next, 'a'), 'Gama');
      expect(relayOf(moved, 'a').suggestions).toEqual({});
      expect(relayOf(moved, 'b').suggestions).toEqual({ [other(s, 'b')]: 'Delta' });
    });
  });

  describe('how a round ends', () => {
    it('the team whose article reaches the target wins the round at once', () => {
      const s = relayRound(FOUR);
      const moved = link(s, holder(s, 'b'), 'Beta');
      const result = ok(
        applyMove(moved, holder(moved, 'b'), { via: 'link', toTitle: 'epsilon' }, NOW + 5),
      );
      expect(result.arrived).toBe(true);
      expect(result.state.phase).toBe('round-result');
      const outcome = result.state.history[0]!;
      expect(outcome).toMatchObject({
        mode: 'tim-lawan-tim',
        endedBy: 'complete',
        winner: 'b',
        success: null,
        relayRoute: null,
        routes: {},
        points: {},
        teams: { a: 'a', b: 'a', c: 'b', d: 'b' },
        teamRoutes: {
          a: { route: ['Alfa'], steps: 0, arrived: false },
          b: { route: ['Alfa', 'Beta', 'Epsilon'], steps: 2, arrived: true },
        },
      });
    });

    it('the timer running out with no team arrived is a draw', () => {
      const s = link(relayRound(FOUR), holder(relayRound(FOUR), 'a'), 'Beta');
      expect(tick(s, s.round!.endsAt! - 1).phase).toBe('playing');
      const ended = tick(s, s.round!.endsAt!);
      expect(ended.phase).toBe('round-result');
      expect(ended.history[0]).toMatchObject({ endedBy: 'timeout', winner: 'draw' });
      expect(ended.history[0]!.teamRoutes!.a.steps).toBe(1);
    });

    it('the host ending the round early counts like the timer: nobody arrived, a draw', () => {
      const ended = ok(endRoundNow(relayRound(FOUR), 'a', NOW)).state;
      expect(ended.history[0]).toMatchObject({ endedBy: 'host', winner: 'draw' });
    });

    it('when both teams stand on the target, the earlier arrival wins; the same moment is a draw', () => {
      const s = relayRound(FOUR);
      const arrivedAt = (a: number | null, b: number | null): SessionState => {
        const relays = s.round!.teamRelays!;
        const at = (relay: RelayState, time: number | null): RelayState => ({
          ...relay,
          traveler: { route: ['Alfa', 'Epsilon'], trail: ['Alfa', 'Epsilon'], arrivedAt: time },
        });
        return {
          ...s,
          round: { ...s.round!, teamRelays: { a: at(relays.a, a), b: at(relays.b, b) } },
        };
      };
      const winner = (state: SessionState) => tick(state, NOW + 10).history[0]!.winner;
      expect(winner(arrivedAt(NOW + 2, NOW + 1))).toBe('b');
      expect(winner(arrivedAt(NOW + 1, NOW + 2))).toBe('a');
      expect(winner(arrivedAt(NOW + 1, NOW + 1))).toBe('draw');
      expect(tick(arrivedAt(NOW + 1, NOW + 1), NOW + 10).history[0]!.endedBy).toBe('complete');
      expect(
        ok(endRoundNow(arrivedAt(NOW + 1, null), 'a', NOW + 10)).state.history[0]!.winner,
      ).toBe('a');
    });

    it('a team with nobody left to hold a turn stops; the round goes on for the other team', () => {
      let s = relayRound(FOUR);
      for (const id of relayOf(s, 'a').turnOrder) s = setConnected(s, id, false, NOW);
      const stalled = tick(s, NOW + GRACE_MS);
      expect(stalled.phase).toBe('playing');
      expect([...stalled.round!.dropped].sort()).toEqual(['a', 'b']);
      const later = tick(stalled, NOW + GRACE_MS + 60_000);
      expect(later.phase).toBe('playing');
      expect(route(later, 'a')).toEqual(['Alfa']);
      const moved = link(later, holder(later, 'b'), 'Beta', NOW + GRACE_MS + 60_001);
      const won = link(moved, holder(moved, 'b'), 'Epsilon', NOW + GRACE_MS + 60_002);
      expect(won.history[0]).toMatchObject({ endedBy: 'complete', winner: 'b' });
    });

    it('a team that everyone left does not win: with the other team not arrived the timer makes it a draw', () => {
      let s = relayRound(FOUR);
      for (const id of relayOf(s, 'a').turnOrder) s = setConnected(s, id, false, NOW);
      const ended = tick(tick(s, NOW + GRACE_MS), s.round!.endsAt!);
      expect(ended.history[0]).toMatchObject({ endedBy: 'timeout', winner: 'draw' });
    });

    it('with every participant dropped the round ends as a timed-out draw', () => {
      let s = relayRound(FOUR);
      for (const id of ['a', 'b', 'c', 'd']) s = setConnected(s, id, false, NOW);
      const ended = tick(s, NOW + GRACE_MS);
      expect(ended.phase).toBe('round-result');
      expect(ended.history[0]).toMatchObject({ endedBy: 'timeout', winner: 'draw', timeLeftMs: 0 });
    });

    it('no move is taken once the round timer has run out', () => {
      const s = relayRound(FOUR);
      expect(
        applyMove(s, holder(s, 'a'), { via: 'link', toTitle: 'Epsilon' }, s.round!.endsAt!),
      ).toEqual({
        ok: false,
        reason: 'not-playing',
      });
    });
  });

  describe('the session result', () => {
    it('counts round wins per team and draws, as Tim Lawan Tim does; nobody gets points', () => {
      let s = relayRound(FOUR);
      s = link(s, holder(s, 'a'), 'Epsilon');
      s = nextRound(
        tick(ok(startRound(s, 'a', PAIR, NOW + 1_000, seqRng())).state, NOW + 1_000 + INTRO_MS),
      );
      s = ok(endRoundNow(s, 'a', s.round!.startedAt! + 5_000)).state;
      expect(s.history.map((outcome) => outcome.winner)).toEqual(['a', 'draw', 'draw']);
      expect(s.history.every((outcome) => Object.keys(outcome.points).length === 0)).toBe(true);
      expect(sessionResult(s)).toEqual({
        mode: 'tim-lawan-tim',
        wins: { a: 1, b: 0 },
        draws: 2,
        winner: 'a',
      });
    });
  });
});
