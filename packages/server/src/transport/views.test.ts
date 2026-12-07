import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import type { ClientView } from '@wiki-sprint/shared';
import { ViewDelivery } from './views';

/** A socket whose connection queues packets until the test lets it drain, like a stalled reader. */
function fakeSocket() {
  const conn = new EventEmitter();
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
    stall: () => (stalled = true),
    drain: () => {
      stalled = false;
      conn.emit('drain');
    },
  };
}

const view = (serverNow: number) => ({ serverNow }) as ClientView;

describe('ViewDelivery', () => {
  it('stops queuing views for a socket that is not reading, and sends the newest once it drains', () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>();
    const slow = fakeSocket();
    const fine = fakeSocket();
    for (const { socket } of [slow, fine]) delivery.watch(socket);
    slow.stall();
    for (let at = 1; at <= 5; at++)
      for (const { socket } of [slow, fine]) delivery.send(socket, () => view(at));
    expect(fine.received).toEqual([1, 2, 3, 4, 5]);
    expect(slow.received).toEqual([1]);

    delivery.settle(() => view(6));
    expect(slow.received).toEqual([1]);
    slow.drain();
    delivery.settle(() => view(7));
    expect(slow.received).toEqual([1, 7]);
    delivery.settle(() => view(8));
    expect(slow.received).toEqual([1, 7]);
  });

  it('owes nothing to a socket that has gone', () => {
    const delivery = new ViewDelivery<ReturnType<typeof fakeSocket>['socket']>();
    const slow = fakeSocket();
    delivery.watch(slow.socket);
    slow.stall();
    delivery.send(slow.socket, () => view(1));
    delivery.send(slow.socket, () => view(2));
    slow.socket.connected = false;
    slow.drain();
    delivery.settle(() => view(3));
    expect(slow.received).toEqual([1]);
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
