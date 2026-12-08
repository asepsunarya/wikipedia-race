import { randomBytes, timingSafeEqual } from 'node:crypto';
import { ROOM_IDLE_MS, ROOM_MAX_AGE_MS, addPlayer, createSession, tick } from '@wiki-sprint/shared';
import type { Capacity, PlayerId, Rng, SessionState } from '@wiki-sprint/shared';
import { generateCode, uniqueName } from './codes.js';
import { JourneyLog } from './journey.js';

type Room = {
  state: SessionState;
  secrets: Map<PlayerId, string>;
  /** The seats taken by someone who is signed in, and as whom. */
  users: Map<PlayerId, string>;
  /** The most recent round as it can be replayed; goes with the room. */
  journeys: JourneyLog;
  createdAt: number;
  lastActivityAt: number;
};

export type RoomStoreDeps = { now: () => number; rng: Rng; newId: () => string };

export type CreateResult =
  | { ok: true; code: string; playerId: PlayerId; secret: string }
  | { ok: false; reason: 'server-busy' };

export type JoinResult =
  | { ok: true; code: string; playerId: PlayerId; secret: string }
  | { ok: false; reason: 'room-not-found' }
  | { ok: false; reason: 'room-full'; capacity: Capacity };

const SECRET_BYTES = 16;

/** Live rooms the server keeps at once; one process serves a handful of teams, not thousands. */
export const MAX_ROOMS = 200;

function newSecret(): string {
  return randomBytes(SECRET_BYTES).toString('hex');
}

export class RoomStore {
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly deps: RoomStoreDeps) {}

  get size(): number {
    return this.rooms.size;
  }

  create(name: string, userId: string | null = null): CreateResult {
    if (this.rooms.size >= MAX_ROOMS) return { ok: false, reason: 'server-busy' };
    const now = this.deps.now();
    const code = generateCode(this.deps.rng, (c) => this.rooms.has(c));
    if (code === null) return { ok: false, reason: 'server-busy' };
    const playerId = this.deps.newId();
    const secret = newSecret();
    this.rooms.set(code, {
      state: createSession(code, { id: playerId, name }, now),
      secrets: new Map([[playerId, secret]]),
      users: new Map(userId === null ? [] : [[playerId, userId]]),
      journeys: new JourneyLog(),
      createdAt: now,
      lastActivityAt: now,
    });
    return { ok: true, code, playerId, secret };
  }

  join(code: string, name: string, userId: string | null = null): JoinResult {
    const room = this.rooms.get(code);
    if (room === undefined) return { ok: false, reason: 'room-not-found' };
    const now = this.deps.now();
    const playerId = this.deps.newId();
    const uniqued = uniqueName(
      name,
      room.state.players.map((p) => p.name),
    );
    const added = addPlayer(room.state, { id: playerId, name: uniqued }, now, this.deps.rng);
    if (!added.ok)
      return { ok: false, reason: 'room-full', capacity: room.state.settings.capacity };
    const secret = newSecret();
    room.state = added.state;
    room.secrets.set(playerId, secret);
    if (userId !== null) room.users.set(playerId, userId);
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

  /** Ties a seat to the account its browser is signed in with; a seat already tied stays so. */
  linkUser(code: string, playerId: PlayerId, userId: string): void {
    const users = this.rooms.get(code)?.users;
    if (users !== undefined && !users.has(playerId)) users.set(playerId, userId);
  }

  userOf(code: string, playerId: PlayerId): string | null {
    return this.rooms.get(code)?.users.get(playerId) ?? null;
  }

  get(code: string): SessionState | undefined {
    return this.rooms.get(code)?.state;
  }

  codes(): string[] {
    return [...this.rooms.keys()];
  }

  journeys(code: string): JourneyLog | undefined {
    return this.rooms.get(code)?.journeys;
  }

  update(code: string, fn: (s: SessionState) => SessionState): boolean {
    const room = this.rooms.get(code);
    if (room === undefined) return false;
    room.state = fn(room.state);
    room.lastActivityAt = this.deps.now();
    return true;
  }

  /** Ticks every room; a room whose tick throws is reported and skipped, the others go on. */
  tickAll(onError: (code: string, error: unknown) => void): string[] {
    const now = this.deps.now();
    const changed: string[] = [];
    for (const [code, room] of this.rooms) {
      let next: SessionState;
      try {
        next = tick(room.state, now);
      } catch (error) {
        onError(code, error);
        continue;
      }
      if (next !== room.state) {
        room.state = next;
        changed.push(code);
      }
    }
    return changed;
  }

  /**
   * Removes rooms nobody is connected to that were quiet for 30 minutes, and every room
   * 12 hours after it was created, so a forgotten open tab does not keep a room for ever.
   */
  sweep(): string[] {
    const now = this.deps.now();
    const removed: string[] = [];
    for (const [code, room] of this.rooms) {
      const occupied = room.state.players.some((p) => p.disconnectedAt === null);
      const idle = !occupied && now - room.lastActivityAt >= ROOM_IDLE_MS;
      if (idle || now - room.createdAt >= ROOM_MAX_AGE_MS) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    return removed;
  }
}
