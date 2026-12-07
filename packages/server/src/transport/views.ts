import type { ClientView } from '@wiki-sprint/shared';

/** The Engine.IO connection under a socket, through its documented `packetCreate` and `drain` events. */
type Connection = { on(event: 'packetCreate' | 'drain', listener: () => void): unknown };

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

  /** Counts the packets the socket's connection has queued and not yet flushed. */
  watch(socket: S): void {
    const conn = socket.conn;
    this.queued.set(conn, 0);
    conn.on('packetCreate', () => this.queued.set(conn, (this.queued.get(conn) ?? 0) + 1));
    conn.on('drain', () => this.queued.set(conn, 0));
  }

  /** Sends the view now, or, while the socket's queue is not empty, owes it the next one. */
  send(socket: S, view: () => ClientView): void {
    if (this.waiting(socket)) {
      this.owed.add(socket);
      return;
    }
    this.owed.delete(socket);
    socket.emit('view', view());
  }

  /** Gives each owed socket that has drained its current view; `current` is null when it has none. */
  settle(current: (socket: S) => ClientView | null): void {
    for (const socket of this.owed) {
      if (!socket.connected) {
        this.owed.delete(socket);
        continue;
      }
      if (this.waiting(socket)) continue;
      this.owed.delete(socket);
      const view = current(socket);
      if (view !== null) socket.emit('view', view);
    }
  }

  private waiting(socket: S): boolean {
    return (this.queued.get(socket.conn) ?? 0) > 0;
  }
}
