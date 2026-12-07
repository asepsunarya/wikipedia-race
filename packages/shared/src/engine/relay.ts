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
  TeamId,
  Traveler,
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

/** One relay of the round and how to put a changed one back: the room's, or one team's. */
type RelaySlot = { relay: RelayState; put: (round: RoundState, relay: RelayState) => RoundState };

const TEAMS: readonly TeamId[] = ['a', 'b'];

function relaySlots(round: RoundState): RelaySlot[] {
  if (round.relay !== null)
    return [{ relay: round.relay, put: (current, relay) => ({ ...current, relay }) }];
  if (round.teamRelays === null) return [];
  const relays = round.teamRelays;
  return TEAMS.map((team) => ({
    relay: relays[team],
    put: (current, relay) => ({
      ...current,
      teamRelays: { ...(current.teamRelays ?? relays), [team]: relay },
    }),
  }));
}

/**
 * The relay a player acts on. Estafet has one for the whole room. In the team relay it is the
 * one whose turn order holds the player, so nobody can step or suggest for the other team; a
 * player in no turn order has none.
 */
function slotOf(round: RoundState, playerId: PlayerId): RelaySlot | null {
  const slots = relaySlots(round);
  if (round.relay !== null) return slots[0] ?? null;
  return slots.find((slot) => slot.relay.turnOrder.includes(playerId)) ?? null;
}

/** The traveler a player's moves are counted against, or undefined when they move no relay. */
export function relayTraveler(round: RoundState, playerId: PlayerId): Traveler | undefined {
  return slotOf(round, playerId)?.relay.traveler;
}

/**
 * The order is shuffled once per session and kept; players who join later go to the end.
 */
function sessionOrder(state: SessionState, participants: PlayerId[], rng: Rng): PlayerId[] {
  if (state.relayOrder.length === 0) return shuffled(participants, rng);
  const playerIds = state.players.filter((p) => p.role === 'player').map((p) => p.id);
  const kept = state.relayOrder.filter((id) => playerIds.includes(id));
  return [
    ...kept,
    ...state.players
      .filter((p) => participants.includes(p.id) && !kept.includes(p.id))
      .sort((x, y) => x.joinedAt - y.joinedAt)
      .map((p) => p.id),
  ];
}

/**
 * A relay for `members`, who take turns in the session order, turned so the opener moves one
 * place on among those who play. `earlier` lists who played each round before this one.
 */
function newRelay(
  relayOrder: PlayerId[],
  members: PlayerId[],
  earlier: PlayerId[][],
  start: string,
  turnEndsAt: number,
): RelayState {
  let opener: PlayerId | null = null;
  for (const played of earlier) opener = nextOpener(relayOrder, played, opener);
  opener = nextOpener(relayOrder, members, opener);
  const playing = relayOrder.filter((id) => members.includes(id));
  const turn = opener === null ? 0 : playing.indexOf(opener);
  return {
    traveler: { route: [start], trail: [start], arrivedAt: null },
    turnOrder: [...playing.slice(turn), ...playing.slice(0, turn)],
    turnIndex: 0,
    turnEndsAt,
    suggestions: {},
  };
}

/** The one relay of an Estafet round, for everyone who plays it. */
export function planRelay(
  state: SessionState,
  participants: PlayerId[],
  index: number,
  start: string,
  introEndsAt: number,
  rng: Rng,
): { relayOrder: PlayerId[]; relay: RelayState } {
  const relayOrder = sessionOrder(state, participants, rng);
  const earlier = state.history.slice(0, index).map((outcome) => outcome.participants);
  const turnEndsAt = firstTurnEndsAt(introEndsAt, state.settings.turnSec);
  return { relayOrder, relay: newRelay(relayOrder, participants, earlier, start, turnEndsAt) };
}

/**
 * One relay per team, both from the start article. The teams share the session order, and each
 * turns its own part of it: its opener moves one place on among the members it had each round.
 */
export function planTeamRelays(
  state: SessionState,
  participants: PlayerId[],
  teams: Record<PlayerId, TeamId>,
  index: number,
  start: string,
  introEndsAt: number,
  rng: Rng,
): { relayOrder: PlayerId[]; teamRelays: Record<TeamId, RelayState> } {
  const relayOrder = sessionOrder(state, participants, rng);
  const turnEndsAt = firstTurnEndsAt(introEndsAt, state.settings.turnSec);
  const relayFor = (team: TeamId): RelayState =>
    newRelay(
      relayOrder,
      participants.filter((id) => teams[id] === team),
      state.history
        .slice(0, index)
        .map((outcome) => outcome.participants.filter((id) => outcome.teams?.[id] === team)),
      start,
      turnEndsAt,
    );
  return { relayOrder, teamRelays: { a: relayFor('a'), b: relayFor('b') } };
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
  playerId: PlayerId,
  move: Move,
  now: number,
): { ok: true; round: RoundState; arrived: boolean } | { ok: false; reason: RejectReason } {
  const slot = slotOf(round, playerId);
  if (slot === null || !round.participants.includes(playerId) || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  const relay = slot.relay;
  if (relay.turnOrder[relay.turnIndex] !== playerId) return { ok: false, reason: 'not-your-turn' };
  const stepped = travel(relay.traveler, move, round);
  if ('reason' in stepped) return { ok: false, reason: stepped.reason };
  const current = stepped.traveler.route[stepped.traveler.route.length - 1] ?? '';
  const arrived = sameTitle(current, round.pair.target);
  const traveler = arrived ? { ...stepped.traveler, arrivedAt: now } : stepped.traveler;
  return {
    ok: true,
    arrived,
    round: slot.put(round, {
      ...relay,
      traveler,
      turnIndex: nextHolder(state, round, relay) ?? relay.turnIndex,
      turnEndsAt: now + state.settings.turnSec * 1000 + RELAY_LOAD_BUFFER_MS,
      suggestions: {},
    }),
  };
}

/**
 * Each other participant keeps at most one suggestion, in their own relay; the player whose
 * turn it is makes none.
 */
export function suggest(state: SessionState, playerId: PlayerId, title: string): EngineResult {
  const round = state.round;
  if (state.phase !== 'playing' || round === null) return { ok: false, reason: 'not-playing' };
  if (round.relay === null && round.teamRelays === null)
    return { ok: false, reason: 'not-playing' };
  const slot = slotOf(round, playerId);
  if (slot === null || !round.participants.includes(playerId) || round.dropped.includes(playerId))
    return { ok: false, reason: 'inactive' };
  if (slot.relay.turnOrder[slot.relay.turnIndex] === playerId)
    return { ok: false, reason: 'own-turn' };
  if (round.banned.some((banned) => sameTitle(banned, title)))
    return { ok: false, reason: 'banned-article' };
  const relay = {
    ...slot.relay,
    suggestions: { ...slot.relay.suggestions, [playerId]: normalizeTitle(title) },
  };
  return { ok: true, state: { ...state, round: slot.put(round, relay) } };
}

/**
 * A turn passes when its holder can no longer play (the next holder gets a full turn)
 * or when it runs out (no step is counted, and the time is not extended for loading).
 * Either way the new holder gets a full turn from the moment the server passes it.
 * A relay with nobody left to hold a turn stays where it is.
 */
function passedOn(
  state: SessionState,
  round: RoundState,
  relay: RelayState,
  now: number,
): RelayState {
  const holder = relay.turnOrder[relay.turnIndex];
  const next = nextHolder(state, round, relay);
  if (next === null) return relay;
  const holderCanPlay = holder !== undefined && canHoldTurn(state, round, holder);
  if (holderCanPlay && now < relay.turnEndsAt) return relay;
  return { ...relay, turnIndex: next, turnEndsAt: now + state.settings.turnSec * 1000 };
}

/** Passes the turn of every relay that is due; each relay keeps its own clock. */
export function passTurn(state: SessionState, now: number): SessionState {
  if (state.phase !== 'playing' || state.round === null) return state;
  let round = state.round;
  for (const slot of relaySlots(round)) {
    const passed = passedOn(state, round, slot.relay, now);
    if (passed !== slot.relay) round = slot.put(round, passed);
  }
  return round === state.round ? state : { ...state, round };
}
