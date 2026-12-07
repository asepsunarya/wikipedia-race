import { normalizeTitle, sameTitle } from '../titles/titles.js';
import { GRACE_MS, INTRO_MS, effectiveRoundConfig, pairKey } from './defaults.js';
import { balapanPoints } from './scoring.js';
import { completeTeams, roundTeams, roundWinner } from './teams.js';
import type {
  ArticlePair,
  EngineResult,
  Move,
  MoveResult,
  PlayerId,
  RejectReason,
  Rng,
  RouteRecord,
  RoundOutcome,
  RoundState,
  SessionState,
  Traveler,
} from './types.js';

function isGone(disconnectedAt: number | null, now: number): boolean {
  return disconnectedAt !== null && now - disconnectedAt >= GRACE_MS;
}

export function startBlockedReason(state: SessionState): RejectReason | null {
  if (state.phase !== 'lobby' && state.phase !== 'round-result') return 'wrong-phase';
  if (state.history.length >= state.settings.roundCount) return 'wrong-phase';
  const active = activePlayers(state);
  if (active.length === 0) return 'no-players';
  if (state.settings.mode === 'tim-lawan-tim') {
    const teamOf = (id: PlayerId) => state.players.find((p) => p.id === id)?.team;
    if (!(['a', 'b'] as const).every((team) => active.some((id) => teamOf(id) === team)))
      return 'team-empty';
  }
  return null;
}

function activePlayers(state: SessionState): PlayerId[] {
  return state.players
    .filter((p) => p.role === 'player' && !p.watching && p.disconnectedAt === null)
    .map((p) => p.id);
}

export function startRound(
  state: SessionState,
  actorId: PlayerId,
  pair: ArticlePair,
  now: number,
  // Reserved for team balancing.
  _rng: Rng,
): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  const blocked = startBlockedReason(state);
  if (blocked !== null) return { ok: false, reason: blocked };
  const index = state.history.length;
  const config = effectiveRoundConfig(state.settings, index);
  const participants = activePlayers(state);
  const start = normalizeTitle(pair.start);
  const travelers: Record<PlayerId, Traveler> = {};
  for (const id of participants)
    travelers[id] = { route: [start], trail: [start], arrivedAt: null };
  const key = pairKey(pair);
  return {
    ok: true,
    state: {
      ...state,
      phase: 'intro',
      round: {
        index,
        difficulty: config.difficulty,
        timerSec: config.timerSec,
        pair,
        backAllowed: config.difficulty !== 'professional',
        introEndsAt: now + INTRO_MS,
        startedAt: null,
        endsAt: null,
        participants,
        dropped: [],
        arrivals: [],
        travelers,
        relay: null,
      },
      usedPairs: state.usedPairs.includes(key) ? state.usedPairs : [...state.usedPairs, key],
    },
  };
}

export function applyMove(
  state: SessionState,
  playerId: PlayerId,
  move: Move,
  now: number,
): MoveResult {
  const round = state.round;
  if (state.phase !== 'playing' || round === null) return { ok: false, reason: 'not-playing' };
  if (round.endsAt !== null && now >= round.endsAt) return { ok: false, reason: 'not-playing' };
  const traveler = round.travelers[playerId];
  if (traveler === undefined || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  if (traveler.arrivedAt !== null) return { ok: false, reason: 'already-arrived' };

  let moved: Traveler;
  if (move.via === 'back') {
    if (!round.backAllowed) return { ok: false, reason: 'back-disabled' };
    const trail = traveler.trail.slice(0, -1);
    const previous = trail[trail.length - 1];
    if (previous === undefined) return { ok: false, reason: 'nothing-to-go-back' };
    moved = { ...traveler, route: [...traveler.route, previous], trail };
  } else {
    const title = normalizeTitle(move.toTitle);
    moved = { ...traveler, route: [...traveler.route, title], trail: [...traveler.trail, title] };
  }

  const current = moved.route[moved.route.length - 1] ?? '';
  const arrived = sameTitle(current, round.pair.target);
  if (arrived) moved = { ...moved, arrivedAt: now };
  const next: RoundState = {
    ...round,
    travelers: { ...round.travelers, [playerId]: moved },
    arrivals: arrived ? [...round.arrivals, playerId] : round.arrivals,
  };
  const withMove = { ...state, round: next };
  const settled = arrived ? settledBy(withMove) : null;
  if (settled !== null) return { ok: true, state: finishRound(withMove, settled, now), arrived };
  return { ok: true, state: withMove, arrived };
}

/**
 * Whether a move was made against the room as it is now: the round it names is
 * the one in progress and the player's step count is the one they saw. A
 * repeated or late move fails this and must not change anything.
 */
export function moveIsCurrent(
  state: SessionState,
  playerId: PlayerId,
  round: number,
  step: number,
): boolean {
  const current = state.round;
  if (current === null || (state.phase !== 'intro' && state.phase !== 'playing')) return false;
  const traveler = current.travelers[playerId];
  return current.index === round && traveler !== undefined && traveler.route.length - 1 === step;
}

function nobodyLeftToArrive(round: RoundState): boolean {
  return round.participants.every(
    (id) => round.dropped.includes(id) || round.arrivals.includes(id),
  );
}

/** How the round ends right now without the timer or the host, or null when it goes on. */
function settledBy(state: SessionState): RoundOutcome['endedBy'] | null {
  const round = state.round;
  if (round === null) return null;
  if (
    state.settings.mode === 'tim-lawan-tim' &&
    completeTeams(round, roundTeams(state, round)).length > 0
  )
    return 'complete';
  if (!nobodyLeftToArrive(round)) return null;
  return round.arrivals.length === 0 ? 'timeout' : 'complete';
}

function finishRound(
  state: SessionState,
  endedBy: RoundOutcome['endedBy'],
  now: number,
): SessionState {
  const round = state.round;
  if (round === null) return state;
  const routes: Record<PlayerId, RouteRecord> = {};
  for (const id of round.participants) {
    const traveler = round.travelers[id];
    if (traveler === undefined) continue;
    routes[id] = {
      route: traveler.route,
      steps: traveler.route.length - 1,
      arrived: traveler.arrivedAt !== null,
    };
  }
  const outcome: RoundOutcome = {
    index: round.index,
    mode: state.settings.mode,
    difficulty: round.difficulty,
    pair: round.pair,
    endedBy,
    timeLeftMs: endedBy === 'complete' ? Math.max(0, (round.endsAt ?? now) - now) : 0,
    participants: round.participants,
    arrivals: round.arrivals,
    routes,
    relayRoute: null,
    points:
      state.settings.mode === 'balapan'
        ? balapanPoints(
            round.participants,
            round.arrivals,
            round.index === state.settings.roundCount - 1,
          )
        : {},
    success: state.settings.mode === 'tim-lawan-waktu' ? endedBy === 'complete' : null,
    winner: null,
    teams: null,
  };
  if (state.settings.mode === 'tim-lawan-tim') {
    outcome.teams = roundTeams(state, round);
    outcome.winner = roundWinner(round, outcome.teams);
  }
  return { ...state, phase: 'round-result', history: [...state.history, outcome] };
}

export function endRoundNow(state: SessionState, actorId: PlayerId, now: number): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (state.phase !== 'playing') return { ok: false, reason: 'wrong-phase' };
  return { ok: true, state: finishRound(state, 'host', now) };
}

export function finishSession(state: SessionState, actorId: PlayerId): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (state.phase !== 'round-result') return { ok: false, reason: 'wrong-phase' };
  return { ok: true, state: { ...state, phase: 'final' } };
}

export function playAgain(state: SessionState, actorId: PlayerId): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (state.phase !== 'final') return { ok: false, reason: 'wrong-phase' };
  return {
    ok: true,
    state: { ...state, phase: 'lobby', round: null, history: [], relayOrder: [] },
  };
}

export function tick(state: SessionState, now: number): SessionState {
  return endRoundIfDue(
    dropGonePlayers(startPlaying(removeGonePlayers(migrateHost(state, now), now), now), now),
    now,
  );
}

function migrateHost(state: SessionState, now: number): SessionState {
  const host = state.players.find((p) => p.id === state.hostId);
  if (host === undefined || !isGone(host.disconnectedAt, now)) return state;
  const successor = state.players
    .filter((p) => p.role === 'player' && p.disconnectedAt === null)
    .sort((x, y) => x.joinedAt - y.joinedAt)[0];
  return successor === undefined ? state : { ...state, hostId: successor.id };
}

function removeGonePlayers(state: SessionState, now: number): SessionState {
  const removable = (p: SessionState['players'][number]): boolean =>
    p.id !== state.hostId &&
    isGone(p.disconnectedAt, now) &&
    (state.phase === 'lobby' || p.role === 'presenter');
  return state.players.some(removable)
    ? { ...state, players: state.players.filter((p) => !removable(p)) }
    : state;
}

function startPlaying(state: SessionState, now: number): SessionState {
  const round = state.round;
  if (state.phase !== 'intro' || round === null || now < round.introEndsAt) return state;
  return {
    ...state,
    phase: 'playing',
    round: {
      ...round,
      startedAt: round.introEndsAt,
      endsAt: round.introEndsAt + round.timerSec * 1000,
    },
  };
}

function dropGonePlayers(state: SessionState, now: number): SessionState {
  const round = state.round;
  if (state.phase !== 'playing' || round === null) return state;
  const gone = round.participants.filter((id) => {
    const player = state.players.find((p) => p.id === id);
    return (
      player !== undefined &&
      isGone(player.disconnectedAt, now) &&
      !round.arrivals.includes(id) &&
      !round.dropped.includes(id)
    );
  });
  if (gone.length === 0) return state;
  return { ...state, round: { ...round, dropped: [...round.dropped, ...gone] } };
}

function endRoundIfDue(state: SessionState, now: number): SessionState {
  const round = state.round;
  if (state.phase !== 'playing' || round === null) return state;
  const settled = settledBy(state);
  if (settled !== null) return finishRound(state, settled, now);
  if (round.endsAt !== null && now >= round.endsAt) return finishRound(state, 'timeout', now);
  return state;
}
