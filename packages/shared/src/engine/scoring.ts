import type { PlayerId, RoundOutcome, SessionState, TeamId } from './types.js';

export type StandingRow = {
  playerId: PlayerId;
  points: number;
  roundsCompleted: number;
  totalSteps: number;
  rank: number;
};

export type SessionResult =
  | { mode: 'balapan'; standings: StandingRow[] }
  | { mode: 'tim-lawan-waktu'; successes: number; rounds: number; timeLeftMs: number }
  | { mode: 'estafet'; successes: number; rounds: number; totalSteps: number }
  | { mode: 'tim-lawan-tim'; wins: Record<TeamId, number>; draws: number; winner: TeamId | 'draw' };

export function balapanPoints(
  participants: PlayerId[],
  arrivals: PlayerId[],
  isLastRound: boolean,
): Record<PlayerId, number> {
  const multiplier = isLastRound ? 2 : 1;
  const points: Record<PlayerId, number> = {};
  for (const id of participants) {
    const place = arrivals.indexOf(id);
    points[id] = place === -1 ? 0 : (participants.length - place) * multiplier;
  }
  return points;
}

type Tally = Omit<StandingRow, 'rank'>;

export function standings(history: RoundOutcome[]): StandingRow[] {
  const tallies = new Map<PlayerId, Tally>();
  for (const outcome of history) {
    for (const playerId of outcome.participants) {
      const tally = tallies.get(playerId) ?? {
        playerId,
        points: 0,
        roundsCompleted: 0,
        totalSteps: 0,
      };
      tally.points += outcome.points[playerId] ?? 0;
      const record = outcome.routes[playerId];
      if (record?.arrived) {
        tally.roundsCompleted += 1;
        tally.totalSteps += record.steps;
      }
      tallies.set(playerId, tally);
    }
  }
  const sorted = [...tallies.values()].sort(compare);
  let rank = 0;
  return sorted.map((tally, i) => {
    const previous = sorted[i - 1];
    if (previous === undefined || compare(previous, tally) !== 0) rank = i + 1;
    return { ...tally, rank };
  });
}

function compare(x: Tally, y: Tally): number {
  return (
    y.points - x.points || y.roundsCompleted - x.roundsCompleted || x.totalSteps - y.totalSteps
  );
}

/**
 * The history as the session result counts it: only players still seated have a row, so the
 * presenter has none, whatever they played before, nor has a presenter the room has since lost.
 */
function withoutPresenter(state: SessionState): RoundOutcome[] {
  const seated = state.players.filter((p) => p.role === 'player').map((p) => p.id);
  return state.history.map((outcome) => ({
    ...outcome,
    participants: outcome.participants.filter((id) => seated.includes(id)),
  }));
}

export function sessionResult(state: SessionState): SessionResult {
  switch (state.settings.mode) {
    case 'balapan':
      return { mode: 'balapan', standings: standings(withoutPresenter(state)) };
    case 'tim-lawan-waktu':
      return {
        mode: 'tim-lawan-waktu',
        successes: state.history.filter((outcome) => outcome.success === true).length,
        rounds: state.history.length,
        timeLeftMs: state.history.reduce((sum, outcome) => sum + outcome.timeLeftMs, 0),
      };
    case 'estafet':
      return {
        mode: 'estafet',
        successes: state.history.filter((outcome) => outcome.success === true).length,
        rounds: state.history.length,
        totalSteps: state.history.reduce(
          (sum, outcome) => sum + (outcome.relayRoute?.steps ?? 0),
          0,
        ),
      };
    case 'tim-lawan-tim': {
      const wins = {
        a: state.history.filter((outcome) => outcome.winner === 'a').length,
        b: state.history.filter((outcome) => outcome.winner === 'b').length,
      };
      return {
        mode: 'tim-lawan-tim',
        wins,
        draws: state.history.filter((outcome) => outcome.winner === 'draw').length,
        winner: wins.a === wins.b ? 'draw' : wins.a > wins.b ? 'a' : 'b',
      };
    }
  }
}
