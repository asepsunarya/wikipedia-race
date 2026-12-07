import type { PlayerId, PlayerView, RoundOutcome, TeamId } from '@wiki-sprint/shared';
import { TEAMS } from '../components/Team';
import { t } from '../text/id';

/** One traveller of the replay: a player, the relay team's shared route, or one team's relay. */
export type ReplayLane = {
  key: string;
  name: string;
  /** The player's avatar colour, as in the lobby; null for a relay, which has no one player. */
  tone: number | null;
  team: TeamId | null;
  /** Every title in order, the start article first. */
  route: string[];
  arrived: boolean;
};

/** Lanes under one team, or every lane under `team: null` when the round has no teams. */
export type ReplayGroup = { team: TeamId | null; lanes: ReplayLane[] };

export type LaneTag = 'shortest' | 'longest';

/** Arrivals in order, then everyone else in the order they joined the round. */
function finishOrder(outcome: RoundOutcome): PlayerId[] {
  const rest = outcome.participants.filter((id) => !outcome.arrivals.includes(id));
  return [...outcome.arrivals, ...rest];
}

function laneSteps(lane: ReplayLane): number {
  return Math.max(0, lane.route.length - 1);
}

function playerLanes(outcome: RoundOutcome, players: PlayerView[]): ReplayLane[] {
  return finishOrder(outcome).flatMap((id) => {
    const record = outcome.routes[id];
    if (record === undefined || record.route.length === 0) return [];
    const seat = players.findIndex((p) => p.id === id);
    return [
      {
        key: id,
        name: players[seat]?.name ?? '',
        tone: Math.max(0, seat),
        team: outcome.teams?.[id] ?? null,
        route: record.route,
        arrived: outcome.arrivals.includes(id),
      },
    ];
  });
}

/**
 * The player whose own journey a lane can show: a player's lane with at least one step. A relay
 * lane is a shared article, not one player's, so it has none.
 */
export function journeyPlayer(lane: ReplayLane): PlayerId | null {
  return lane.tone !== null && laneSteps(lane) > 0 ? lane.key : null;
}

/** The team relay: one lane per team, named after the team and marked in its colour. */
function teamRelayLanes(teamRoutes: NonNullable<RoundOutcome['teamRoutes']>): ReplayLane[] {
  return TEAMS.map((team) => ({
    key: `team-${team}`,
    name: t.teams.names[team],
    tone: null,
    team,
    route: teamRoutes[team].route,
    arrived: teamRoutes[team].arrived,
  })).filter((lane) => lane.route.length > 0);
}

/**
 * The lanes of the round on the result screen, grouped by team in Tim Lawan Tim; empty when
 * nobody left the start article, as there is nothing to replay. In the team relay each team is
 * one lane, so the two lanes share a group and carry their own team mark.
 */
export function replayGroups(outcome: RoundOutcome, players: PlayerView[]): ReplayGroup[] {
  const lanes: ReplayLane[] =
    outcome.teamRoutes !== null
      ? teamRelayLanes(outcome.teamRoutes)
      : outcome.relayRoute !== null
        ? [
            {
              key: 'relay',
              name: t.relay.teamRoute,
              tone: null,
              team: null,
              route: outcome.relayRoute.route,
              arrived: outcome.relayRoute.arrived,
            },
          ]
        : playerLanes(outcome, players);
  if (!lanes.some((lane) => laneSteps(lane) > 0)) return [];
  if (outcome.teams === null || outcome.teamRoutes !== null) return [{ team: null, lanes }];
  return TEAMS.map((team) => ({ team, lanes: lanes.filter((lane) => lane.team === team) })).filter(
    (group) => group.lanes.length > 0,
  );
}

/** The tick at which every lane has shown its whole route. */
export function lastTick(lanes: ReplayLane[]): number {
  return Math.max(0, ...lanes.map(laneSteps));
}

/** At tick k a lane shows its first k + 1 titles, or all of them once it has no more steps. */
export function visibleRoute(lane: ReplayLane, tick: number): string[] {
  return lane.route.slice(0, tick + 1);
}

/**
 * "Rute terpendek" on every arrival with the fewest steps, and "Paling berliku" on the one route
 * with the most steps when at least two players moved and it is not a shortest one. A lone lane
 * has nothing to be compared with, so it gets neither.
 */
export function laneTags(lanes: ReplayLane[]): Record<string, LaneTag> {
  const tags: Record<string, LaneTag> = {};
  if (lanes.length < 2) return tags;
  const arrived = lanes.filter((lane) => lane.arrived);
  if (arrived.length > 0) {
    const fewest = Math.min(...arrived.map(laneSteps));
    for (const lane of arrived) if (laneSteps(lane) === fewest) tags[lane.key] = 'shortest';
  }
  const moved = lanes.filter((lane) => laneSteps(lane) > 0);
  if (moved.length >= 2) {
    const most = Math.max(...moved.map(laneSteps));
    const longest = moved.filter((lane) => laneSteps(lane) === most);
    if (longest.length === 1 && tags[longest[0]!.key] === undefined)
      tags[longest[0]!.key] = 'longest';
  }
  return tags;
}

/** The one line read out when the replay ends. */
export function replaySummary(lanes: ReplayLane[], tags: Record<string, LaneTag>): string {
  const tagged = (tag: LaneTag) => lanes.filter((lane) => tags[lane.key] === tag);
  const shortest = tagged('shortest');
  const longest = tagged('longest');
  const parts = [t.replay.done];
  if (shortest.length > 0)
    parts.push(
      t.replay.shortestLine(shortest.map((lane) => lane.name).join(', '), laneSteps(shortest[0]!)),
    );
  else if (!lanes.some((lane) => lane.arrived)) parts.push(t.replay.nobodyArrived);
  if (longest.length > 0)
    parts.push(t.replay.longestLine(longest[0]!.name, laneSteps(longest[0]!)));
  return parts.join(' ');
}
