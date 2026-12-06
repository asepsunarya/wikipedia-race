import { randomBytes, timingSafeEqual } from 'node:crypto';
import { ROOM_IDLE_MS, addPlayer, createSession, tick } from '@wiki-sprint/shared';
import type { PlayerId, Rng, SessionState } from '@wiki-sprint/shared';
import { generateCode, uniqueName } from './codes.js';

type Room = {
  state: SessionState;
  secrets: Map<PlayerId, string>;
  lastActivityAt: number;
};

export type RoomStoreDeps = { now: () => number; rng: Rng; newId: () => string };

export type JoinResult =
  | { ok: true; code: string; playerId: PlayerId; secret: string }
  | { ok: false; reason: 'room-not-found' | 'room-full' };

const SECRET_BYTES = 16;

function newSecret(): string {
  return randomBytes(SECRET_BYTES).toString('hex');
}

export class RoomStore {
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly deps: RoomStoreDeps) {}

  get size(): number {
    return this.rooms.size;
  }

  create(name: string): { code: string; playerId: PlayerId; secret: string } {
    const now = this.deps.now();
    const code = generateCode(this.deps.rng, (c) => this.rooms.has(c));
    const playerId = this.deps.newId();
    const secret = newSecret();
    this.rooms.set(code, {
      state: createSession(code, { id: playerId, name }, now),
      secrets: new Map([[playerId, secret]]),
      lastActivityAt: now,
    });
    return { code, playerId, secret };
  }

  join(code: string, name: string): JoinResult {
    const room = this.rooms.get(code);
    if (room === undefined) return { ok: false, reason: 'room-not-found' };
    const now = this.deps.now();
    const playerId = this.deps.newId();
    const uniqued = uniqueName(
      name,
      room.state.players.map((p) => p.name),
    );
    const added = addPlayer(room.state, { id: playerId, name: uniqued }, now, this.deps.rng);
    if (!added.ok) return { ok: false, reason: 'room-full' };
    const secret = newSecret();
    room.state = added.state;
    room.secrets.set(playerId, secret);
    room.lastActivityAt = now;
    return { ok: true, code, playerId, secret };
  }

  authenticate(code: string, playerId: PlayerId, secret: string): boolean {
    const stored = this.rooms.get(code)?.secrets.get(playerId);
    if (stored === undefined) return false;
    const expected = Buffer.from(stored);
    const given = Buffer.from(secret);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  get(code: string): SessionState | undefined {
    return this.rooms.get(code)?.state;
  }

  update(code: string, fn: (s: SessionState) => SessionState): boolean {
    const room = this.rooms.get(code);
    if (room === undefined) return false;
    room.state = fn(room.state);
    room.lastActivityAt = this.deps.now();
    return true;
  }

  tickAll(): string[] {
    const now = this.deps.now();
    const changed: string[] = [];
    for (const [code, room] of this.rooms) {
      const next = tick(room.state, now);
      if (next !== room.state) {
        room.state = next;
        changed.push(code);
      }
    }
    return changed;
  }

  sweep(): string[] {
    const now = this.deps.now();
    const removed: string[] = [];
    for (const [code, room] of this.rooms) {
      if (now - room.lastActivityAt >= ROOM_IDLE_MS) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    return removed;
  }
}
