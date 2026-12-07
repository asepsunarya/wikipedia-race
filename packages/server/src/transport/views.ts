import type { ClientView } from '@wiki-sprint/shared';

/**
 * The Engine.IO connection under a socket: its documented `packetCreate`, `drain` and `close`
 * events, and `close(true)`, which drops the transport without waiting for the queue to drain.
 */
type Connection = {
  on(event: 'packetCreate' | 'drain' | 'close', listener: () => void): unknown;
  close(discard: true): void;
};

export type ViewSocket = {
  readonly conn: Connection;
  readonly connected: boolean;
  emit(event: 'view', view: ClientView): unknown;
};

/**
 * Sends views without feeding a socket that is not reading. A connection that still holds
 * packets it could not hand to its transport gets no further view; it is owed one, and once it
 * has drained it gets the view current at that moment. Views are snapshots, so only the newest
 * one matters.
 */
export class ViewDelivery<S extends ViewSocket> {
  private readonly queued = new WeakMap<Connection, number>();
  private readonly owed = new Set<S>();

  /** `maxQueued`: a connection holding more packets than this is not reading, and is closed. */
  constructor(private readonly maxQueued: number) {}

  /**
   * Counts the packets the socket's connection has queued and not yet flushed. Acks still go to
   * a connection that sends without reading; past the cap it is closed, like any dropped one.
   */
  watch(socket: S): void {
    const conn = socket.conn;
    let closing = false;
    this.queued.set(conn, 0);
    conn.on('packetCreate', () => {
      const count = (this.queued.get(conn) ?? 0) + 1;
      this.queued.set(conn, count);
      if (count <= this.maxQueued || closing) return;
      closing = true;
      // Not inside the write that is queuing this packet.
      setImmediate(() => conn.close(true));
    });
    conn.on('drain', () => this.queued.set(conn, 0));
    conn.on('close', () => {
      this.owed.delete(socket);
      this.queued.delete(conn);
    });
  }

  /** Sends the view now, or, while the socket's queue is not empty, owes it the next one. A closed socket gets nothing. */
  send(socket: S, view: () => ClientView): void {
    if (!socket.connected) return;
    if (this.waiting(socket)) {
      this.owed.add(socket);
      return;
    }
    this.owed.delete(socket);
    socket.emit('view', view());
  }

  /**
   * Gives each owed socket that has drained its current view; `current` is null when it has none.
   * A view that fails to build is reported through `failed` and that socket is skipped this time.
   */
  settle(
    current: (socket: S) => ClientView | null,
    failed: (socket: S, error: unknown) => void,
  ): void {
    for (const socket of this.owed) {
      if (!socket.connected) {
        this.owed.delete(socket);
        continue;
      }
      if (this.waiting(socket)) continue;
      this.owed.delete(socket);
      let view: ClientView | null;
      try {
        view = current(socket);
      } catch (error) {
        failed(socket, error);
        continue;
      }
      if (view !== null) socket.emit('view', view);
    }
  }

  private waiting(socket: S): boolean {
    return (this.queued.get(socket.conn) ?? 0) > 0;
  }
}
