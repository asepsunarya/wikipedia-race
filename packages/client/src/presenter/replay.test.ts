import { describe, expect, it } from 'vitest';
import type { PlayerView, RoundOutcome, RouteRecord, TeamId } from '@wiki-sprint/shared';
import { t } from '../text/id';
import {
  journeyPlayer,
  lastTick,
  laneTags,
  replayGroups,
  replaySummary,
  visibleRoute,
} from './replay';
import type { ReplayLane } from './replay';

const PAIR = { start: 'Alfa', target: 'Zeta' };

function player(id: string, team: TeamId | null = null): PlayerView {
  return {
    id,
    name: id.toUpperCase(),
    role: 'player',
    isHost: false,
    connected: true,
    watching: false,
    team,
  };
}

function record(route: string[]): RouteRecord {
  return { route, steps: route.length - 1, arrived: route.at(-1) === PAIR.target };
}

function outcome(
  routes: Record<string, string[]>,
  extra: Partial<RoundOutcome> = {},
): RoundOutcome {
  const ids = Object.keys(routes);
  return {
    index: 0,
    mode: 'balapan',
    difficulty: 'easy',
    pair: PAIR,
    backAllowed: true,
    banned: [],
    endedBy: 'timeout',
    timeLeftMs: 0,
    participants: ids,
    arrivals: ids.filter((id) => routes[id]!.at(-1) === PAIR.target),
    routes: Object.fromEntries(ids.map((id) => [id, record(routes[id]!)])),
    relayRoute: null,
    teamRoutes: null,
    points: {},
    scores: {},
    multiplier: 1,
    hinted: [],
    success: null,
    winner: null,
    teams: null,
    ...extra,
  };
}

function lanesOf(o: RoundOutcome, players: PlayerView[]): ReplayLane[] {
  return replayGroups(o, players).flatMap((group) => group.lanes);
}

describe('replayGroups', () => {
  it('gives one lane per player of a race, arrivals first in their order', () => {
    const o = outcome(
      {
        a: ['Alfa', 'Beta'],
        b: ['Alfa', 'Gama', 'Zeta'],
        c: ['Alfa', 'Zeta'],
      },
      { arrivals: ['c', 'b'] },
    );
    const groups = replayGroups(o, [player('a'), player('b'), player('c')]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.team).toBeNull();
    const lanes = groups[0]!.lanes;
    expect(lanes.map((lane) => lane.key)).toEqual(['c', 'b', 'a']);
    expect(lanes.map((lane) => lane.name)).toEqual(['C', 'B', 'A']);
    expect(lanes.map((lane) => lane.arrived)).toEqual([true, true, false]);
    expect(lanes.map((lane) => lane.tone)).toEqual([2, 1, 0]);
  });

  it('gives nothing when nobody moved', () => {
    const o = outcome({ a: ['Alfa'], b: ['Alfa'] });
    expect(replayGroups(o, [player('a'), player('b')])).toEqual([]);
  });

  it('gives nothing when there are no routes at all', () => {
    expect(replayGroups(outcome({}), [])).toEqual([]);
  });

  it('keeps a player who stayed on the start article when someone else moved', () => {
    const o = outcome({ a: ['Alfa'], b: ['Alfa', 'Beta'] });
    expect(lanesOf(o, [player('a'), player('b')]).map((lane) => lane.key)).toEqual(['a', 'b']);
  });

  it('groups the lanes of Tim Lawan Tim by the teams as they stood in the round', () => {
    const o = outcome(
      {
        a: ['Alfa', 'Beta'],
        b: ['Alfa', 'Zeta'],
        c: ['Alfa', 'Gama'],
      },
      { mode: 'tim-lawan-tim', teams: { a: 'b', b: 'a', c: 'b' }, winner: 'a' },
    );
    // The players' teams now differ from the round's: the round's teams count.
    const groups = replayGroups(o, [player('a', 'a'), player('b', 'b'), player('c', 'a')]);
    expect(groups.map((group) => group.team)).toEqual(['a', 'b']);
    expect(groups.map((group) => group.lanes.map((lane) => lane.key))).toEqual([['b'], ['a', 'c']]);
    expect(groups[1]!.lanes.map((lane) => lane.team)).toEqual(['b', 'b']);
  });

  it('gives the team relay one lane per team, named after the team and carrying its colour', () => {
    const o = outcome(
      {},
      {
        mode: 'tim-lawan-tim',
        participants: ['a', 'b', 'c'],
        teams: { a: 'a', b: 'a', c: 'b' },
        winner: 'b',
        teamRoutes: {
          a: record(['Alfa', 'Beta', 'Gama', 'Delta']),
          b: record(['Alfa', 'Zeta']),
        },
      },
    );
    const groups = replayGroups(o, [player('a', 'a'), player('b', 'a'), player('c', 'b')]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.team).toBeNull();
    expect(groups[0]!.lanes).toEqual([
      {
        key: 'team-a',
        name: t.teams.names.a,
        tone: null,
        team: 'a',
        route: ['Alfa', 'Beta', 'Gama', 'Delta'],
        arrived: false,
      },
      {
        key: 'team-b',
        name: t.teams.names.b,
        tone: null,
        team: 'b',
        route: ['Alfa', 'Zeta'],
        arrived: true,
      },
    ]);
    expect(laneTags(groups[0]!.lanes)).toEqual({ 'team-b': 'shortest', 'team-a': 'longest' });
  });

  it('replays nothing of a team relay in which neither team moved', () => {
    const o = outcome(
      {},
      {
        mode: 'tim-lawan-tim',
        teams: {},
        winner: 'draw',
        teamRoutes: { a: record(['Alfa']), b: record(['Alfa']) },
      },
    );
    expect(replayGroups(o, [])).toEqual([]);
  });

  it('leaves out a team with nobody in it', () => {
    const o = outcome(
      { a: ['Alfa', 'Beta'] },
      { mode: 'tim-lawan-tim', teams: { a: 'b' }, winner: 'draw' },
    );
    expect(replayGroups(o, [player('a', 'b')]).map((group) => group.team)).toEqual(['b']);
  });

  it('keeps Tim Lawan Waktu in one group, as it has one shared goal', () => {
    const o = outcome({ a: ['Alfa', 'Zeta'], b: ['Alfa', 'Beta'] }, { mode: 'tim-lawan-waktu' });
    const groups = replayGroups(o, [player('a'), player('b')]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.team).toBeNull();
  });

  it('gives the relay one lane for the route the team shared', () => {
    const relayRoute = record(['Alfa', 'Beta', 'Zeta']);
    const o = outcome({}, { mode: 'estafet', relayRoute, success: true });
    const lanes = lanesOf(o, [player('a'), player('b')]);
    expect(lanes).toHaveLength(1);
    expect(lanes[0]).toMatchObject({
      key: 'relay',
      name: t.relay.teamRoute,
      route: ['Alfa', 'Beta', 'Zeta'],
      arrived: true,
      tone: null,
    });
  });

  it('gives nothing for a relay that never left the start', () => {
    const o = outcome({}, { mode: 'estafet', relayRoute: record(['Alfa']), success: false });
    expect(replayGroups(o, [player('a')])).toEqual([]);
  });
});

describe('journeyPlayer', () => {
  it('is the player of a lane with at least one step', () => {
    const lanes = lanesOf(outcome({ a: ['Alfa', 'Beta'], b: ['Alfa'] }), [
      player('a'),
      player('b'),
    ]);
    expect(lanes.map(journeyPlayer)).toEqual(['a', null]);
  });

  it('is nobody on a relay lane, which is a shared article', () => {
    const relay = outcome({}, { mode: 'estafet', relayRoute: record(['Alfa', 'Beta']) });
    expect(lanesOf(relay, [player('a')]).map(journeyPlayer)).toEqual([null]);
    const teams = outcome(
      {},
      {
        mode: 'tim-lawan-tim',
        teamRoutes: { a: record(['Alfa', 'Beta']), b: record(['Alfa', 'Gama']) },
        teams: { a: 'a', b: 'b' },
      },
    );
    expect(lanesOf(teams, [player('a', 'a'), player('b', 'b')]).map(journeyPlayer)).toEqual([
      null,
      null,
    ]);
  });
});

describe('stepping', () => {
  const lanes = lanesOf(
    outcome(
      { a: ['Alfa', 'Beta', 'Gama', 'Zeta'], b: ['Alfa', 'Zeta'], c: ['Alfa'] },
      { arrivals: ['b', 'a'] },
    ),
    [player('a'), player('b'), player('c')],
  );

  it('ends at the longest route', () => {
    expect(lastTick(lanes)).toBe(3);
    expect(lastTick([])).toBe(0);
  });

  it('shows the first tick + 1 titles of every lane, and stops a lane at its end', () => {
    const at = (tick: number) => lanes.map((lane) => visibleRoute(lane, tick));
    expect(at(0)).toEqual([['Alfa'], ['Alfa'], ['Alfa']]);
    expect(at(1)).toEqual([['Alfa', 'Zeta'], ['Alfa', 'Beta'], ['Alfa']]);
    expect(at(3)).toEqual([['Alfa', 'Zeta'], ['Alfa', 'Beta', 'Gama', 'Zeta'], ['Alfa']]);
    expect(at(9)).toEqual(at(3));
  });
});

describe('laneTags', () => {
  const tagsFor = (routes: Record<string, string[]>) => {
    const ids = Object.keys(routes);
    return laneTags(
      lanesOf(
        outcome(routes),
        ids.map((id) => player(id)),
      ),
    );
  };

  it('marks the shortest arrival and a different, longest route', () => {
    expect(
      tagsFor({
        a: ['Alfa', 'Zeta'],
        b: ['Alfa', 'Beta', 'Zeta'],
        c: ['Alfa', 'Beta', 'Gama', 'Delta'],
      }),
    ).toEqual({ a: 'shortest', c: 'longest' });
  });

  it('marks every arrival tied for shortest', () => {
    expect(
      tagsFor({
        a: ['Alfa', 'Beta', 'Zeta'],
        b: ['Alfa', 'Gama', 'Zeta'],
        c: ['Alfa', 'Beta', 'Gama', 'Delta', 'Eta'],
      }),
    ).toEqual({ a: 'shortest', b: 'shortest', c: 'longest' });
  });

  it('marks no longest route when two routes tie for it', () => {
    expect(
      tagsFor({
        a: ['Alfa', 'Zeta'],
        b: ['Alfa', 'Beta', 'Gama'],
        c: ['Alfa', 'Gama', 'Beta'],
      }),
    ).toEqual({ a: 'shortest' });
  });

  it('marks no longest route when it is the shortest one', () => {
    expect(tagsFor({ a: ['Alfa', 'Beta', 'Zeta'], b: ['Alfa', 'Beta'] })).toEqual({
      a: 'shortest',
    });
  });

  it('marks only the longest route when nobody arrived', () => {
    expect(tagsFor({ a: ['Alfa', 'Beta'], b: ['Alfa', 'Beta', 'Gama'] })).toEqual({
      b: 'longest',
    });
  });

  it('marks no longest route when only one player moved', () => {
    expect(tagsFor({ a: ['Alfa', 'Beta', 'Gama'], b: ['Alfa'] })).toEqual({});
  });

  it('marks nothing on a lone lane: there is nothing to compare it with', () => {
    expect(tagsFor({ a: ['Alfa', 'Beta', 'Zeta'] })).toEqual({});
    const relay = outcome(
      {},
      { mode: 'estafet', relayRoute: record(['Alfa', 'Zeta']), success: true },
    );
    expect(laneTags(lanesOf(relay, []))).toEqual({});
  });
});

describe('replaySummary', () => {
  const summaryFor = (routes: Record<string, string[]>) => {
    const ids = Object.keys(routes);
    const lanes = lanesOf(
      outcome(routes),
      ids.map((id) => player(id)),
    );
    return replaySummary(lanes, laneTags(lanes));
  };

  it('names the shortest and the longest routes with their steps', () => {
    expect(
      summaryFor({
        a: ['Alfa', 'Zeta'],
        b: ['Alfa', 'Gama', 'Zeta'],
        c: ['Alfa', 'Zeta'],
        d: ['Alfa', 'Beta', 'Gama', 'Delta'],
      }),
    ).toBe(
      [t.replay.done, t.replay.shortestLine('A, C', 1), t.replay.longestLine('D', 3)].join(' '),
    );
  });

  it('says nobody arrived', () => {
    expect(summaryFor({ a: ['Alfa', 'Beta'], b: ['Alfa', 'Beta', 'Gama'] })).toBe(
      [t.replay.done, t.replay.nobodyArrived, t.replay.longestLine('B', 2)].join(' '),
    );
  });

  it('says only that the replay is done for a lone arrival', () => {
    expect(summaryFor({ a: ['Alfa', 'Zeta'] })).toBe(t.replay.done);
  });
});
