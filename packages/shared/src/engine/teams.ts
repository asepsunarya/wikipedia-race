import type {
  EngineResult,
  Player,
  PlayerId,
  RelayState,
  Rng,
  RoundState,
  SessionState,
  TeamId,
} from './types.js';

const TEAMS: readonly TeamId[] = ['a', 'b'];
const MOVE_PHASES: readonly SessionState['phase'][] = ['lobby', 'round-result', 'final'];

/** Splits the players at random into two teams that differ by at most one; others keep no team. */
export function assignTeams(players: Player[], rng: Rng): Player[] {
  const pool = players.filter((p) => p.role === 'player').map((p) => p.id);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return players.map((p) => {
    const place = pool.indexOf(p.id);
    return { ...p, team: place === -1 ? null : TEAMS[place % 2]! };
  });
}

export function smallerTeam(players: Player[]): TeamId {
  const size = (team: TeamId): number => players.filter((p) => p.team === team).length;
  return size('b') < size('a') ? 'b' : 'a';
}

export function setTeam(
  state: SessionState,
  actorId: PlayerId,
  targetId: PlayerId,
  team: TeamId,
): EngineResult {
  if (state.settings.mode !== 'tim-lawan-tim') return { ok: false, reason: 'wrong-phase' };
  const target = state.players.find((p) => p.id === targetId);
  if (
    !state.players.some((p) => p.id === actorId) ||
    target === undefined ||
    target.role !== 'player'
  )
    return { ok: false, reason: 'unknown-player' };
  if (actorId === state.hostId) {
    if (!MOVE_PHASES.includes(state.phase)) return { ok: false, reason: 'wrong-phase' };
  } else if (actorId !== targetId || state.phase !== 'lobby') {
    return { ok: false, reason: 'not-host' };
  }
  return {
    ok: true,
    state: {
      ...state,
      players: state.players.map((p) => (p.id === targetId ? { ...p, team } : p)),
    },
  };
}

/** The team of each of these players who has one. */
export function teamsOf(state: SessionState, ids: PlayerId[]): Record<PlayerId, TeamId> {
  const teams: Record<PlayerId, TeamId> = {};
  for (const id of ids) {
    const team = state.players.find((p) => p.id === id)?.team;
    if (team != null) teams[id] = team;
  }
  return teams;
}

/** The team of every player taking part in the round. */
export function roundTeams(state: SessionState, round: RoundState): Record<PlayerId, TeamId> {
  return teamsOf(state, round.participants);
}

type TeamCount = { active: number; arrived: number };

function count(round: RoundState, teams: Record<PlayerId, TeamId>, team: TeamId): TeamCount {
  const members = round.participants.filter(
    (id) => teams[id] === team && !round.dropped.includes(id),
  );
  return {
    active: members.length,
    arrived: members.filter((id) => round.arrivals.includes(id)).length,
  };
}

/** Teams whose remaining members have all arrived, at least one of them having arrived. */
export function completeTeams(round: RoundState, teams: Record<PlayerId, TeamId>): TeamId[] {
  return TEAMS.filter((team) => {
    const { active, arrived } = count(round, teams, team);
    return arrived > 0 && arrived === active;
  });
}

/** The team that completed, else the team with the larger arrived share; equal shares are a draw. */
export function roundWinner(round: RoundState, teams: Record<PlayerId, TeamId>): TeamId | 'draw' {
  const complete = completeTeams(round, teams);
  if (complete.length === 1) return complete[0]!;
  const share = (team: TeamId): number => {
    const { active, arrived } = count(round, teams, team);
    return active === 0 ? 0 : arrived / active;
  };
  const [a, b] = [share('a'), share('b')];
  return a === b ? 'draw' : a > b ? 'a' : 'b';
}

/**
 * The team relay: the team whose shared article stands on the target wins. When both do, the
 * earlier arrival wins; the same moment, or no arrival at all, is a draw.
 */
export function relayWinner(relays: Record<TeamId, RelayState>): TeamId | 'draw' {
  const [a, b] = [relays.a.traveler.arrivedAt, relays.b.traveler.arrivedAt];
  if (a === null && b === null) return 'draw';
  if (b === null) return 'a';
  if (a === null) return 'b';
  return a === b ? 'draw' : a < b ? 'a' : 'b';
}
