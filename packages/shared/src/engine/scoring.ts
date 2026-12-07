import type { PlayerId, RoundOutcome, RoundScore, SessionState, TeamId } from './types.js';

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

/** The most each of the two earned parts of a Balapan round score can be. */
export const SCORE_PART_MAX = 500;
/** What taking the round's hint costs. */
export const HINT_PENALTY = 150;
/** Whoever arrives scores at least this, whatever the route, the clock and the hint. */
export const SCORE_MIN = 50;
const SCORE_STEP = 10;

/** What the score of one arrival is worked out from. */
export type ArrivalFacts = { steps: number; tookMs: number; hinted: boolean };

function toStep(value: number): number {
  return Math.round(value / SCORE_STEP) * SCORE_STEP;
}

const NO_SCORE: RoundScore = { steps: 0, time: 0, penalty: 0, total: 0, tookMs: null };

/**
 * The Balapan score of everyone in a round. An arrival earns up to 500 for its steps (the
 * fewest steps among the arrivals over its own) and up to 500 for its time (the share of the
 * round clock that was left), loses 150 for the hint, and never scores under 50; the score is
 * rounded to the nearest 10. Whoever did not arrive scores 0.
 *
 * The parts are rounded so that what a screen shows adds up: `steps` is its part rounded to 10,
 * `time` is what is left of the rounded sum of both parts (the minimum of 50 raises it when the
 * two together fall short), and `penalty` is what the hint really took off, which the minimum
 * can make less than 150. `steps + time - penalty` is always `total`, and `total` is always the
 * formula's own result. `durationMs` is the round's clock; without one the time part is 0.
 */
export function balapanScores(
  participants: PlayerId[],
  arrivals: Record<PlayerId, ArrivalFacts>,
  durationMs: number,
): Record<PlayerId, RoundScore> {
  const fewest = Math.min(...Object.values(arrivals).map((arrival) => arrival.steps));
  const scores: Record<PlayerId, RoundScore> = {};
  for (const id of participants) {
    const arrival = arrivals[id];
    if (arrival === undefined) {
      scores[id] = NO_SCORE;
      continue;
    }
    const stepsPart = arrival.steps > 0 ? (SCORE_PART_MAX * fewest) / arrival.steps : 0;
    const left = Math.min(Math.max(durationMs - arrival.tookMs, 0), durationMs);
    const timePart = durationMs > 0 ? (SCORE_PART_MAX * left) / durationMs : 0;
    const earned = Math.max(SCORE_MIN, toStep(stepsPart + timePart));
    const penalty = arrival.hinted ? Math.min(HINT_PENALTY, earned - SCORE_MIN) : 0;
    const steps = toStep(stepsPart);
    scores[id] = {
      steps,
      time: earned - steps,
      penalty,
      total: earned - penalty,
      tookMs: arrival.tookMs,
    };
  }
  return scores;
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
