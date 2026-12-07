import { create } from 'zustand';
import type { Ack, ClientMessageName, ClientView, JoinAck } from '@wiki-sprint/shared';
import { noticeText, t } from '../text/id';
import { request } from './connection';
import type { ClientAck, ClientJoinAck, FailureReason, GameSocket } from './connection';
import { clearCredentials, loadCredentials, saveCredentials, saveName } from './identity';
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
  view: ClientView | null;
  clockOffsetMs: number;
  /** Room code from the invite link the page was opened with. */
  invite: string | null;
  createRoom(name: string): Promise<void>;
  joinRoom(code: string, name: string): Promise<void>;
  /**
   * Sends a room message; a failure shows a notice, worded by `explain` when given, unless
   * `quiet`, when the caller explains it. A room that is gone sends the player home either way.
   */
  send(
    name: ClientMessageName,
    payload: unknown,
    opts?: { quiet?: boolean; explain?: (reason: FailureReason) => string },
  ): Promise<ClientAck>;
  resume(): Promise<void>;
  /** Says a relay move came after the turn had passed; the notice goes when that turn is over. */
  explainTurnOver(): void;
};

const DEFAULT_API_CONTACT = 'https://booster.id';

let socket: GameSocket | null = null;

/** The relay turn a "turn over" notice speaks about, while it shows. */
let turnOverAt: string | null = null;

/** Which relay turn the view is in: round, holder and steps; null outside a relay round. */
function relayTurn(view: ClientView | null): string | null {
  const round = view?.phase === 'playing' ? view.round : null;
  const relay = round?.relay;
  if (!round || !relay) return null;
  return `${round.index}:${relay.turnPlayerId ?? ''}:${relay.steps}`;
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

export const useSession = create<SessionStore>()((set, get) => {
  function fail(reason: FailureReason): void {
    set({ notice: noticeText(reason) });
    if (reason !== 'room-not-found') return;
    set({ invite: null });
    showUrl('./');
  }

  /** The seat is gone: drops its credentials and returns to the home screen with the reason. */
  function leaveRoom(reason: FailureReason, invite: string | null): void {
    clearCredentials();
    set({ status: 'home', view: null, invite });
    fail(reason);
  }

  async function enter(ack: ClientJoinAck, name: string): Promise<void> {
    if (!ack.ok) {
      fail(ack.reason);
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
    view: null,
    clockOffsetMs: 0,
    invite: null,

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
      if (!ack.ok && ack.reason === 'room-not-found') leaveRoom(ack.reason, null);
      else if (!ack.ok && !opts.quiet) set({ notice: (opts.explain ?? noticeText)(ack.reason) });
      return ack;
    },

    async resume() {
      const credentials = loadCredentials();
      if (credentials === null) {
        set({ status: 'home', view: null });
        return;
      }
      if (get().status !== 'in-room') set({ status: 'connecting' });
      const ack = await request<Ack>(activeSocket(), 'room:resume', credentials);
      if (ack.ok) {
        set({ invite: null });
        return;
      }
      if (ack.reason !== 'offline') leaveRoom(ack.reason, credentials.code);
    },

    explainTurnOver() {
      turnOverAt = relayTurn(get().view);
      set({ notice: t.relay.turnOver });
    },
  };
});

/** Wires the socket to the store and decides the first screen. */
export function startSession(gameSocket: GameSocket): void {
  socket = gameSocket;
  const invite = roomFromLocation(location.search);
  const credentials = loadCredentials();
  if (credentials !== null && invite !== null && invite !== credentials.code) clearCredentials();
  useSession.setState({ invite, status: loadCredentials() === null ? 'home' : 'connecting' });

  gameSocket.on('hello', ({ apiContact }) => useSession.setState({ apiContact }));
  gameSocket.on('view', (view) =>
    useSession.setState((state) => ({
      view,
      clockOffsetMs: view.serverNow - Date.now(),
      status: state.status === 'replaced' ? 'replaced' : 'in-room',
      ...settleTurnOver(view, state.notice),
    })),
  );
  gameSocket.on('replaced', () => useSession.setState({ status: 'replaced' }));
  gameSocket.on('connect', () => {
    useSession.setState({ online: true, unreachable: false });
    if (useSession.getState().status !== 'replaced' && loadCredentials() !== null)
      void useSession.getState().resume();
  });
  gameSocket.on('disconnect', () => useSession.setState({ online: false }));
  gameSocket.on('connect_error', () => useSession.setState({ online: false, unreachable: true }));
}
