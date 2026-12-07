import { normalizeTitle, sameTitle } from '../titles/titles.js';
import { RELAY_LOAD_BUFFER_MS } from './defaults.js';
import { travel } from './travel.js';
import type {
  EngineResult,
  Move,
  PlayerId,
  RejectReason,
  RelayState,
  Rng,
  RoundState,
  SessionState,
} from './types.js';

function shuffled<T>(items: T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** The first turn of a round runs from the end of the intro, plus time to load the article. */
function firstTurnEndsAt(introEndsAt: number, turnSec: number): number {
  return introEndsAt + turnSec * 1000 + RELAY_LOAD_BUFFER_MS;
}

/**
 * Who opens a round: the first of its participants in the order after the previous round's
 * opener, so the opener moves one place on among those who play, whoever sits out.
 */
function nextOpener(
  relayOrder: PlayerId[],
  participants: PlayerId[],
  previous: PlayerId | null,
): PlayerId | null {
  const from = previous === null ? -1 : relayOrder.indexOf(previous);
  for (let step = 1; step <= relayOrder.length; step += 1) {
    const id = relayOrder[(from + step) % relayOrder.length]!;
    if (participants.includes(id)) return id;
  }
  return null;
}

/**
 * The order is shuffled once per session and kept; players who join later go to the end.
 * Each round it is turned so the opener moves one place on among those who play.
 */
export function planRelay(
  state: SessionState,
  participants: PlayerId[],
  index: number,
  start: string,
  introEndsAt: number,
  rng: Rng,
): { relayOrder: PlayerId[]; relay: RelayState } {
  const playerIds = state.players.filter((p) => p.role === 'player').map((p) => p.id);
  const kept = state.relayOrder.filter((id) => playerIds.includes(id));
  const relayOrder =
    state.relayOrder.length === 0
      ? shuffled(participants, rng)
      : [
          ...kept,
          ...state.players
            .filter((p) => participants.includes(p.id) && !kept.includes(p.id))
            .sort((x, y) => x.joinedAt - y.joinedAt)
            .map((p) => p.id),
        ];
  let opener: PlayerId | null = null;
  for (const outcome of state.history.slice(0, index))
    opener = nextOpener(relayOrder, outcome.participants, opener);
  opener = nextOpener(relayOrder, participants, opener);
  const playing = relayOrder.filter((id) => participants.includes(id));
  const turn = opener === null ? 0 : playing.indexOf(opener);
  const turnOrder = [...playing.slice(turn), ...playing.slice(0, turn)];
  const traveler = { route: [start], trail: [start], arrivedAt: null };
  return {
    relayOrder,
    relay: {
      traveler,
      turnOrder,
      turnIndex: 0,
      turnEndsAt: firstTurnEndsAt(introEndsAt, state.settings.turnSec),
      suggestions: {},
    },
  };
}

function canHoldTurn(state: SessionState, round: RoundState, id: PlayerId): boolean {
  const player = state.players.find((p) => p.id === id);
  return (
    player !== undefined &&
    player.disconnectedAt === null &&
    round.participants.includes(id) &&
    !round.dropped.includes(id)
  );
}

/** The next player after `from` who can take a turn, or null when nobody can. */
function nextHolder(state: SessionState, round: RoundState, relay: RelayState): number | null {
  const count = relay.turnOrder.length;
  for (let step = 1; step <= count; step += 1) {
    const index = (relay.turnIndex + step) % count;
    if (canHoldTurn(state, round, relay.turnOrder[index]!)) return index;
  }
  return null;
}

export function moveRelay(
  state: SessionState,
  round: RoundState,
  relay: RelayState,
  playerId: PlayerId,
  move: Move,
  now: number,
): { ok: true; round: RoundState; arrived: boolean } | { ok: false; reason: RejectReason } {
  if (!round.participants.includes(playerId) || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  if (relay.turnOrder[relay.turnIndex] !== playerId) return { ok: false, reason: 'not-your-turn' };
  const stepped = travel(relay.traveler, move, round.backAllowed);
  if ('reason' in stepped) return { ok: false, reason: stepped.reason };
  const current = stepped.traveler.route[stepped.traveler.route.length - 1] ?? '';
  const arrived = sameTitle(current, round.pair.target);
  const traveler = arrived ? { ...stepped.traveler, arrivedAt: now } : stepped.traveler;
  return {
    ok: true,
    arrived,
    round: {
      ...round,
      relay: {
        ...relay,
        traveler,
        turnIndex: nextHolder(state, round, relay) ?? relay.turnIndex,
        turnEndsAt: now + state.settings.turnSec * 1000 + RELAY_LOAD_BUFFER_MS,
        suggestions: {},
      },
    },
  };
}

/** Each other participant keeps at most one suggestion; the player whose turn it is makes none. */
export function suggest(state: SessionState, playerId: PlayerId, title: string): EngineResult {
  const round = state.round;
  if (state.phase !== 'playing' || round === null || round.relay === null)
    return { ok: false, reason: 'not-playing' };
  if (!round.participants.includes(playerId) || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  if (round.relay.turnOrder[round.relay.turnIndex] === playerId)
    return { ok: false, reason: 'own-turn' };
  const relay = {
    ...round.relay,
    suggestions: { ...round.relay.suggestions, [playerId]: normalizeTitle(title) },
  };
  return { ok: true, state: { ...state, round: { ...round, relay } } };
}

/**
 * A turn passes when its holder can no longer play (the next holder gets a full turn)
 * or when it runs out (no step is counted, and the time is not extended for loading).
 * Either way the new holder gets a full turn from the moment the server passes it.
 */
export function passTurn(state: SessionState, now: number): SessionState {
  const round = state.round;
  if (state.phase !== 'playing' || round === null || round.relay === null) return state;
  const relay = round.relay;
  const turnMs = state.settings.turnSec * 1000;
  const holder = relay.turnOrder[relay.turnIndex];
  const next = nextHolder(state, round, relay);
  if (next === null) return state;
  if (holder === undefined || !canHoldTurn(state, round, holder))
    return {
      ...state,
      round: { ...round, relay: { ...relay, turnIndex: next, turnEndsAt: now + turnMs } },
    };
  if (now < relay.turnEndsAt) return state;
  return {
    ...state,
    round: {
      ...round,
      relay: { ...relay, turnIndex: next, turnEndsAt: now + turnMs },
    },
  };
}
