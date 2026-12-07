import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { WATCH_SCROLL } from '@wiki-sprint/shared';
import type {
  Ack,
  AckReason,
  ClientMessageName,
  JoinAck,
  JourneyAck,
  ScrollMessage,
  ServerEvents,
} from '@wiki-sprint/shared';
import { socketPath } from './invite';

export const ACK_TIMEOUT_MS = 8_000;

/** A failure seen only by the client: the server could not be reached in time. */
export type Offline = { ok: false; reason: 'offline' };
export type FailureReason = AckReason | Offline['reason'];
export type ClientAck = Ack | Offline;
export type ClientJoinAck = JoinAck | Offline;

const OFFLINE: Offline = { ok: false, reason: 'offline' };

type ClientEvents = Record<
  ClientMessageName,
  (payload: unknown, ack: (reply: unknown) => void) => void
> & { [WATCH_SCROLL]: (message: ScrollMessage) => void };

export type GameSocket = Socket<ServerEvents, ClientEvents>;

export function openSocket(baseUri: string): GameSocket {
  return io({ path: socketPath(baseUri) });
}

/** Sends one message and waits for its ack; never queues a message while disconnected. */
export async function request<Reply extends Ack | JoinAck | JourneyAck>(
  socket: GameSocket,
  name: ClientMessageName,
  payload: unknown,
): Promise<Reply | Offline> {
  if (!socket.connected) return OFFLINE;
  try {
    return (await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(name, payload)) as Reply;
  } catch {
    return OFFLINE;
  }
}

/** Sends a reading position, or lets it go when the connection is not ready: the next one replaces it. */
export function reportScroll(socket: GameSocket, message: ScrollMessage): void {
  if (socket.connected) socket.volatile.emit(WATCH_SCROLL, message);
}
