import { describe, expect, it } from 'vitest';
import { startRound } from '@wiki-sprint/shared';
import { PAIR, T0, ok, seqRng } from '@wiki-sprint/shared/testkit';
import { RoomStore } from './room-store';

function lcgRng(): () => number {
  let seed = 12345;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

function makeStore() {
  const clock = { now: T0 };
  let n = 0;
  const rooms = new RoomStore({
    now: () => clock.now,
    rng: lcgRng(),
    newId: () => `p${++n}`,
  });
  return { rooms, clock };
}

describe('RoomStore', () => {
  it('creates a room, lets others join by code, and never shares secrets', () => {
    const { rooms } = makeStore();
    const host = rooms.create('Rani');
    const guest = rooms.join(host.code, 'Rani');
    expect(guest).toMatchObject({ ok: true, code: host.code });
    expect(rooms.get(host.code)!.players.map((p) => p.name)).toEqual(['Rani', 'Rani 2']);
    expect(JSON.stringify(rooms.get(host.code))).not.toContain(host.secret);
    expect(rooms.authenticate(host.code, host.playerId, host.secret)).toBe(true);
    expect(rooms.authenticate(host.code, host.playerId, 'salah')).toBe(false);
    expect(rooms.authenticate('ZZZZ', host.playerId, host.secret)).toBe(false);
  });

  it('authenticates each player with their own secret only', () => {
    const { rooms } = makeStore();
    const host = rooms.create('Rani');
    const guest = rooms.join(host.code, 'Bimo');
    if (!guest.ok) throw new Error('join failed');
    expect(guest.secret).not.toBe(host.secret);
    expect(rooms.authenticate(host.code, guest.playerId, host.secret)).toBe(false);
    expect(rooms.authenticate(host.code, guest.playerId, guest.secret)).toBe(true);
  });

  it('rejects missing players, empty and different-length secrets', () => {
    const { rooms } = makeStore();
    const host = rooms.create('Rani');
    expect(rooms.authenticate(host.code, 'nobody', host.secret)).toBe(false);
    expect(rooms.authenticate(host.code, 'nobody', 'undefined')).toBe(false);
    expect(rooms.authenticate(host.code, host.playerId, '')).toBe(false);
    expect(rooms.authenticate(host.code, host.playerId, host.secret + '0')).toBe(false);
    expect(rooms.authenticate(host.code, host.playerId, host.secret.slice(1))).toBe(false);
  });

  it('rejects unknown rooms and the ninth player', () => {
    const { rooms } = makeStore();
    expect(rooms.join('ZZZZ', 'X')).toEqual({ ok: false, reason: 'room-not-found' });
    const { code } = rooms.create('P1');
    for (let i = 2; i <= 8; i++) rooms.join(code, `P${i}`);
    expect(rooms.join(code, 'P9')).toEqual({ ok: false, reason: 'room-full' });
  });

  it('gives each room a distinct code', () => {
    const { rooms } = makeStore();
    const codes = new Set(Array.from({ length: 5 }, () => rooms.create('Rani').code));
    expect(codes.size).toBe(5);
  });

  it('update applies the function and reports whether the room exists', () => {
    const { rooms } = makeStore();
    const { code } = rooms.create('Rani');
    expect(rooms.update(code, (s) => ({ ...s, usedPairs: ['x'] }))).toBe(true);
    expect(rooms.get(code)!.usedPairs).toEqual(['x']);
    expect(rooms.update('ZZZZ', (s) => s)).toBe(false);
  });

  it('tickAll reports rooms whose state changed', () => {
    const { rooms, clock } = makeStore();
    const { code } = rooms.create('Rani');
    rooms.update(code, (s) => ok(startRound(s, s.hostId, PAIR, clock.now, seqRng())).state);
    expect(rooms.tickAll()).toEqual([]);
    clock.now += 5_000;
    expect(rooms.tickAll()).toEqual([code]);
  });

  it('removes a room after 30 minutes without client activity', () => {
    const { rooms, clock } = makeStore();
    const { code } = rooms.create('Rani');
    clock.now += 30 * 60_000 - 1;
    expect(rooms.sweep()).toEqual([]);
    clock.now += 1;
    expect(rooms.sweep()).toEqual([code]);
    expect(rooms.get(code)).toBeUndefined();
  });

  it('counts update and join as activity but not tickAll', () => {
    const { rooms, clock } = makeStore();
    const { code } = rooms.create('Rani');
    clock.now += 20 * 60_000;
    rooms.update(code, (s) => s);
    clock.now += 20 * 60_000;
    expect(rooms.sweep()).toEqual([]);
    rooms.join(code, 'Bimo');
    clock.now += 29 * 60_000;
    expect(rooms.sweep()).toEqual([]);
    rooms.tickAll();
    clock.now += 60_000;
    expect(rooms.sweep()).toEqual([code]);
  });
});
