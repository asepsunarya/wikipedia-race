import { io } from 'socket.io-client';
import type { Ack, ClientView, JoinAck } from '@wiki-sprint/shared';

/**
 * A player without a browser: one socket that joins a room and moves by message. A big room
 * needs many players at once, and a page each would take the suite minutes.
 */
export type Bot = {
  id: string;
  name: string;
  /** The first view from now on, the latest one included, that passes. */
  viewWhere(pred: (view: ClientView) => boolean): Promise<ClientView>;
  /** Moves to `title` from wherever the bot stands in the round under way. */
  moveTo(title: string): Promise<Ack>;
  close(): void;
};

async function joinBot(baseURL: string, code: string, name: string): Promise<Bot> {
  const base = new URL(baseURL);
  const socket = io(base.origin, {
    path: new URL('socket.io', base).pathname,
    transports: ['websocket'],
    forceNew: true,
  });
  let latest: ClientView | null = null;
  const waiting: { pred: (view: ClientView) => boolean; resolve: (view: ClientView) => void }[] =
    [];
  socket.on('view', (view: ClientView) => {
    latest = view;
    for (const waiter of waiting.splice(0))
      if (waiter.pred(view)) waiter.resolve(view);
      else waiting.push(waiter);
  });
  await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
  const emit = <A>(message: string, payload: unknown): Promise<A> =>
    new Promise((resolve) => socket.emit(message, payload, (ack: A) => resolve(ack)));
  const ack = await emit<JoinAck>('room:join', { code, name });
  if (!ack.ok) throw new Error(`${name} could not join: ${ack.reason}`);
  const viewWhere = (pred: (view: ClientView) => boolean): Promise<ClientView> =>
    latest !== null && pred(latest)
      ? Promise.resolve(latest)
      : new Promise((resolve) => waiting.push({ pred, resolve }));
  return {
    id: ack.playerId,
    name,
    viewWhere,
    async moveTo(title) {
      const view = await viewWhere((v) => v.phase === 'playing' && v.round?.me != null);
      const round = view.round!;
      return emit<Ack>('move', {
        via: 'link',
        toTitle: title,
        round: round.index,
        step: round.me!.route.length - 1,
      });
    },
    close: () => void socket.disconnect(),
  };
}

/** Joins one bot per name to the room, one after the other, so they sit in that order. */
export async function joinBots(baseURL: string, code: string, names: string[]): Promise<Bot[]> {
  const bots: Bot[] = [];
  for (const name of names) bots.push(await joinBot(baseURL, code, name));
  return bots;
}
