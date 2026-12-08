import { normalizeTitle, sameTitle } from '../titles/titles.js';
import {
  AUTO_ADVANCE_MS,
  GRACE_MS,
  INTRO_MS,
  effectiveBans,
  effectiveRoundConfig,
  isTeamRelay,
  pairKey,
} from './defaults.js';
import { balapanScores } from './scoring.js';
import type { ArrivalFacts } from './scoring.js';
import { moveRelay, passTurn, planRelay, planTeamRelays, relayTraveler } from './relay.js';
import { completeTeams, relayWinner, roundTeams, roundWinner, teamsOf } from './teams.js';
import { travel } from './travel.js';
import type {
  ArticlePair,
  EngineResult,
  Mode,
  Move,
  MoveResult,
  PlayerId,
  RejectReason,
  Rng,
  RouteRecord,
  RoundOutcome,
  RoundScore,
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
  rng: Rng,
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
  const estafet = state.settings.mode === 'estafet';
  const teamRelay = isTeamRelay(state.settings);
  const plan = estafet
    ? planRelay(state, participants, index, start, now + INTRO_MS, rng)
    : { relayOrder: state.relayOrder, relay: null };
  const teamPlan = teamRelay
    ? planTeamRelays(
        state,
        participants,
        teamsOf(state, participants),
        index,
        start,
        now + INTRO_MS,
        rng,
      )
    : { relayOrder: plan.relayOrder, teamRelays: null };
  return {
    ok: true,
    state: {
      ...state,
      relayOrder: teamPlan.relayOrder,
      phase: 'intro',
      round: {
        index,
        difficulty: config.difficulty,
        timerSec: config.timerSec,
        pair,
        backAllowed: config.backAllowed,
        findAllowed: config.findAllowed,
        banned: effectiveBans(config.banned, pair),
        introEndsAt: now + INTRO_MS,
        startedAt: null,
        endsAt: null,
        participants,
        dropped: [],
        arrivals: [],
        hinted: [],
        travelers: estafet || teamRelay ? {} : travelers,
        relay: plan.relay,
        teamRelays: teamPlan.teamRelays,
      },
      usedPairs: state.usedPairs.includes(key) ? state.usedPairs : [...state.usedPairs, key],
      advance: null,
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
  if (round.relay !== null || round.teamRelays !== null) {
    const relayed = moveRelay(state, round, playerId, move, now);
    if (!relayed.ok) return relayed;
    const withMove = { ...state, round: relayed.round };
    const settled = relayed.arrived ? settledBy(withMove) : null;
    if (settled !== null)
      return { ok: true, state: finishRound(withMove, settled, now), arrived: relayed.arrived };
    return { ok: true, state: withMove, arrived: relayed.arrived };
  }
  const traveler = round.travelers[playerId];
  if (traveler === undefined || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  if (traveler.arrivedAt !== null) return { ok: false, reason: 'already-arrived' };

  const stepped = travel(traveler, move, round);
  if ('reason' in stepped) return { ok: false, reason: stepped.reason };
  let moved = stepped.traveler;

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
 * Records that a racing player took the round's one hint. Balapan only, and only while the host
 * allows hints. The hint itself is looked up outside the engine; this is called once a link was
 * found, so a lookup that finds nothing uses nothing up.
 */
export function takeHint(state: SessionState, playerId: PlayerId, now: number): EngineResult {
  const round = state.round;
  if (state.phase !== 'playing' || round === null) return { ok: false, reason: 'not-playing' };
  if (round.endsAt !== null && now >= round.endsAt) return { ok: false, reason: 'not-playing' };
  if (!hintsAllowed(state)) return { ok: false, reason: 'hint-disabled' };
  const traveler = round.travelers[playerId];
  if (traveler === undefined || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  if (traveler.arrivedAt !== null) return { ok: false, reason: 'already-arrived' };
  if (round.hinted.includes(playerId)) return { ok: false, reason: 'hint-used' };
  return {
    ok: true,
    state: { ...state, round: { ...round, hinted: [...round.hinted, playerId] } },
  };
}

/** Whether a round of this session offers the hint: Balapan, with the host's setting on. */
export function hintsAllowed(state: SessionState): boolean {
  return state.settings.mode === 'balapan' && state.settings.hints;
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
  // A relay has one traveler for the whole room, or the whole team, whoever sends the move.
  const traveler = relayTraveler(current, playerId) ?? current.travelers[playerId];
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
  if (round.teamRelays !== null) {
    if (Object.values(round.teamRelays).some((relay) => relay.traveler.arrivedAt !== null))
      return 'complete';
    return round.participants.every((id) => round.dropped.includes(id)) ? 'timeout' : null;
  }
  if (
    state.settings.mode === 'tim-lawan-tim' &&
    completeTeams(round, roundTeams(state, round)).length > 0
  )
    return 'complete';
  if (round.relay !== null) {
    if (round.relay.traveler.arrivedAt !== null) return 'complete';
    return round.participants.every((id) => round.dropped.includes(id)) ? 'timeout' : null;
  }
  if (!nobodyLeftToArrive(round)) return null;
  return round.arrivals.length === 0 ? 'timeout' : 'complete';
}

const SHARED_GOAL_MODES: readonly Mode[] = ['tim-lawan-waktu', 'estafet'];

function routeRecord(traveler: Traveler): RouteRecord {
  return {
    route: traveler.route,
    steps: traveler.route.length - 1,
    arrived: traveler.arrivedAt !== null,
  };
}

/** Every participant's Balapan score, from their route, their arrival time and the hint. */
function roundScores(round: RoundState): Record<PlayerId, RoundScore> {
  const startedAt = round.startedAt;
  const arrivals: Record<PlayerId, ArrivalFacts> = {};
  for (const id of round.arrivals) {
    const traveler = round.travelers[id];
    if (traveler === undefined || traveler.arrivedAt === null) continue;
    arrivals[id] = {
      steps: traveler.route.length - 1,
      tookMs: startedAt === null ? 0 : Math.max(0, traveler.arrivedAt - startedAt),
      hinted: round.hinted.includes(id),
    };
  }
  const durationMs = startedAt === null || round.endsAt === null ? 0 : round.endsAt - startedAt;
  return balapanScores(round.participants, arrivals, durationMs);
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
    routes[id] = routeRecord(traveler);
  }
  const outcome: RoundOutcome = {
    index: round.index,
    mode: state.settings.mode,
    difficulty: round.difficulty,
    pair: round.pair,
    backAllowed: round.backAllowed,
    banned: round.banned,
    endedBy,
    timeLeftMs: endedBy === 'complete' ? Math.max(0, (round.endsAt ?? now) - now) : 0,
    participants: round.participants,
    arrivals: round.arrivals,
    routes,
    relayRoute: round.relay === null ? null : routeRecord(round.relay.traveler),
    teamRoutes:
      round.teamRelays === null
        ? null
        : {
            a: routeRecord(round.teamRelays.a.traveler),
            b: routeRecord(round.teamRelays.b.traveler),
          },
    points: {},
    scores: {},
    multiplier: 1,
    hinted: [],
    success: SHARED_GOAL_MODES.includes(state.settings.mode) ? endedBy === 'complete' : null,
    winner: null,
    teams: null,
  };
  if (state.settings.mode === 'balapan') {
    outcome.scores = roundScores(round);
    outcome.multiplier = round.index === state.settings.roundCount - 1 ? 2 : 1;
    outcome.hinted = round.hinted;
    for (const [id, score] of Object.entries(outcome.scores))
      outcome.points[id] = score.total * outcome.multiplier;
  }
  if (state.settings.mode === 'tim-lawan-tim') {
    outcome.teams = roundTeams(state, round);
    outcome.winner =
      round.teamRelays === null ? roundWinner(round, outcome.teams) : relayWinner(round.teamRelays);
  }
  return {
    ...state,
    phase: 'round-result',
    history: [...state.history, outcome],
    advance: state.settings.autoAdvance ? { at: now + AUTO_ADVANCE_MS, refused: null } : null,
  };
}

export function endRoundNow(state: SessionState, actorId: PlayerId, now: number): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (state.phase !== 'playing') return { ok: false, reason: 'wrong-phase' };
  return { ok: true, state: finishRound(state, 'host', now) };
}

export function finishSession(state: SessionState, actorId: PlayerId): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (state.phase !== 'round-result') return { ok: false, reason: 'wrong-phase' };
  return { ok: true, state: { ...state, phase: 'final', advance: null } };
}

/**
 * Whether the countdown of "Lanjut otomatis" has run out. The engine cannot move on by itself,
 * because the next round needs a pair only the server can draw: whoever ticks the room asks
 * this and then does what the host's "Ronde berikutnya" does.
 */
export function advanceDue(state: SessionState, now: number): boolean {
  const at = state.phase === 'round-result' ? (state.advance?.at ?? null) : null;
  return state.settings.autoAdvance && at !== null && now >= at;
}

/**
 * The countdown after the host arranged something at a round's result: it runs afresh, so no
 * round starts under a host who is still changing settings, teams, watchers or screens. A paused
 * countdown stays paused. Without "Lanjut otomatis", or outside a round's result, there is none.
 */
export function restartAdvance(state: SessionState, now: number): SessionState {
  if (state.phase !== 'round-result' || !state.settings.autoAdvance)
    return state.advance === null ? state : { ...state, advance: null };
  if (state.advance !== null && state.advance.at === null) return state;
  return { ...state, advance: { at: now + AUTO_ADVANCE_MS, refused: null } };
}

/** The host's "Jeda", and "Lanjutkan hitung mundur", which starts the full countdown again. */
export function pauseAdvance(
  state: SessionState,
  actorId: PlayerId,
  paused: boolean,
  now: number,
): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (state.phase !== 'round-result' || !state.settings.autoAdvance)
    return { ok: false, reason: 'wrong-phase' };
  const advance = { at: paused ? null : now + AUTO_ADVANCE_MS, refused: null };
  return { ok: true, state: { ...state, advance } };
}

/**
 * The automatic start was refused: the countdown stops, with the reason for the host to read,
 * and is not tried again until the host resumes it. Null when nobody can say why.
 */
export function refuseAdvance(state: SessionState, reason: RejectReason | null): SessionState {
  return state.advance === null ? state : { ...state, advance: { at: null, refused: reason } };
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
    passTurn(
      dropGonePlayers(startPlaying(removeGonePlayers(migrateHost(state, now), now), now), now),
      now,
    ),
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
