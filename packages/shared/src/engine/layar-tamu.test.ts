import { describe, expect, it } from 'vitest';
import { GRACE_MS, INTRO_MS, DEFAULT_CAPACITY, MAX_PRESENTERS, defaultSettings } from './defaults';
import { endRoundNow, finishSession, playAgain, startRound, tick } from './round';
import {
  addPlayer,
  designatePresenter,
  setConnected,
  setPresenter,
  setWatching,
  updateSettings,
} from './session';
import { sessionResult } from './scoring';
import { setTeam } from './teams';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng, teamHolder } from './testkit';
import type { Phase, SessionSettings, SessionState } from './types';
import { selectView } from './view';

const designate = (s: SessionState, actor: string, target: string, on = true) =>
  designatePresenter(s, actor, target, on, seqRng());

const MODES: Record<string, Partial<SessionSettings>> = {
  balapan: { mode: 'balapan' },
  'tim-lawan-waktu': { mode: 'tim-lawan-waktu' },
  estafet: { mode: 'estafet' },
  'tim-lawan-tim': { mode: 'tim-lawan-tim', teamPlay: 'serentak' },
  'estafet antar-tim': { mode: 'tim-lawan-tim', teamPlay: 'estafet' },
};
const PHASES: Phase[] = ['lobby', 'intro', 'playing', 'round-result', 'final'];

/** Host H plays with A and B; with a screen, member L is the room's presenter. */
function room(settings: Partial<SessionSettings>, withScreen: boolean): SessionState {
  let s = lobby(withScreen ? ['H', 'A', 'B', 'L'] : ['H', 'A', 'B']);
  if (withScreen) s = ok(designate(s, 'h', 'l')).state;
  return ok(updateSettings(s, 'h', { ...defaultSettings(), ...settings }, seqRng())).state;
}

/** Whoever may move first in the round under way takes one step to Beta. */
function oneStep(s: SessionState): SessionState {
  const round = s.round!;
  const mover =
    round.relay !== null
      ? round.relay.turnOrder[round.relay.turnIndex]!
      : round.teamRelays !== null
        ? teamHolder(s, 'a')
        : 'a';
  return link(s, mover, 'Beta');
}

function at(phase: Phase, settings: Partial<SessionSettings>, withScreen: boolean): SessionState {
  let s = room(settings, withScreen);
  if (phase === 'lobby') return s;
  s = ok(startRound(s, 'h', PAIR, T0, seqRng())).state;
  if (phase === 'intro') return s;
  s = oneStep(tick(s, T0 + INTRO_MS));
  if (phase === 'playing') return s;
  s = ok(endRoundNow(s, 'h', NOW + 1_000)).state;
  return phase === 'round-result' ? s : ok(finishSession(s, 'h')).state;
}

describe('designating a presenter screen', () => {
  it('refuses a member who is disconnected, so their seat and score are not lost', () => {
    const gone = setConnected(lobby(['H', 'A', 'B']), 'b', false, NOW);
    expect(designate(gone, 'h', 'b')).toEqual({ ok: false, reason: 'inactive' });
  });

  it('refuses a guest screen marking itself as watching', () => {
    const s = room({}, true);
    expect(setWatching(s, 'l', 'l', true)).toEqual({ ok: false, reason: 'not-host' });
  });

  it('the host makes a member a presenter screen and seats them again', () => {
    const s = ok(designate(lobby(['H', 'A', 'L']), 'h', 'l')).state;
    expect(s.players.map((p) => p.role)).toEqual(['player', 'player', 'presenter']);
    expect(s.hostId).toBe('h');
    const back = ok(designate(s, 'h', 'l', false)).state;
    expect(back.players.map((p) => p.role)).toEqual(['player', 'player', 'player']);
  });

  it('nobody but the host designates anyone, themselves included', () => {
    const s = lobby(['H', 'A', 'L']);
    expect(designate(s, 'l', 'l')).toEqual({ ok: false, reason: 'not-host' });
    expect(designate(s, 'a', 'l')).toEqual({ ok: false, reason: 'not-host' });
    expect(designate(s, 'a', 'h')).toEqual({ ok: false, reason: 'not-host' });
    expect(setPresenter(s, 'l', true, seqRng())).toEqual({ ok: false, reason: 'not-host' });
    const shown = ok(designate(s, 'h', 'l')).state;
    expect(designate(shown, 'l', 'l', false)).toEqual({ ok: false, reason: 'not-host' });
    expect(designate(shown, 'l', 'a')).toEqual({ ok: false, reason: 'not-host' });
  });

  it('a member the room does not have cannot be designated', () => {
    expect(designate(lobby(['H', 'A']), 'h', 'x')).toEqual({
      ok: false,
      reason: 'unknown-player',
    });
  });

  it(`a room has at most ${MAX_PRESENTERS} presenter screens, the host's own included`, () => {
    let s = lobby(['H', 'A', 'L1', 'L2', 'L3']);
    s = ok(designate(s, 'h', 'l1')).state;
    s = ok(designate(s, 'h', 'l2')).state;
    const guests = ok(designate(s, 'h', 'l3')).state;
    expect(setPresenter(guests, 'h', true, seqRng())).toEqual({
      ok: false,
      reason: 'presenter-limit',
    });
    const withHost = ok(setPresenter(s, 'h', true, seqRng())).state;
    expect(designate(withHost, 'h', 'l3')).toEqual({ ok: false, reason: 'presenter-limit' });
    expect(ok(designate(withHost, 'h', 'l2')).state).toBe(withHost);
    const freed = ok(designate(withHost, 'h', 'l1', false)).state;
    expect(designate(freed, 'h', 'l3').ok).toBe(true);
  });

  it('changes in the lobby, between rounds and after the last round, never during a round', () => {
    const intro = ok(startRound(lobby(['H', 'A', 'L']), 'h', PAIR, T0, seqRng())).state;
    const play = tick(intro, T0 + INTRO_MS);
    for (const s of [intro, play])
      expect(designate(s, 'h', 'l')).toEqual({ ok: false, reason: 'wrong-phase' });
    const between = ok(endRoundNow(play, 'h', NOW)).state;
    const shown = ok(designate(between, 'h', 'l')).state;
    expect(shown.players[2]).toMatchObject({ role: 'presenter' });
    const again = tick(ok(startRound(shown, 'h', PAIR, NOW, seqRng())).state, NOW + INTRO_MS);
    expect(designate(again, 'h', 'l', false)).toEqual({ ok: false, reason: 'wrong-phase' });
    const final = ok(finishSession(shown, 'h')).state;
    expect(designate(final, 'h', 'l', false).ok).toBe(true);
  });

  it('a member marked as watching becomes a plain screen, and a plain player again', () => {
    let s = ok(setWatching(lobby(['H', 'A', 'L']), 'l', 'l', true)).state;
    s = ok(designate(s, 'h', 'l')).state;
    expect(s.players[2]).toMatchObject({ role: 'presenter', watching: false, team: null });
    expect(ok(designate(s, 'h', 'l', false)).state.players[2]).toMatchObject({
      role: 'player',
      watching: false,
    });
  });
});

describe('a presenter seat is not a player', () => {
  it.each(Object.entries(MODES))('takes no part in a round of %s', (_name, settings) => {
    const s = tick(
      ok(startRound(room(settings, true), 'h', PAIR, T0, seqRng())).state,
      T0 + INTRO_MS,
    );
    const round = s.round!;
    expect(round.participants).toEqual(['h', 'a', 'b']);
    expect(round.travelers.l).toBeUndefined();
    for (const relay of [round.relay, round.teamRelays?.a, round.teamRelays?.b])
      expect(relay?.turnOrder ?? []).not.toContain('l');
    expect(s.players.find((p) => p.id === 'l')).toMatchObject({ team: null });
    expect(JSON.stringify(sessionResult(ok(endRoundNow(s, 'h', NOW)).state))).not.toContain('"l"');
  });

  it('leaves its team and its place in the relay order when it becomes a screen', () => {
    let s = ok(
      updateSettings(
        lobby(['H', 'A', 'B', 'L']),
        'h',
        { ...defaultSettings(), ...MODES['estafet antar-tim'] },
        seqRng(),
      ),
    ).state;
    s = ok(setTeam(s, 'h', 'l', 'a')).state;
    s = ok(setTeam(s, 'h', 'h', 'a')).state;
    s = ok(setTeam(s, 'h', 'a', 'b')).state;
    s = ok(setTeam(s, 'h', 'b', 'b')).state;
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    expect(s.round!.teamRelays!.a.turnOrder).toContain('l');
    s = ok(designate(ok(endRoundNow(s, 'h', NOW)).state, 'h', 'l')).state;
    expect(s.players.find((p) => p.id === 'l')).toMatchObject({ team: null });
    expect(setTeam(s, 'h', 'l', 'b')).toEqual({ ok: false, reason: 'unknown-player' });
    s = tick(ok(startRound(s, 'h', PAIR, NOW, seqRng())).state, NOW + INTRO_MS);
    expect(s.round!.teamRelays!.a.turnOrder).toEqual(['h']);
    expect(s.round!.participants).not.toContain('l');
  });

  it('a member back from a screen joins the smaller team', () => {
    const s = room(MODES['tim-lawan-tim']!, true);
    const sizes = (state: SessionState) =>
      (['a', 'b'] as const).map((team) => state.players.filter((p) => p.team === team).length);
    expect(sizes(s)).toEqual([2, 1]);
    const back = ok(designate(s, 'h', 'l', false)).state;
    expect(back.players.find((p) => p.id === 'l')).toMatchObject({ role: 'player', team: 'b' });
  });

  it('does not count against the player limit, and needs a free seat to play again', () => {
    const names = ['H', ...Array.from({ length: DEFAULT_CAPACITY - 1 }, (_, i) => `P${i}`)];
    let s = lobby(names);
    expect(addPlayer(s, { id: 'x', name: 'X' }, T0, seqRng())).toMatchObject({ ok: false });
    s = ok(designate(s, 'h', 'p0')).state;
    s = ok(addPlayer(s, { id: 'x', name: 'X' }, T0, seqRng())).state;
    expect(s.players).toHaveLength(DEFAULT_CAPACITY + 1);
    expect(addPlayer(s, { id: 'y', name: 'Y' }, T0, seqRng())).toEqual({
      ok: false,
      reason: 'room-full',
    });
    expect(designate(s, 'h', 'p0', false)).toEqual({ ok: false, reason: 'room-full' });
  });

  it('a watcher still counts against the player limit', () => {
    const names = ['H', ...Array.from({ length: DEFAULT_CAPACITY - 1 }, (_, i) => `P${i}`)];
    const s = ok(setWatching(lobby(names), 'h', 'p0', true)).state;
    expect(addPlayer(s, { id: 'x', name: 'X' }, T0, seqRng())).toEqual({
      ok: false,
      reason: 'room-full',
    });
  });

  it('a round never waits for a screen, and a screen gone past the grace period is removed', () => {
    let s = ok(designate(lobby(['H', 'A', 'L']), 'h', 'l')).state;
    s = setConnected(s, 'l', false, T0);
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    expect(s.players.map((p) => p.id)).toContain('l');
    s = link(link(s, 'h', 'Epsilon'), 'a', 'Epsilon');
    expect(s.phase).toBe('round-result');
    s = tick(s, T0 + GRACE_MS);
    expect(s.players.map((p) => p.id)).toEqual(['h', 'a']);
  });

  it('a screen never inherits the room: the host role goes to a player', () => {
    let s = ok(designate(lobby(['H', 'L', 'A']), 'h', 'l')).state;
    s = tick(setConnected(s, 'h', false, NOW), NOW + GRACE_MS);
    expect(s.hostId).toBe('a');
    expect(designate(s, 'a', 'l', false).ok).toBe(true);
  });

  it('a room whose only connected member is a screen keeps its host', () => {
    let s = ok(designate(lobby(['H', 'L']), 'h', 'l')).state;
    s = tick(setConnected(s, 'h', false, NOW), NOW + GRACE_MS);
    expect(s.hostId).toBe('h');
  });
});

describe('what a guest presenter screen is sent', () => {
  it.each(Object.keys(MODES).flatMap((mode) => PHASES.map((phase) => [mode, phase] as const)))(
    '%s, %s: the same as the host’s own presenter screen, without the host’s say',
    (mode, phase) => {
      let s = at(phase, MODES[mode]!, true);
      const before = selectView(s, 'a', NOW);
      // The host's own device becomes a second screen only to compare the two; the round stays.
      s = { ...s, players: s.players.map((p) => (p.id === 'h' ? { ...p, role: 'presenter' } : p)) };
      const guest = selectView(s, 'l', NOW);
      const host = selectView(s, 'h', NOW);
      expect(guest.you).toEqual({
        id: 'l',
        isHost: false,
        role: 'presenter',
        participating: false,
      });
      expect(guest.round?.teamRelays).toEqual(host.round?.teamRelays);
      expect(guest.round?.board.map((row) => ({ ...row, current: null, route: null }))).toEqual(
        host.round?.board.map((row) => ({ ...row, current: null, route: null })),
      );
      expect(guest.round?.me ?? null).toBeNull();
      expect(guest.outcomes).toEqual(before.outcomes);
      expect(guest.startBlocked).toEqual(before.startBlocked);
      expect(guest.settings).toEqual(before.settings);
    },
  );

  it.each(Object.keys(MODES).flatMap((mode) => PHASES.map((phase) => [mode, phase] as const)))(
    '%s, %s: the players are sent what they are sent without a screen in the room',
    (mode, phase) => {
      const withScreen = at(phase, MODES[mode]!, true);
      const without = at(phase, MODES[mode]!, false);
      for (const id of ['h', 'a', 'b']) {
        const seen = selectView(withScreen, id, NOW);
        const plain = selectView(without, id, NOW);
        expect(seen.players.filter((p) => p.id !== 'l')).toEqual(plain.players);
        expect({ ...seen, players: [] }).toEqual({ ...plain, players: [] });
      }
    },
  );

  it('everyone is told which members are presenter screens', () => {
    const s = room(MODES.balapan!, true);
    for (const id of ['h', 'a', 'l'])
      expect(selectView(s, id, NOW).players.map((p) => [p.id, p.role])).toEqual([
        ['h', 'player'],
        ['a', 'player'],
        ['b', 'player'],
        ['l', 'presenter'],
      ]);
  });

  it('in the team relay it gets both teams’ stage, which no player and no watcher gets', () => {
    let s = room(MODES['estafet antar-tim']!, true);
    s = ok(addPlayer(s, { id: 'w', name: 'W' }, T0, seqRng())).state;
    s = ok(setWatching(s, 'h', 'w', true)).state;
    s = oneStep(tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS));
    const stage = selectView(s, 'l', NOW).round!.teamRelays!;
    expect(stage.map((relay) => relay.stage?.current)).toEqual(['Beta', 'Alfa']);
    expect(selectView(s, 'l', NOW).round!.relay).toBeNull();
    for (const id of ['h', 'a', 'b', 'w'])
      expect(selectView(s, id, NOW).round!.teamRelays!.map((relay) => relay.stage)).toEqual([
        null,
        null,
      ]);
  });

  it('in Balapan it is told no article a player is on, like the host’s own screen', () => {
    const s = oneStep(playing(['H', 'A', 'B']));
    const shown = {
      ...s,
      players: [...s.players, { ...s.players[0]!, id: 'l', name: 'L', role: 'presenter' as const }],
    };
    expect(JSON.stringify(selectView(shown, 'l', NOW).round)).not.toContain('Beta');
  });

  it('is never told the pair or the bans the host has set for rounds to come', () => {
    const custom = {
      ...defaultSettings(),
      perRound: true,
      rounds: defaultSettings().rounds.map((r) => ({
        ...r,
        pair: { start: 'Rahasia', target: 'Tujuan' },
        banned: ['Terlarang'],
      })),
    };
    let s = ok(designate(lobby(['H', 'A', 'L']), 'h', 'l')).state;
    s = ok(updateSettings(s, 'h', custom, seqRng())).state;
    const sent = JSON.stringify(selectView(s, 'l', NOW));
    for (const secret of ['Rahasia', 'Tujuan', 'Terlarang']) expect(sent).not.toContain(secret);
    expect(JSON.stringify(selectView(s, 'h', NOW))).toContain('Rahasia');
  });
});

describe('the host keeps the room', () => {
  it('everything that changes the room is refused from a guest presenter screen', () => {
    const lobbyRoom = ok(designate(lobby(['H', 'A', 'L']), 'h', 'l')).state;
    const notHost = { ok: false, reason: 'not-host' };
    expect(startRound(lobbyRoom, 'l', PAIR, T0, seqRng())).toEqual(notHost);
    expect(updateSettings(lobbyRoom, 'l', defaultSettings(), seqRng())).toEqual(notHost);
    expect(setWatching(lobbyRoom, 'l', 'a', true)).toEqual(notHost);
    expect(designate(lobbyRoom, 'l', 'a')).toEqual(notHost);
    const teams = ok(
      updateSettings(lobbyRoom, 'h', { ...defaultSettings(), mode: 'tim-lawan-tim' }, seqRng()),
    ).state;
    expect(setTeam(teams, 'l', 'a', 'b')).toEqual(notHost);
    const play = tick(ok(startRound(lobbyRoom, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    expect(endRoundNow(play, 'l', NOW)).toEqual(notHost);
    const result = ok(endRoundNow(play, 'h', NOW)).state;
    expect(startRound(result, 'l', PAIR, NOW, seqRng())).toEqual(notHost);
    expect(finishSession(result, 'l')).toEqual(notHost);
    expect(updateSettings(result, 'l', result.settings, seqRng())).toEqual(notHost);
    expect(playAgain(ok(finishSession(result, 'h')).state, 'l')).toEqual(notHost);
  });

  it.each([
    ['plays', (s: SessionState) => s],
    ['watches', (s: SessionState) => ok(setWatching(s, 'h', 'h', true)).state],
  ])('a host who %s runs the whole session while a guest device is the screen', (_how, seat) => {
    let s = seat(ok(designate(lobby(['H', 'A', 'L']), 'h', 'l')).state);
    s = ok(updateSettings(s, 'h', { ...s.settings, turnSec: 30 }, seqRng())).state;
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = ok(endRoundNow(s, 'h', NOW)).state;
    s = ok(updateSettings(s, 'h', { ...s.settings, turnSec: 20 }, seqRng())).state;
    s = tick(ok(startRound(s, 'h', PAIR, NOW, seqRng())).state, NOW + INTRO_MS);
    s = ok(endRoundNow(s, 'h', NOW + INTRO_MS + 1)).state;
    s = ok(finishSession(s, 'h')).state;
    expect(s.phase).toBe('final');
    expect(ok(playAgain(s, 'h')).state.phase).toBe('lobby');
  });
});
