import { describe, expect, it } from 'vitest';
import {
  CAPACITY_OPTIONS,
  INTRO_MS,
  MAX_PRESENTERS,
  TURN_BASED_CAPACITY_MAX,
  capacityAllowed,
  defaultSettings,
} from './defaults';
import { applyMove, startRound, tick } from './round';
import { addPlayer, createSession, designatePresenter, updateSettings } from './session';
import { NOW, PAIR, T0, link, lobby, ok, seqRng } from './testkit';
import type { Capacity, Mode, SessionSettings, SessionState, TeamPlay } from './types';
import { selectView } from './view';

const rng = seqRng([0.3, 0.8, 0.1, 0.6]);

/** `count` names, the host first. */
function names(count: number): string[] {
  return ['H', ...Array.from({ length: count - 1 }, (_, i) => `P${i + 1}`)];
}

function withSettings(state: SessionState, patch: Partial<SessionSettings>) {
  return updateSettings(state, state.hostId, { ...state.settings, ...patch }, rng);
}

function seat(state: SessionState, name: string) {
  return addPlayer(state, { id: name.toLowerCase(), name }, T0 + 500, rng);
}

describe('room capacity', () => {
  it('is 8 in a new room and one of four sizes', () => {
    expect(createSession('TEST', { id: 'h', name: 'H' }, T0).settings.capacity).toBe(8);
    expect(CAPACITY_OPTIONS).toEqual([8, 20, 50, 100]);
    expect(selectView(lobby(['H']), 'h', NOW).settings.capacity).toBe(8);
  });

  it('refuses a size that is not on the list', () => {
    for (const bad of [0, 9, 21, 99, 101, 1000])
      expect(withSettings(lobby(['H']), { capacity: bad as Capacity })).toEqual({
        ok: false,
        reason: 'invalid-settings',
      });
  });

  it.each(CAPACITY_OPTIONS)('seats %i players and refuses the next', (capacity) => {
    const full = lobby(names(capacity), { capacity });
    expect(full.players).toHaveLength(capacity);
    expect(seat(full, 'Late')).toEqual({ ok: false, reason: 'room-full' });
    const oneFree = lobby(names(capacity - 1), { capacity });
    expect(ok(seat(oneFree, 'Late')).state.players).toHaveLength(capacity);
  });

  it('can be changed by the host in the lobby and between rounds, by nobody else', () => {
    const room = lobby(['H', 'B']);
    expect(ok(withSettings(room, { capacity: 50 })).state.settings.capacity).toBe(50);
    expect(updateSettings(room, 'b', { ...room.settings, capacity: 50 }, rng)).toEqual({
      ok: false,
      reason: 'not-host',
    });
    const started = tick(ok(startRound(room, 'h', PAIR, T0, rng)).state, T0 + INTRO_MS);
    expect(withSettings(started, { capacity: 50 })).toEqual({ ok: false, reason: 'wrong-phase' });
    const between = link(link(started, 'h', 'Epsilon'), 'b', 'Epsilon');
    expect(between.phase).toBe('round-result');
    expect(ok(withSettings(between, { capacity: 100 })).state.settings.capacity).toBe(100);
  });

  it('never goes below the number of players in the room', () => {
    const room = lobby(names(9), { capacity: 20 });
    expect(withSettings(room, { capacity: 8 })).toEqual({
      ok: false,
      reason: 'capacity-below-players',
    });
    const exact = lobby(names(8), { capacity: 20 });
    expect(ok(withSettings(exact, { capacity: 8 })).state.settings.capacity).toBe(8);
    const crowd = lobby(names(51), { capacity: 100 });
    for (const capacity of [8, 20, 50] as const)
      expect(withSettings(crowd, { capacity })).toEqual({
        ok: false,
        reason: 'capacity-below-players',
      });
  });

  it('counts players only: a presenter screen takes no seat', () => {
    let room = lobby(names(9), { capacity: 20 });
    room = ok(designatePresenter(room, 'h', 'p1', true, rng)).state;
    expect(ok(withSettings(room, { capacity: 8 })).state.settings.capacity).toBe(8);
    // Eight players and a screen: the screen cannot be seated again, and nobody else gets in.
    expect(designatePresenter(room, 'h', 'p1', false, rng)).toMatchObject({ ok: true });
    const small = ok(withSettings(room, { capacity: 8 })).state;
    expect(designatePresenter(small, 'h', 'p1', false, rng)).toEqual({
      ok: false,
      reason: 'room-full',
    });
    expect(seat(small, 'Late')).toEqual({ ok: false, reason: 'room-full' });
  });

  it.each(CAPACITY_OPTIONS)('keeps presenter screens outside a room of %i', (capacity) => {
    let room = lobby(names(capacity), { capacity });
    for (let i = 1; i <= MAX_PRESENTERS; i += 1)
      room = ok(designatePresenter(room, 'h', `p${i}`, true, rng)).state;
    for (let i = 1; i <= MAX_PRESENTERS; i += 1) room = ok(seat(room, `Late${i}`)).state;
    expect(room.players.filter((p) => p.role === 'player')).toHaveLength(capacity);
    expect(room.players).toHaveLength(capacity + MAX_PRESENTERS);
    expect(seat(room, 'Extra')).toEqual({ ok: false, reason: 'room-full' });
    expect(designatePresenter(room, 'h', 'p1', false, rng)).toEqual({
      ok: false,
      reason: 'room-full',
    });
  });
});

describe('mode limits of a room size', () => {
  const turnBased: { mode: Mode; teamPlay: TeamPlay }[] = [
    { mode: 'estafet', teamPlay: 'serentak' },
    { mode: 'tim-lawan-tim', teamPlay: 'estafet' },
  ];
  const free: { mode: Mode; teamPlay: TeamPlay }[] = [
    { mode: 'balapan', teamPlay: 'serentak' },
    { mode: 'tim-lawan-waktu', teamPlay: 'serentak' },
    { mode: 'tim-lawan-tim', teamPlay: 'serentak' },
  ];

  it('lets the relays play in rooms of 8 and 20 only', () => {
    expect(TURN_BASED_CAPACITY_MAX).toBe(20);
    for (const game of turnBased) {
      expect(CAPACITY_OPTIONS.filter((capacity) => capacityAllowed(game, capacity))).toEqual([
        8, 20,
      ]);
    }
    for (const game of free)
      expect(CAPACITY_OPTIONS.every((capacity) => capacityAllowed(game, capacity))).toBe(true);
    // How the teams play matters in Tim Lawan Tim only.
    expect(capacityAllowed({ mode: 'balapan', teamPlay: 'estafet' }, 100)).toBe(true);
  });

  it.each(turnBased)('refuses $mode ($teamPlay) in a room of 50 or 100', (game) => {
    for (const capacity of [50, 100] as const) {
      const room = lobby(['H', 'B'], { capacity });
      expect(withSettings(room, game)).toEqual({ ok: false, reason: 'capacity-mode-limit' });
    }
    for (const capacity of [8, 20] as const) {
      const room = lobby(['H', 'B'], { capacity });
      expect(ok(withSettings(room, game)).state.settings).toMatchObject({ ...game, capacity });
    }
  });

  it.each(turnBased)('refuses to grow a room past 20 while it plays $mode ($teamPlay)', (game) => {
    const room = lobby(['H', 'B'], game);
    for (const capacity of [50, 100] as const)
      expect(withSettings(room, { capacity })).toEqual({
        ok: false,
        reason: 'capacity-mode-limit',
      });
    expect(ok(withSettings(room, { capacity: 20 })).state.settings.capacity).toBe(20);
    // Changing the mode and the size together is judged by what the room would become.
    expect(
      ok(withSettings(room, { mode: 'balapan', teamPlay: 'serentak', capacity: 100 })).state
        .settings,
    ).toMatchObject({ mode: 'balapan', capacity: 100 });
  });

  it.each(free)('lets $mode ($teamPlay) play at every size', (game) => {
    for (const capacity of CAPACITY_OPTIONS) {
      const room = lobby(['H', 'B'], { capacity });
      expect(ok(withSettings(room, game)).state.settings).toMatchObject({ ...game, capacity });
    }
  });

  it('refuses a larger room between rounds of a relay too', () => {
    const room = lobby(['H', 'B'], { mode: 'estafet' });
    const started = tick(ok(startRound(room, 'h', PAIR, T0, rng)).state, T0 + INTRO_MS);
    const holder = started.round!.relay!.turnOrder[0]!;
    const between = ok(applyMove(started, holder, { via: 'link', toTitle: 'Epsilon' }, NOW)).state;
    expect(between.phase).toBe('round-result');
    expect(withSettings(between, { capacity: 50 })).toEqual({
      ok: false,
      reason: 'capacity-mode-limit',
    });
    expect(ok(withSettings(between, { capacity: 20 })).state.settings.capacity).toBe(20);
  });

  it('keeps the default settings playable in every mode', () => {
    const settings = defaultSettings();
    for (const game of [...turnBased, ...free])
      expect(capacityAllowed(game, settings.capacity)).toBe(true);
  });
});
