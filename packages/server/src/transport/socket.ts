import type { FastifyBaseLogger } from 'fastify';
import type { Server, Socket } from 'socket.io';
import type { z } from 'zod';
import {
  WATCH_SCROLL,
  advanceDue,
  applyMove,
  canSeeArticleOf,
  clientMessages,
  designatePresenter,
  effectiveRoundConfig,
  endRoundNow,
  finishSession,
  isEndpoint,
  isRacing,
  moveIsCurrent,
  pauseAdvance,
  playAgain,
  refuseAdvance,
  restartAdvance,
  scrollSchema,
  selectView,
  setConnected,
  setTeam,
  setWatching,
  startBlockedReason,
  startRound,
  suggest,
  takeHint,
  updateSettings,
} from '@wiki-sprint/shared';
import type {
  Ack,
  AckReason,
  ArticlePair,
  ClientMessageName,
  ClientView,
  Difficulty,
  EngineResult,
  JoinAck,
  JourneyAck,
  Move,
  PlayerId,
  Rng,
  ServerEvents,
  SessionState,
} from '@wiki-sprint/shared';
import type { HistoryRecorder } from '../history/recorder.js';
import { positionsCap } from '../rooms/journey.js';
import type { RoomStore } from '../rooms/room-store.js';
import { pickPair } from '../pools/pools.js';
import type { Pools } from '../pools/pools.js';
import { pickThemePair, themeOffers } from '../themes/themes.js';
import type { ThemeSource } from '../themes/themes.js';
import { ViewDelivery } from './views.js';

export const RATE_LIMIT_MESSAGES = 20;
export const RATE_LIMIT_WINDOW_MS = 1_000;
/** How often the server ticks rounds and sends what a burst of messages left owed. */
export const TICK_MS = 250;
/** A room with more members than this is a crowd: its broadcasts are spaced further apart. */
export const CROWD_MEMBERS_MIN = 20;
/**
 * How far apart the broadcasts of a crowd are. One broadcast builds and sends a view per member,
 * so a hundred racers clicking would otherwise cost four such rounds a second.
 */
export const CROWD_BROADCAST_MS = 1_000;
/** Packets a connection may hold unsent; an honest client holds a handful, one that never reads more. */
export const MAX_QUEUED_PACKETS = 256;
/** Reading positions a connection may send per window; a client sends about four a second. */
export const SCROLL_RATE_LIMIT = 8;
/**
 * Journeys a connection may ask for per window, inside its message budget: a journey is far
 * larger than any other answer, and a host asks for one with a button.
 */
export const JOURNEY_RATE_LIMIT = 2;

/** Draws made for one round to find a pair whose start and target are not forbidden. */
export const PAIR_DRAWS = 5;

function bansEndpoint(banned: readonly string[], pair: ArticlePair): boolean {
  return banned.some((title) => isEndpoint(pair, title));
}

type ClientEvents = Record<
  ClientMessageName | typeof WATCH_SCROLL,
  (payload: unknown, ack?: unknown) => void
>;
type GameSocket = Socket<ClientEvents, ServerEvents>;
type Data<N extends ClientMessageName> = z.infer<(typeof clientMessages)[N]>;

/** The move without its round and step, which only decide whether it is current. */
function engineMove(data: Data<'move'>): Move {
  return data.via === 'link' ? { via: 'link', toTitle: data.toTitle } : { via: 'back' };
}
type RoomMessage = Exclude<
  ClientMessageName,
  'room:create' | 'room:join' | 'room:resume' | 'replay:journey' | 'watch:follow'
>;
type Binding = { code: string; playerId: PlayerId };
/**
 * What the host does to arrange the next round. At a round's result each of them starts the
 * countdown of "Lanjut otomatis" afresh, so the round does not start while the host is at it.
 */
const ARRANGING: readonly RoomMessage[] = [
  'host:settings',
  'host:presenter',
  'team:set',
  'player:watch',
];

export type TransportDeps = {
  rooms: RoomStore;
  pools: Pools;
  themes: ThemeSource;
  apiContact: string;
  now: () => number;
  rng: Rng;
  log: FastifyBaseLogger;
  /** The signed-in user a connection's `Cookie` header stands for; absent when nobody can sign in. */
  userIdOf?: (cookieHeader: string | undefined) => string | null;
  /** Keeps finished rounds and sessions; absent when the server runs without storage. */
  history?: HistoryRecorder;
};

export type Transport = {
  /** Sends the rooms a tick changed and every view a burst or a slow reader left owed. */
  flush(changed: Iterable<string>, failed: (code: string, error: unknown) => void): void;
  /**
   * Moves on every room whose "Lanjut otomatis" countdown has run out, as the host's "Ronde
   * berikutnya" would, and returns the rooms it changed for `flush` to send.
   */
  advance(failed: (code: string, error: unknown) => void): string[];
  closeRoom(code: string): void;
};

const MESSAGE_NAMES = Object.keys(clientMessages) as ClientMessageName[];

export function attachTransport(
  io: Server<ClientEvents, ServerEvents>,
  deps: TransportDeps,
): Transport {
  const { rooms, pools, themes, now, rng, log } = deps;
  const bindings = new WeakMap<GameSocket, Binding>();
  /** Who is signed in on a connection, read once from its handshake. */
  const signedIn = new WeakMap<GameSocket, string>();
  const closedRoom = new WeakSet<GameSocket>();
  const sockets = new Map<string, Map<PlayerId, GameSocket>>();
  const delivery = new ViewDelivery<GameSocket>(MAX_QUEUED_PACKETS);
  /** When each room was last sent, and the rooms whose change waits for the next tick. */
  const sentAt = new Map<string, number>();
  const owed = new Set<string>();
  /** Per room, whose reading positions each member's screen is showing right now. */
  const following = new Map<string, Map<PlayerId, PlayerId>>();
  const observed = new Map<
    string,
    { phase: SessionState['phase']; rounds: number; mode: string; players: number }
  >();

  function observe(state: SessionState): void {
    const before = observed.get(state.code);
    const fields = {
      mode: state.settings.mode,
      players: state.players.filter((p) => p.role === 'player').length,
    };
    observed.set(state.code, { phase: state.phase, rounds: state.history.length, ...fields });
    const code = state.code;
    if (before === undefined) {
      log.info({ code, ...fields }, 'room.created');
      return;
    }
    if (before.phase !== 'intro' && state.phase === 'intro')
      log.info({ code, ...fields, round: state.history.length }, 'round.started');
    if (state.history.length > before.rounds)
      log.info({ code, ...fields, round: state.history.length - 1 }, 'round.ended');
  }

  /** Hands the room as it now stands to the history, which keeps what has just finished. */
  function recordHistory(code: string): void {
    const state = rooms.get(code);
    if (state !== undefined) deps.history?.record(state, (id) => rooms.userOf(code, id));
  }

  function broadcast(code: string): void {
    owed.delete(code);
    const state = rooms.get(code);
    if (state === undefined) return;
    observe(state);
    const at = now();
    sentAt.set(code, at);
    for (const [playerId, socket] of sockets.get(code) ?? [])
      delivery.send(socket, () => selectView(state, playerId, at));
  }

  /**
   * How far apart a room's broadcasts are: a tick, or longer for a crowd. A room for at most
   * twenty players is never a crowd, whatever screens it has: the modes played by turns live
   * there, and a turn must reach the next player without the wait.
   */
  function broadcastGap(state: SessionState): number {
    const crowd =
      state.settings.capacity > CROWD_MEMBERS_MIN && state.players.length > CROWD_MEMBERS_MIN;
    return crowd ? CROWD_BROADCAST_MS : TICK_MS;
  }

  /**
   * A change made by a message goes out at once unless the room was sent within its gap; then a
   * later tick sends it, so a burst of messages costs one view per gap, not one each. In a
   * crowd the gap is long, so whoever made the change gets their own view without the wait.
   */
  function broadcastSoon(code: string, actor?: GameSocket): void {
    const state = rooms.get(code);
    const last = sentAt.get(code);
    if (state === undefined || last === undefined || now() - last >= broadcastGap(state)) {
      broadcast(code);
      return;
    }
    owed.add(code);
    const playerId = actor === undefined ? undefined : bindings.get(actor)?.playerId;
    if (actor !== undefined && playerId !== undefined && broadcastGap(state) > TICK_MS)
      delivery.send(actor, () => selectView(state, playerId, now()));
  }

  /** Whether a room owed a broadcast may have it now: a crowd waits out its gap. */
  function due(code: string): boolean {
    const state = rooms.get(code);
    const last = sentAt.get(code);
    if (state === undefined || last === undefined) return true;
    const gap = broadcastGap(state);
    return gap === TICK_MS || now() - last >= gap;
  }

  function currentView(socket: GameSocket): ClientView | null {
    const binding = bindings.get(socket);
    const state = binding === undefined ? undefined : rooms.get(binding.code);
    return state === undefined || binding === undefined
      ? null
      : selectView(state, binding.playerId, now());
  }

  function flush(changed: Iterable<string>, failed: (code: string, error: unknown) => void): void {
    for (const code of new Set([...changed, ...[...owed].filter(due)])) {
      try {
        recordHistory(code);
        broadcast(code);
      } catch (error) {
        owed.delete(code);
        failed(code, error);
      }
    }
    delivery.settle(currentView, (socket, error) =>
      failed(bindings.get(socket)?.code ?? '', error),
    );
  }

  function bind(socket: GameSocket, code: string, playerId: PlayerId): void {
    const members = sockets.get(code) ?? new Map<PlayerId, GameSocket>();
    const previous = members.get(playerId);
    if (previous !== undefined && previous !== socket) {
      bindings.delete(previous);
      previous.emit('replaced');
    }
    members.set(playerId, socket);
    sockets.set(code, members);
    bindings.set(socket, { code, playerId });
    closedRoom.delete(socket);
  }

  function detach(socket: GameSocket): void {
    const binding = bindings.get(socket);
    if (binding === undefined) return;
    bindings.delete(socket);
    const members = sockets.get(binding.code);
    if (members?.get(binding.playerId) !== socket) return;
    members.delete(binding.playerId);
    following.get(binding.code)?.delete(binding.playerId);
    if (rooms.update(binding.code, (s) => setConnected(s, binding.playerId, false, now())))
      broadcastSoon(binding.code);
  }

  function seated(socket: GameSocket): boolean {
    const binding = bindings.get(socket);
    if (binding === undefined) return false;
    if (rooms.get(binding.code)?.players.some((p) => p.id === binding.playerId)) return true;
    bindings.delete(socket);
    sockets.get(binding.code)?.delete(binding.playerId);
    return false;
  }

  function closeRoom(code: string): void {
    const last = observed.get(code);
    for (const socket of sockets.get(code)?.values() ?? []) {
      bindings.delete(socket);
      closedRoom.add(socket);
      socket.emit('closed');
    }
    sockets.delete(code);
    observed.delete(code);
    sentAt.delete(code);
    owed.delete(code);
    following.delete(code);
    deps.history?.forget(code);
    log.info({ code, mode: last?.mode, players: last?.players }, 'room.closed');
  }

  function runInRoom(
    binding: Binding,
    name: RoomMessage,
    data: unknown,
    state: SessionState,
  ): EngineResult {
    const actor = binding.playerId;
    switch (name) {
      case 'player:watch':
        return setWatching(
          state,
          actor,
          (data as Data<'player:watch'>).targetId,
          (data as Data<'player:watch'>).watching,
        );
      case 'team:set':
        return setTeam(
          state,
          actor,
          (data as Data<'team:set'>).targetId,
          (data as Data<'team:set'>).team,
        );
      case 'host:presenter': {
        const { on, targetId } = data as Data<'host:presenter'>;
        return designatePresenter(state, actor, targetId ?? actor, on, rng);
      }
      case 'host:settings':
        return changeSettings(state, actor, (data as Data<'host:settings'>).settings);
      case 'host:start':
      case 'host:next':
        return startNextRound(state, actor);
      case 'host:endRound':
        return endRoundNow(state, actor, now());
      case 'host:finish':
        return finishSession(state, actor);
      case 'host:again':
        return playAgain(state, actor);
      case 'host:advance':
        return pauseAdvance(state, actor, (data as Data<'host:advance'>).paused, now());
      case 'move':
        return applyMove(state, actor, engineMove(data as Data<'move'>), now());
      case 'hint:request':
        return takeHint(state, actor, now());
      case 'relay:suggest':
        return suggest(state, actor, (data as Data<'relay:suggest'>).title);
    }
  }

  /**
   * Settings that keep the session's theme after that theme has gone are refused for that
   * reason, so the host knows to choose another; any other unknown theme is just not valid.
   */
  function changeSettings(
    state: SessionState,
    actorId: PlayerId,
    settings: Data<'host:settings'>['settings'],
  ): EngineResult {
    const result = updateSettings(state, actorId, settings, rng, (id) => themes.get(id));
    const kept = settings.theme !== null && settings.theme === state.settings.theme;
    return !result.ok &&
      result.reason === 'invalid-settings' &&
      kept &&
      !themes.get(settings.theme!)
      ? { ok: false, reason: 'theme-unavailable' }
      : result;
  }

  /**
   * "Ronde berikutnya", the one way a session moves on from the lobby or a round's result: the
   * host's button and the automatic advance both come through here.
   */
  function startNextRound(state: SessionState, actorId: PlayerId): EngineResult {
    if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
    if (state.phase === 'round-result' && state.history.length >= state.settings.roundCount)
      return finishSession(state, actorId);
    const blocked = startBlockedReason(state);
    if (blocked !== null) return { ok: false, reason: blocked };
    const cfg = effectiveRoundConfig(state.settings, state.history.length);
    const pair = cfg.pair ?? drawnPair(state, cfg.difficulty, cfg.banned);
    // A theme that can no longer be drawn from stops the round; another theme never stands in.
    if (pair === null)
      return {
        ok: false,
        reason: state.settings.theme === null ? 'invalid-settings' : 'theme-unavailable',
      };
    return startRound(state, actorId, pair, now(), rng);
  }

  /**
   * A random pair that neither starts nor ends at a forbidden article, when a few draws find
   * one. Otherwise the last draw stands, and the round drops the ban on its start or target.
   */
  function drawnPair(
    state: SessionState,
    difficulty: Difficulty,
    banned: readonly string[],
  ): ArticlePair | null {
    let pair = randomPair(state, difficulty);
    for (let draw = 1; draw < PAIR_DRAWS && pair !== null && bansEndpoint(banned, pair); draw += 1)
      pair = randomPair(state, difficulty);
    return pair;
  }

  /** The pair of a round the host left to chance: from the session's theme, or the general pools. */
  function randomPair(state: SessionState, difficulty: Difficulty): ArticlePair | null {
    const theme = state.settings.theme;
    return theme === null
      ? pickPair(pools, difficulty, state.usedPairs, rng)
      : pickThemePair(themes, theme, difficulty, state.usedPairs, rng);
  }

  /** The room a socket sits in as it is now, or why it has none. */
  function roomOf(
    socket: GameSocket,
  ): { ok: true; binding: Binding; state: SessionState } | { ok: false; reason: AckReason } {
    const binding = bindings.get(socket);
    if (binding === undefined)
      return { ok: false, reason: closedRoom.has(socket) ? 'room-not-found' : 'not-in-room' };
    const state = rooms.get(binding.code);
    if (state === undefined) return { ok: false, reason: 'room-not-found' };
    if (!state.players.some((p) => p.id === binding.playerId))
      return { ok: false, reason: 'not-in-room' };
    return { ok: true, binding, state };
  }

  /** How long the round being played has run; null when no round is being played. */
  function roundClock(state: SessionState): number | null {
    const startedAt = state.phase === 'playing' ? state.round?.startedAt : null;
    return startedAt == null ? null : now() - startedAt;
  }

  /**
   * Keeps the journey log in step with a room message that went through: a player's own step
   * is timed, and a room that is neither playing nor showing a round's result has no round to
   * replay, so the log of the round before is dropped.
   */
  function logJourney(
    binding: Binding,
    name: RoomMessage,
    data: unknown,
    before: SessionState,
    after: SessionState,
  ): void {
    const log = rooms.journeys(binding.code);
    if (log === undefined) return;
    if (after.phase !== 'playing' && after.phase !== 'round-result') {
      log.clear();
      return;
    }
    const atMs = roundClock(before);
    if (name === 'move' && atMs !== null && before.round?.travelers[binding.playerId] !== undefined)
      log.moved(binding.playerId, atMs, (data as Data<'move'>).via === 'back');
  }

  /**
   * Runs a room message against the room as it is and keeps what it came to: the state, the
   * journey log and the history. Sending the views is left to the caller.
   */
  function applyInRoom(
    binding: Binding,
    name: RoomMessage,
    data: unknown,
    state: SessionState,
  ): EngineResult {
    const result = runInRoom(binding, name, data, state);
    if (!result.ok) return result;
    const arranged = ARRANGING.includes(name) && binding.playerId === result.state.hostId;
    const next = arranged ? restartAdvance(result.state, now()) : result.state;
    rooms.update(binding.code, () => next);
    logJourney(binding, name, data, state, next);
    recordHistory(binding.code);
    return { ok: true, state: next };
  }

  function handleRoomMessage(socket: GameSocket, name: RoomMessage, data: unknown): Ack {
    const room = roomOf(socket);
    if (!room.ok) return room;
    const { binding, state } = room;
    // A move and a hint both act on the article the player had open when they sent it.
    if (name === 'move' || name === 'hint:request') {
      const { round, step } = data as Data<'move' | 'hint:request'>;
      if (!moveIsCurrent(state, binding.playerId, round, step))
        return { ok: false, reason: 'stale-move' };
    }
    const result = applyInRoom(binding, name, data, state);
    if (!result.ok) return { ok: false, reason: result.reason };
    // A new phase is news for the whole room at once; anything else can wait for the room's gap.
    if (result.state.phase !== state.phase) broadcast(binding.code);
    else broadcastSoon(binding.code, socket);
    return { ok: true };
  }

  /**
   * The automatic advance: for each room whose countdown has run out, the host's `host:next`,
   * sent by nobody. It runs whether or not the host is connected. A start that is refused, or
   * that fails, stops the countdown with the reason, so it is not tried again tick after tick.
   */
  function advance(failed: (code: string, error: unknown) => void): string[] {
    const moved: string[] = [];
    for (const code of rooms.codes()) {
      const state = rooms.get(code);
      if (state === undefined || !advanceDue(state, now())) continue;
      moved.push(code);
      try {
        const host = { code, playerId: state.hostId };
        const result = applyInRoom(host, 'host:next', {}, state);
        if (!result.ok) rooms.update(code, (s) => refuseAdvance(s, result.reason));
      } catch (error) {
        rooms.update(code, (s) => refuseAdvance(s, null));
        failed(code, error);
      }
    }
    return moved;
  }

  /**
   * Notes whose reading positions a member's screen shows, so that only those are passed on to
   * it. What the member may see is decided when a position arrives, not here.
   */
  function handleFollow(socket: GameSocket, data: Data<'watch:follow'>): Ack {
    const room = roomOf(socket);
    if (!room.ok) return room;
    const { code, playerId } = room.binding;
    const followed = following.get(code) ?? new Map<PlayerId, PlayerId>();
    if (data.playerId === null) followed.delete(playerId);
    else followed.set(playerId, data.playerId);
    following.set(code, followed);
    return { ok: true };
  }

  /**
   * One player's journey through the round whose result is showing. Routes are public to the
   * whole room by then, so any member may ask; nothing in the room changes.
   */
  function handleJourney(socket: GameSocket, data: Data<'replay:journey'>): JourneyAck {
    const room = roomOf(socket);
    if (!room.ok) return room;
    if (room.state.phase !== 'round-result') return { ok: false, reason: 'wrong-phase' };
    const record = room.state.history.at(-1)?.routes[data.playerId];
    const log = rooms.journeys(room.binding.code);
    if (record === undefined || log === undefined) return { ok: false, reason: 'unknown-player' };
    return { ok: true, journey: log.journey(data.playerId, record.route) };
  }

  /**
   * Passes a racing player's reading position on to whoever is watching them and may, and to
   * nobody else. The sender is the socket's own seat, whatever the payload says. A recipient
   * must have said this is the player on its screen, be given that player's article by the view
   * right now, and have no race of their own to read for. A screen shows one player at a time,
   * so a position goes to its watchers only, however many members the room has.
   * Anything else is dropped without an answer; nothing here touches the room's state.
   * A position for the step the sender is really on is also kept for the journey replay,
   * whether or not anyone is watching.
   */
  function relayScroll(socket: GameSocket, payload: unknown): void {
    const binding = bindings.get(socket);
    if (binding === undefined) return;
    const state = rooms.get(binding.code);
    if (state === undefined || !isRacing(state, binding.playerId)) return;
    const parsed = scrollSchema.safeParse(payload);
    if (!parsed.success) return;
    const atMs = roundClock(state);
    const steps = (state.round?.travelers[binding.playerId]?.route.length ?? 0) - 1;
    if (atMs !== null && parsed.data.step === steps)
      rooms
        .journeys(binding.code)
        ?.read(
          binding.playerId,
          atMs,
          parsed.data,
          positionsCap(state.round?.participants.length ?? 0),
        );
    const event = { ...parsed.data, playerId: binding.playerId };
    const members = sockets.get(binding.code);
    for (const [viewerId, targetId] of following.get(binding.code) ?? []) {
      if (targetId !== binding.playerId || viewerId === binding.playerId) continue;
      if (isRacing(state, viewerId)) continue;
      // A watcher who is not reading misses a position; the next one replaces it anyway.
      if (canSeeArticleOf(state, viewerId, binding.playerId))
        members?.get(viewerId)?.volatile.emit(WATCH_SCROLL, event);
    }
  }

  function handleCreate(socket: GameSocket, data: { name: string }): JoinAck {
    if (seated(socket)) return { ok: false, reason: 'already-in-room' };
    const created = rooms.create(data.name, signedIn.get(socket));
    if (!created.ok) return created;
    bind(socket, created.code, created.playerId);
    broadcastSoon(created.code);
    return created;
  }

  function handleJoin(socket: GameSocket, data: { code: string; name: string }): JoinAck {
    if (seated(socket)) return { ok: false, reason: 'already-in-room' };
    const joined = rooms.join(data.code, data.name, signedIn.get(socket));
    if (!joined.ok) return joined;
    bind(socket, joined.code, joined.playerId);
    broadcastSoon(joined.code, socket);
    return joined;
  }

  function handleResume(
    socket: GameSocket,
    data: { code: string; playerId: string; secret: string },
  ): Ack {
    const bound = seated(socket) ? bindings.get(socket) : undefined;
    const same = bound?.code === data.code && bound.playerId === data.playerId;
    if (bound !== undefined && !same) return { ok: false, reason: 'already-in-room' };
    const state = rooms.get(data.code);
    if (state === undefined) return { ok: false, reason: 'room-not-found' };
    if (
      !rooms.authenticate(data.code, data.playerId, data.secret) ||
      !state.players.some((p) => p.id === data.playerId)
    )
      return { ok: false, reason: 'unknown-player' };
    if (same) return { ok: true };
    bind(socket, data.code, data.playerId);
    const userId = signedIn.get(socket);
    if (userId !== undefined) rooms.linkUser(data.code, data.playerId, userId);
    rooms.update(data.code, (s) => setConnected(s, data.playerId, true, now()));
    broadcastSoon(data.code, socket);
    return { ok: true };
  }

  function handle(
    socket: GameSocket,
    name: ClientMessageName,
    payload: unknown,
  ): Ack | JoinAck | JourneyAck {
    const parsed = clientMessages[name].safeParse(payload);
    if (!parsed.success) return { ok: false, reason: 'invalid-message' };
    switch (name) {
      case 'room:create':
        return handleCreate(socket, parsed.data as { name: string });
      case 'room:join':
        return handleJoin(socket, parsed.data as { code: string; name: string });
      case 'room:resume':
        return handleResume(
          socket,
          parsed.data as { code: string; playerId: string; secret: string },
        );
      case 'replay:journey':
        return handleJourney(socket, parsed.data as Data<'replay:journey'>);
      case 'watch:follow':
        return handleFollow(socket, parsed.data as Data<'watch:follow'>);
      default:
        return handleRoomMessage(socket, name, parsed.data);
    }
  }

  /** A fault in one message is logged and answered; it never takes the process, and every room, down. */
  function guarded<R>(what: string, run: () => R): R | { ok: false; reason: 'server-error' } {
    try {
      return run();
    } catch (error) {
      log.error({ err: error, message: what }, 'message.failed');
      return { ok: false, reason: 'server-error' };
    }
  }

  io.on('connection', (socket) => {
    const sent: number[] = [];
    const journeys: number[] = [];
    delivery.watch(socket);
    const userId = deps.userIdOf?.(socket.handshake.headers.cookie) ?? null;
    if (userId !== null) signedIn.set(socket, userId);
    socket.emit('hello', { apiContact: deps.apiContact, themes: themeOffers(themes) });
    for (const name of MESSAGE_NAMES) {
      socket.on(name, (payload: unknown, ack?: unknown) => {
        const reply =
          typeof ack === 'function' ? (ack as (r: Ack | JoinAck | JourneyAck) => void) : () => {};
        const at = now();
        while (sent.length > 0 && sent[0]! <= at - RATE_LIMIT_WINDOW_MS) sent.shift();
        while (journeys.length > 0 && journeys[0]! <= at - RATE_LIMIT_WINDOW_MS) journeys.shift();
        const tooMany =
          sent.length >= RATE_LIMIT_MESSAGES ||
          (name === 'replay:journey' && journeys.length >= JOURNEY_RATE_LIMIT);
        if (tooMany) {
          reply({ ok: false, reason: 'rate-limited' satisfies AckReason });
          return;
        }
        sent.push(at);
        if (name === 'replay:journey') journeys.push(at);
        reply(guarded(name, () => handle(socket, name, payload)));
      });
    }
    const scrolls: number[] = [];
    socket.on(WATCH_SCROLL, (payload: unknown) => {
      const at = now();
      while (scrolls.length > 0 && scrolls[0]! <= at - RATE_LIMIT_WINDOW_MS) scrolls.shift();
      if (scrolls.length >= SCROLL_RATE_LIMIT) return;
      scrolls.push(at);
      guarded(WATCH_SCROLL, () => relayScroll(socket, payload));
    });
    socket.on('disconnect', () => guarded('disconnect', () => detach(socket)));
  });

  return { flush, advance, closeRoom };
}
