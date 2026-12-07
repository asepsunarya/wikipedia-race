import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import type { ClientView } from '@wiki-sprint/shared';
import { MAX_QUEUED_PACKETS } from './socket';
import { ViewDelivery } from './views';

/** A socket whose connection queues packets until the test lets it drain, like a stalled reader. */
function fakeSocket() {
  const conn = Object.assign(new EventEmitter(), {
    closed: false,
    close(discard: true) {
      expect(discard).toBe(true);
      conn.closed = true;
      socket.connected = false;
      conn.emit('close');
    },
  });
  const received: number[] = [];
  let stalled = false;
  const socket = {
    conn,
    connected: true,
    emit(_event: 'view', view: ClientView) {
      conn.emit('packetCreate', { type: 'message' });
      if (!stalled) conn.emit('drain');
      received.push(view.serverNow);
    },
  };
  return {
    socket,
    received,
    /** A packet other than a view, such as an ack, put in the connection's queue. */
    queuePacket: () => {
      conn.emit('packetCreate', { type: 'message' });
      if (!stalled) conn.emit('drain');
    },
    stall: () => (stalled = true),
    drain: () => {
      stalled = false;
      conn.emit('drain');
    },
  };
}

const view = (serverNow: number) => ({ serverNow }) as ClientView;
const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

describe('ViewDelivery', () => {
  it('stops queuing views for a socket that is not reading, and sends the newest once it drains', () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>(MAX_QUEUED_PACKETS);
    const slow = fakeSocket();
    const fine = fakeSocket();
    for (const { socket } of [slow, fine]) delivery.watch(socket);
    slow.stall();
    for (let at = 1; at <= 5; at++)
      for (const { socket } of [slow, fine]) delivery.send(socket, () => view(at));
    expect(fine.received).toEqual([1, 2, 3, 4, 5]);
    expect(slow.received).toEqual([1]);

    delivery.settle(
      () => view(6),
      () => undefined,
    );
    expect(slow.received).toEqual([1]);
    slow.drain();
    delivery.settle(
      () => view(7),
      () => undefined,
    );
    expect(slow.received).toEqual([1, 7]);
    delivery.settle(
      () => view(8),
      () => undefined,
    );
    expect(slow.received).toEqual([1, 7]);
  });

  it('owes nothing to a socket that has gone', () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>(MAX_QUEUED_PACKETS);
    const slow = fakeSocket();
    delivery.watch(slow.socket);
    slow.stall();
    delivery.send(slow.socket, () => view(1));
    delivery.send(slow.socket, () => view(2));
    slow.socket.connected = false;
    slow.drain();
    delivery.settle(
      () => view(3),
      () => undefined,
    );
    expect(slow.received).toEqual([1]);
  });

  it('closes a connection whose queue passes the cap, while the others keep getting views', async () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>(MAX_QUEUED_PACKETS);
    const deaf = fakeSocket();
    const fine = fakeSocket();
    for (const { socket } of [deaf, fine]) delivery.watch(socket);
    deaf.stall();
    for (let packet = 0; packet < MAX_QUEUED_PACKETS; packet++) deaf.queuePacket();
    await nextTurn();
    expect(deaf.socket.conn.closed).toBe(false);
    deaf.queuePacket();
    await nextTurn();
    expect(deaf.socket.conn.closed).toBe(true);
    for (const { socket } of [deaf, fine]) delivery.send(socket, () => view(1));
    delivery.settle(
      () => view(2),
      () => undefined,
    );
    expect(fine.received).toEqual([1]);
    expect(deaf.received).toEqual([]);
  });

  it('keeps a connection that reads, however many packets pass through it', async () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>(MAX_QUEUED_PACKETS);
    const busy = fakeSocket();
    delivery.watch(busy.socket);
    for (let packet = 0; packet < 10 * MAX_QUEUED_PACKETS; packet++) busy.queuePacket();
    await nextTurn();
    expect(busy.socket.conn.closed).toBe(false);
  });

  it('skips a socket whose view cannot be built, reports it, and still serves the others', () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>(MAX_QUEUED_PACKETS);
    const broken = fakeSocket();
    const fine = fakeSocket();
    for (const { socket } of [broken, fine]) delivery.watch(socket);
    for (const peer of [broken, fine]) peer.stall();
    for (const { socket } of [broken, fine]) {
      delivery.send(socket, () => view(1));
      delivery.send(socket, () => view(2));
    }
    for (const peer of [broken, fine]) peer.drain();
    const failures: unknown[] = [];
    expect(() =>
      delivery.settle(
        (socket) => {
          if (socket === broken.socket) throw new Error('view failed');
          return view(3);
        },
        (_socket, error) => failures.push(error),
      ),
    ).not.toThrow();
    expect(fine.received).toEqual([1, 3]);
    expect(broken.received).toEqual([1]);
    expect(failures).toHaveLength(1);
  });

  it('relies on events a real Socket.IO connection reports for every packet it queues and flushes', async () => {
    const http = createServer();
    const server = new Server(http);
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    const seen: string[] = [];
    const connected = new Promise<void>((resolve) =>
      server.on('connection', (socket) => {
        socket.conn.on('packetCreate', () => seen.push('packetCreate'));
        socket.conn.on('drain', () => seen.push('drain'));
        socket.emit('view', { serverNow: 1 });
        resolve();
      }),
    );
    const port = (http.address() as AddressInfo).port;
    const client = io(`http://127.0.0.1:${port}`, { transports: ['websocket'], forceNew: true });
    try {
      const received = new Promise((resolve) => client.on('view', resolve));
      await connected;
      expect(await received).toEqual({ serverNow: 1 });
      expect(seen).toEqual(['packetCreate', 'drain']);
    } finally {
      client.disconnect();
      await server.close();
    }
  });
});
