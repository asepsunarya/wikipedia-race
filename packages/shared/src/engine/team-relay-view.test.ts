import { describe, expect, it } from 'vitest';
import { INTRO_MS, defaultSettings } from './defaults';
import { endRoundNow, finishSession, startRound, tick } from './round';
import { suggest } from './relay';
import { addPlayer, setPresenter, setWatching, updateSettings } from './session';
import { setTeam } from './teams';
import { NOW, PAIR, T0, link, lobby, ok, seqRng } from './testkit';
import type { SessionSettings, SessionState, TeamId } from './types';
import { selectView } from './view';

const START = T0 + INTRO_MS;
const RELAY: SessionSettings = { ...defaultSettings(), mode: 'tim-lawan-tim', teamPlay: 'estafet' };
const TEAMS_OF: Record<string, TeamId> = { a: 'a', b: 'a', c: 'b', d: 'b' };

/** Host H presents; A and B are team A, C and D team B. */
function seated(extra: (s: SessionState) => SessionState = (s) => s): SessionState {
  let s = ok(setPresenter(lobby(['H', 'A', 'B', 'C', 'D']), 'h', true, seqRng())).state;
  s = ok(updateSettings(s, 'h', RELAY, seqRng())).state;
  for (const [id, team] of Object.entries(TEAMS_OF)) s = ok(setTeam(s, 'h', id, team)).state;
  return extra(s);
}

function started(extra?: (s: SessionState) => SessionState): SessionState {
  return tick(ok(startRound(seated(extra), 'h', PAIR, T0, seqRng())).state, START);
}

const holder = (s: SessionState, team: TeamId): string => {
  const relay = s.round!.teamRelays![team];
  return relay.turnOrder[relay.turnIndex]!;
};
const mate = (s: SessionState, team: TeamId): string =>
  s.round!.teamRelays![team].turnOrder.find((id) => id !== holder(s, team))!;

/** Team A went Alfa > Beta and holds a suggestion "Zeta"; team B went Alfa > Delta > Gama, suggestion "Omega". */
function midRound(extra?: (s: SessionState) => SessionState): SessionState {
  let s = started(extra);
  s = link(s, holder(s, 'a'), 'Beta');
  s = link(s, holder(s, 'b'), 'Delta', NOW + 1_000);
  s = link(s, holder(s, 'b'), 'Gama', NOW + 2_000);
  s = ok(suggest(s, mate(s, 'a'), 'Zeta')).state;
  return ok(suggest(s, mate(s, 'b'), 'Omega')).state;
}

const TEAM_A_SECRETS = ['Beta', 'Zeta'];
const TEAM_B_SECRETS = ['Delta', 'Gama', 'Omega'];

function expectNone(view: unknown, secrets: string[]): void {
  const sent = JSON.stringify(view);
  for (const secret of secrets) expect(sent, secret).not.toContain(secret);
}

describe('selectView, estafet antar-tim', () => {
  it('a player sees the relay of their own team in full, whether or not it is their turn', () => {
    const s = midRound();
    for (const id of [holder(s, 'a'), mate(s, 'a')]) {
      const round = selectView(s, id, NOW).round!;
      expect(round.relay).toEqual({
        current: 'Beta',
        route: ['Alfa', 'Beta'],
        trail: ['Alfa', 'Beta'],
        steps: 1,
        turnOrder: s.round!.teamRelays!.a.turnOrder,
        turnPlayerId: holder(s, 'a'),
        turnEndsAt: NOW + 22_000,
        suggestions: [{ playerId: mate(s, 'a'), title: 'Zeta' }],
      });
      expect(round.me).toBeNull();
      expect(round.board).toEqual([]);
    }
    expect(selectView(s, 'c', NOW).round!.relay).toMatchObject({
      current: 'Gama',
      route: ['Alfa', 'Delta', 'Gama'],
      suggestions: [{ playerId: mate(s, 'b'), title: 'Omega' }],
    });
  });

  it('of the rival team a player gets the steps and the arrival, and nothing else', () => {
    const s = midRound();
    for (const id of ['a', 'b']) {
      const view = selectView(s, id, NOW);
      expect(view.round!.teamRelays).toEqual([
        { team: 'a', steps: 1, arrived: false, stage: null },
        { team: 'b', steps: 2, arrived: false, stage: null },
      ]);
      expectNone(view, TEAM_B_SECRETS);
      expect(view.round!.relay!.turnOrder).not.toContain('c');
      expect(view.round!.relay!.turnOrder).not.toContain('d');
    }
    for (const id of ['c', 'd']) expectNone(selectView(s, id, NOW), TEAM_A_SECRETS);
  });

  it('the rival article stays hidden during the intro and after a turn has passed', () => {
    const intro = ok(startRound(seated(), 'h', PAIR, T0, seqRng())).state;
    expect(selectView(intro, 'a', T0).round!.teamRelays).toEqual([
      { team: 'a', steps: 0, arrived: false, stage: null },
      { team: 'b', steps: 0, arrived: false, stage: null },
    ]);
    const later = tick(midRound(), NOW + 60_000);
    expectNone(selectView(later, 'a', NOW + 60_000), TEAM_B_SECRETS);
  });

  it('someone with a team who sits the round out sees what their team-mates see', () => {
    const watching = midRound((s) => {
      const joined = ok(addPlayer(s, { id: 'e', name: 'E' }, T0, seqRng())).state;
      return ok(setWatching(ok(setTeam(joined, 'h', 'e', 'b')).state, 'h', 'e', true)).state;
    });
    const view = selectView(watching, 'e', NOW);
    expect(view.you.participating).toBe(false);
    expect(view.round!.relay).toEqual(selectView(watching, 'c', NOW).round!.relay);
    expect(view.round!.relay!.turnOrder).not.toContain('e');
    expectNone(view, TEAM_A_SECRETS);
  });

  it('a late joiner is put in the smaller team and sees that team only', () => {
    const s = ok(addPlayer(midRound(), { id: 'e', name: 'E' }, NOW, seqRng())).state;
    const team = s.players.find((p) => p.id === 'e')!.team!;
    const view = selectView(s, 'e', NOW);
    expect(view.round!.relay!.current).toBe(team === 'a' ? 'Beta' : 'Gama');
    expectNone(view, team === 'a' ? TEAM_B_SECRETS : TEAM_A_SECRETS);
  });

  it('a viewer without a team gets both teams as a rival does: steps and arrival', () => {
    const s = midRound();
    const teamless: SessionState = {
      ...s,
      players: [
        ...s.players,
        {
          id: 'x',
          name: 'X',
          joinedAt: NOW,
          role: 'player',
          watching: true,
          team: null,
          disconnectedAt: null,
        },
      ],
    };
    const view = selectView(teamless, 'x', NOW);
    expect(view.round!.relay).toBeNull();
    expect(view.round!.teamRelays).toEqual([
      { team: 'a', steps: 1, arrived: false, stage: null },
      { team: 'b', steps: 2, arrived: false, stage: null },
    ]);
    expectNone(view, [...TEAM_A_SECRETS, ...TEAM_B_SECRETS]);
  });

  it('the presenter gets both relays for the big screen: title, route, holder, clock, steps', () => {
    const s = midRound();
    const round = selectView(s, 'h', NOW).round!;
    expect(round.relay).toBeNull();
    expect(round.board).toEqual([]);
    expect(round.teamRelays).toEqual([
      {
        team: 'a',
        steps: 1,
        arrived: false,
        stage: {
          current: 'Beta',
          route: ['Alfa', 'Beta'],
          turnPlayerId: holder(s, 'a'),
          turnEndsAt: NOW + 22_000,
          suggestionCount: 1,
        },
      },
      {
        team: 'b',
        steps: 2,
        arrived: false,
        stage: {
          current: 'Gama',
          route: ['Alfa', 'Delta', 'Gama'],
          turnPlayerId: holder(s, 'b'),
          turnEndsAt: NOW + 2_000 + 22_000,
          suggestionCount: 1,
        },
      },
    ]);
  });

  it('the presenter gets a count of suggestions, never their titles', () => {
    expectNone(selectView(midRound(), 'h', NOW), ['Zeta', 'Omega']);
  });

  it('only the presenter gets the stage: a host who plays is a team member like any other', () => {
    const s = midRound();
    const hostPlays: SessionState = { ...s, hostId: 'a' };
    expect(selectView(hostPlays, 'a', NOW).round!.teamRelays!.every((t) => t.stage === null)).toBe(
      true,
    );
    expectNone(selectView(hostPlays, 'a', NOW), TEAM_B_SECRETS);
  });

  it('after the round both full routes are open to everyone', () => {
    let s = midRound();
    s = link(s, holder(s, 'a'), 'Epsilon', NOW + 3_000);
    expect(s.phase).toBe('round-result');
    for (const id of ['h', 'a', 'c']) {
      const view = selectView(s, id, NOW + 4_000);
      expect(view.round).toBeNull();
      expect(view.outcomes[0]).toMatchObject({
        winner: 'a',
        teamRoutes: {
          a: { route: ['Alfa', 'Beta', 'Epsilon'], steps: 2, arrived: true },
          b: { route: ['Alfa', 'Delta', 'Gama'], steps: 2, arrived: false },
        },
      });
      expect(view.session).toMatchObject({ mode: 'tim-lawan-tim', wins: { a: 1, b: 0 } });
    }
  });

  it('earlier rounds, and the final screen, keep the team step counts but no titles', () => {
    let s = midRound();
    s = link(s, holder(s, 'a'), 'Epsilon', NOW + 3_000);
    const final = ok(finishSession(s, 'h')).state;
    expect(selectView(final, 'c', NOW + 5_000).outcomes[0]!.teamRoutes).toEqual({
      a: { route: [], steps: 2, arrived: true },
      b: { route: [], steps: 2, arrived: false },
    });
    const second = ok(startRound(s, 'h', PAIR, NOW + 5_000, seqRng())).state;
    const ended = ok(endRoundNow(tick(second, NOW + 5_000 + INTRO_MS), 'h', NOW + 20_000)).state;
    const outcomes = selectView(ended, 'c', NOW + 20_000).outcomes;
    expect(outcomes[0]!.teamRoutes!.a.route).toEqual([]);
    expect(outcomes[1]!.teamRoutes!.a.route).toEqual(['Alfa']);
  });

  it('the settings view carries the choice and the relay default timer', () => {
    const view = selectView(seated(), 'a', T0);
    expect(view.settings.teamPlay).toBe('estafet');
    expect(view.settings.rounds[0]!.effectiveTimerSec).toBe(300);
    expect(selectView(lobby(['A']), 'a', T0).settings.teamPlay).toBe('serentak');
  });

  it('serentak has no team relays in its view', () => {
    let s = ok(
      updateSettings(lobby(['A', 'B']), 'a', { ...RELAY, teamPlay: 'serentak' }, seqRng()),
    ).state;
    s = ok(setTeam(ok(setTeam(s, 'a', 'a', 'a')).state, 'a', 'b', 'b')).state;
    s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, START);
    const round = selectView(s, 'a', NOW).round!;
    expect(round.teamRelays).toBeNull();
    expect(round.relay).toBeNull();
    expect(round.board).toHaveLength(2);
  });
});
