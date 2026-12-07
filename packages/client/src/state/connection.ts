import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { ClientMessageName, ServerEvents } from '@wiki-sprint/shared';
import { socketPath } from './invite';

type ClientEvents = Record<
  ClientMessageName,
  (payload: unknown, ack: (reply: unknown) => void) => void
>;

export type GameSocket = Socket<ServerEvents, ClientEvents>;

export function openSocket(baseUri: string): GameSocket {
  return io({ path: socketPath(baseUri) });
}

export async function request<Reply>(
  socket: GameSocket,
  name: ClientMessageName,
  payload: unknown,
): Promise<Reply> {
  return (await socket.emitWithAck(name, payload)) as Reply;
}
