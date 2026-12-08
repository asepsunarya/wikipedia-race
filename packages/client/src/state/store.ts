import { create } from 'zustand';
import { WATCH_SCROLL } from '@wiki-sprint/shared';
import type {
  Ack,
  ClientMessageName,
  ClientView,
  JoinAck,
  Journey,
  JourneyAck,
  PlayerId,
  ScrollMessage,
  ThemeInfo,
} from '@wiki-sprint/shared';
import { noticeText, t } from '../text/id';
import { NO_SIGHTINGS, observe } from '../watch/target';
import type { Sightings } from '../watch/target';
import { reportScroll, request } from './connection';
import type { ClientAck, ClientJoinAck, FailureReason, GameSocket } from './connection';
import { clearCredentials, loadCredentials, saveCredentials, saveName } from './identity';
import type { Credentials } from './identity';
import { inviteUrl, roomFromLocation } from './invite';

export type SessionStatus = 'home' | 'connecting' | 'in-room' | 'replaced';

export type SessionStore = {
  status: SessionStatus;
  /** The socket is connected to the server. */
  online: boolean;
  /** A connection attempt failed since the socket was last connected. */
  unreachable: boolean;
  notice: string | null;
  apiContact: string;
  /** The themes a host may choose, as the server listed them when the socket connected. */
  themes: ThemeInfo[];
  view: ClientView | null;
  clockOffsetMs: number;
  /** Room code from the invite link the page was opened with. */
  invite: string | null;
  /** Live watching: where each player this screen may watch was last reading, while a round plays. */
  reading: Record<PlayerId, ScrollMessage>;
  /** Live watching: the articles this screen has seen each visible player on in the round. */
  seen: Sightings;
  /** Live watching: the player this screen shows, as the server was last told; null for nobody. */
  following: PlayerId | null;
  /** Tells the server whose reading positions this screen shows, so only those are sent to it. */
  follow(playerId: PlayerId | null): void;
  /** Tells the server where this player is reading; nothing comes back. */
  reportReading(message: ScrollMessage): void;
  createRoom(name: string): Promise<void>;
  joinRoom(code: string, name: string): Promise<void>;
  /**
   * Sends a room message; a failure shows a notice, worded by `explain` when given, unless
   * `quiet`, when the caller explains it. `explain` answers null for a failure that needs no
   * words. A room that is gone sends the player home either way.
   */
  send(
    name: ClientMessageName,
    payload: unknown,
    opts?: { quiet?: boolean; explain?: (reason: FailureReason) => string | null },
  ): Promise<ClientAck>;
  /**
   * Asks for one player's journey through the round whose result is showing; null when it
   * cannot be had. No notice is shown: whoever asked says so in its own place.
   */
  journeyOf(playerId: PlayerId): Promise<Journey | null>;
  resume(): Promise<void>;
  /** Says a relay move came after the turn had passed; the notice goes when that turn is over. */
  explainTurnOver(): void;
  /** The server closed the room: home, with the notice that the room is gone. */
  roomClosed(): void;
};

const NO_READING: Record<PlayerId, ScrollMessage> = {};

const DEFAULT_API_CONTACT = 'https://booster.id';

let socket: GameSocket | null = null;

/**
 * The largest server clock offset seen on this connection. Each view is late by its trip, so
 * the largest sample is the one with the least delay; a new connection starts over.
 */
let bestOffsetMs: number | null = null;

function clockOffset(serverNow: number): number {
  const sample = serverNow - Date.now();
  bestOffsetMs = bestOffsetMs === null ? sample : Math.max(bestOffsetMs, sample);
  return bestOffsetMs;
}

/** The relay turn a "turn over" notice speaks about, while it shows. */
let turnOverAt: string | null = null;

/** Which relay turn the view is in: round, holder and steps; null outside a relay round. */
function relayTurn(view: ClientView | null): string | null {
  const round = view?.phase === 'playing' ? view.round : null;
  const relay = round?.relay;
  if (!round || !relay) return null;
  return `${round.index}:${relay.turnPlayerId}:${relay.steps}`;
}

/** Drops the "turn over" notice once the view is no longer in the turn it was about. */
function settleTurnOver(view: ClientView, notice: string | null): { notice: string | null } {
  if (turnOverAt === null || relayTurn(view) === turnOverAt) return { notice };
  turnOverAt = null;
  return { notice: notice === t.relay.turnOver ? null : notice };
}

function activeSocket(): GameSocket {
  if (socket === null) throw new Error('startSession must run before the session is used');
  return socket;
}

function showUrl(url: string): void {
  history.replaceState(null, '', new URL(url, document.baseURI).href);
}

/**
 * The seat stored for the room the page's address names. Credentials are only ever used for
 * that room, so a plain visit to the home page never resumes one.
 */
function addressedSeat(): Credentials | null {
  const code = roomFromLocation(location.search);
  return code === null ? null : loadCredentials(code);
}

export const useSession = create<SessionStore>()((set, get) => {
  function fail(reason: FailureReason): void {
    set({ notice: noticeText(reason) });
    if (reason !== 'room-not-found') return;
    set({ invite: null });
    showUrl('./');
  }

  /** The seat is gone: drops its credentials and returns to the home screen with the reason. */
  function leaveRoom(reason: FailureReason, code: string | null, invite: string | null): void {
    if (code !== null) clearCredentials(code);
    set({ status: 'home', view: null, invite });
    fail(reason);
  }

  /** The room this page is in: the one in its view, or else the one its address names. */
  function currentRoom(): string | null {
    return get().view?.code ?? roomFromLocation(location.search);
  }

  async function enter(ack: ClientJoinAck, name: string): Promise<void> {
    if (!ack.ok) {
      fail(ack.reason);
      // A full room says how many it seats, so the notice can too.
      if (ack.reason === 'room-full' && 'capacity' in ack && ack.capacity !== undefined)
        set({ notice: t.notice.roomFullOf(ack.capacity) });
      return;
    }
    saveCredentials({ code: ack.code, playerId: ack.playerId, secret: ack.secret });
    saveName(name);
    showUrl(inviteUrl(ack.code, document.baseURI));
    set({ invite: null });
  }

  return {
    status: 'home',
    online: false,
    unreachable: false,
    notice: null,
    apiContact: DEFAULT_API_CONTACT,
    themes: [],
    view: null,
    clockOffsetMs: 0,
    invite: null,
    reading: NO_READING,
    seen: NO_SIGHTINGS,
    following: null,

    follow(playerId) {
      if (get().following === playerId) return;
      set({ following: playerId });
      if (socket !== null) void request<Ack>(socket, 'watch:follow', { playerId });
    },

    reportReading(message) {
      if (socket !== null) reportScroll(socket, message);
    },

    async createRoom(name) {
      set({ notice: null });
      await enter(await request<JoinAck>(activeSocket(), 'room:create', { name }), name);
    },

    async joinRoom(code, name) {
      set({ notice: null });
      await enter(await request<JoinAck>(activeSocket(), 'room:join', { code, name }), name);
    },

    async send(name, payload, opts = {}) {
      if (!opts.quiet) set({ notice: null });
      const ack = await request<Ack>(activeSocket(), name, payload);
      if (!ack.ok && ack.reason === 'room-not-found') leaveRoom(ack.reason, currentRoom(), null);
      else if (!ack.ok && !opts.quiet) set({ notice: (opts.explain ?? noticeText)(ack.reason) });
      return ack;
    },

    async journeyOf(playerId) {
      const ack = await request<JourneyAck>(activeSocket(), 'replay:journey', { playerId });
      if (ack.ok) return ack.journey;
      if (ack.reason === 'room-not-found') leaveRoom(ack.reason, currentRoom(), null);
      return null;
    },

    async resume() {
      const credentials = addressedSeat();
      if (credentials === null) {
        set({ status: 'home', view: null });
        return;
      }
      if (get().status !== 'in-room') set({ status: 'connecting' });
      const ack = await request<Ack>(activeSocket(), 'room:resume', credentials);
      if (ack.ok) {
        set({ invite: null });
        // A new connection starts without it: the server is told again whom this screen shows.
        const playerId = get().following;
        if (playerId !== null) void request<Ack>(activeSocket(), 'watch:follow', { playerId });
        return;
      }
      if (ack.reason !== 'offline') leaveRoom(ack.reason, credentials.code, credentials.code);
    },

    explainTurnOver() {
      turnOverAt = relayTurn(get().view);
      set({ notice: t.relay.turnOver });
    },

    roomClosed() {
      leaveRoom('room-not-found', currentRoom(), null);
    },
  };
});

/** Takes a view from the server: the screen, the clock, and what live watching keeps of it. */
export function showView(view: ClientView): void {
  useSession.setState((state) => {
    const seen = observe(state.seen, view);
    // Reading positions belong to one round; a view of another round starts without them.
    const sameRound = view.phase === 'playing' && seen.round === state.seen.round;
    return {
      view,
      clockOffsetMs: clockOffset(view.serverNow),
      status: state.status === 'replaced' ? 'replaced' : 'in-room',
      reading: sameRound ? state.reading : NO_READING,
      seen,
      ...settleTurnOver(view, state.notice),
    };
  });
}

/** Wires the socket to the store and decides the first screen. */
export function startSession(gameSocket: GameSocket): void {
  socket = gameSocket;
  const invite = roomFromLocation(location.search);
  useSession.setState({ invite, status: addressedSeat() === null ? 'home' : 'connecting' });

  gameSocket.on('hello', ({ apiContact, themes }) => useSession.setState({ apiContact, themes }));
  gameSocket.on('view', showView);
  gameSocket.on(WATCH_SCROLL, ({ playerId, step, block, offset }) =>
    useSession.setState((state) => ({
      reading: { ...state.reading, [playerId]: { step, block, offset } },
    })),
  );
  gameSocket.on('replaced', () => useSession.setState({ status: 'replaced' }));
  gameSocket.on('closed', () => useSession.getState().roomClosed());
  gameSocket.on('connect', () => {
    bestOffsetMs = null;
    useSession.setState({ online: true, unreachable: false });
    if (useSession.getState().status !== 'replaced' && addressedSeat() !== null)
      void useSession.getState().resume();
  });
  gameSocket.on('disconnect', () => useSession.setState({ online: false }));
  gameSocket.on('connect_error', () => useSession.setState({ online: false, unreachable: true }));
}
