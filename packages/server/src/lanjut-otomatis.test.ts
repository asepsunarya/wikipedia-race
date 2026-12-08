import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUTO_ADVANCE_MS, GRACE_MS, INTRO_MS, defaultSettings } from '@wiki-sprint/shared';
import type { Ack, ClientView, JoinAck, SessionSettings } from '@wiki-sprint/shared';
import { T0 } from '@wiki-sprint/shared/testkit';
import { buildApp } from './app';
import { NO_AUTH } from './config';
import { loadPools } from './pools/pools';
import { loadThemes } from './themes/themes';
import { CROWD_BROADCAST_MS, CROWD_MEMBERS_MIN, TICK_MS } from './transport/socket';

const BASE = '/play/sprint-wiki/';
const fixture = (name: string): string =>
  fileURLToPath(new URL(`../../../e2e/fixtures/${name}`, import.meta.url));
const POOLS = loadPools(fixture('pools.e2e.json'));
const THEMES = loadThemes(fixture('themes.e2e.json'));
const CROWD_TIMEOUT_MS = 60_000;

type Client = {
  id: string;
  emit(name: string, payload: unknown): Promise<Ack | JoinAck>;
  views: ClientView[];
  /** The first view from now on, the latest one included, that passes. */
  viewWhere(pred: (view: ClientView) => boolean): Promise<ClientView>;
  disconnect(): void;
};

describe('the automatic advance over the socket', () => {
  const clock = { now: T0 };
  const sockets: { disconnect(): void }[] = [];
  let app: Awaited<ReturnType<typeof buildApp>>;
  let url: string;
  let host: Client;
  let guest: Client;
  let code: string;

  async function boot(databasePath: string | null = null): Promise<void> {
    app = await buildApp({
      config: {
        host: '127.0.0.1',
        port: 0,
        basePath: BASE,
        apiContact: 'https://booster.id',
        poolsFile: '',
        themesFile: '',
        clientDir: null,
        databasePath,
        auth: NO_AUTH,
        adminEmails: [],
      },
      pools: POOLS,
      themes: THEMES,
      now: () => clock.now,
      rng: () => 0.5,
    });
    await app.listen();
    url = `http://127.0.0.1:${(app.fastify.server.address() as AddressInfo).port}`;
    host = await connect();
    const created = (await host.emit('room:create', { name: 'Rani' })) as JoinAck & { ok: true };
    code = created.code;
    host.id = created.playerId;
    guest = await join('Bimo');
  }

  beforeEach(async () => {
    clock.now = T0;
    await boot();
  });

  afterEach(async () => {
    for (const socket of sockets) socket.disconnect();
    sockets.length = 0;
    await app.close();
  });

  async function connect(): Promise<Client> {
    const socket = io(url, { path: `${BASE}socket.io`, transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    const views: ClientView[] = [];
    const waiting: { pred: (view: ClientView) => boolean; resolve: (view: ClientView) => void }[] =
      [];
    socket.on('view', (view: ClientView) => {
      views.push(view);
      for (const waiter of waiting.splice(0))
        if (waiter.pred(view)) waiter.resolve(view);
        else waiting.push(waiter);
    });
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return {
      id: '',
      views,
      emit: (name, payload) =>
        new Promise((resolve) => socket.emit(name, payload, (ack: Ack | JoinAck) => resolve(ack))),
      viewWhere(pred) {
        const latest = views.at(-1);
        if (latest !== undefined && pred(latest)) return Promise.resolve(latest);
        return new Promise((resolve) => waiting.push({ pred, resolve }));
      },
      disconnect: () => socket.disconnect(),
    };
  }

  async function join(name: string): Promise<Client> {
    const client = await connect();
    const ack = (await client.emit('room:join', { code, name })) as JoinAck;
    if (!ack.ok) throw new Error(`join refused: ${ack.reason}`);
    client.id = ack.playerId;
    return client;
  }

  function settings(patch: Partial<SessionSettings> = {}): { settings: SessionSettings } {
    const rounds = patch.roundCount ?? 2;
    return {
      settings: {
        ...defaultSettings(),
        roundCount: rounds,
        rounds: defaultSettings().rounds.slice(0, rounds),
        autoAdvance: true,
        ...patch,
      },
    };
  }

  /** Lets what is already on its way arrive; the game clock does not move. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

  const state = () => app.rooms.get(code)!;

  /** Plays the round on the table until the host ends it; returns when its result shows. */
  async function playRound(): Promise<void> {
    clock.now += INTRO_MS;
    app.tick();
    await host.viewWhere((v) => v.phase === 'playing');
    clock.now += TICK_MS;
    expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
    await host.viewWhere((v) => v.phase === 'round-result');
  }

  /** A room with "Lanjut otomatis" on whose first round has just ended. */
  async function atResult(patch: Partial<SessionSettings> = {}): Promise<number> {
    expect(await host.emit('host:settings', settings(patch))).toEqual({ ok: true });
    clock.now += CROWD_BROADCAST_MS;
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    await playRound();
    return clock.now + AUTO_ADVANCE_MS;
  }

  it('shows everyone the countdown when the round ends', async () => {
    const deadline = await atResult();
    for (const client of [host, guest]) {
      const view = await client.viewWhere((v) => v.phase === 'round-result');
      expect(view.advance).toEqual({ at: deadline, refused: null });
      expect(view.settings.autoAdvance).toBe(true);
    }
  });

  it('starts the next round by itself at the deadline: a new pair, and the intro for everyone', async () => {
    const deadline = await atResult();
    const first = state().history[0]!.pair;
    clock.now = deadline - TICK_MS;
    app.tick();
    await settle();
    expect(state().phase).toBe('round-result');
    clock.now = deadline;
    app.tick();
    for (const client of [host, guest]) {
      const view = await client.viewWhere((v) => v.phase === 'intro');
      expect(view.round!.index).toBe(1);
      expect(view.round!.pair).not.toEqual(first);
      expect(view.advance).toBeNull();
    }
    expect(state().round!.participants).toEqual([host.id, guest.id]);
    expect(state().usedPairs).toHaveLength(2);
  });

  it('leaves the session as it was without the setting', async () => {
    await atResult({ autoAdvance: false });
    expect(state().advance).toBeNull();
    clock.now += 10 * AUTO_ADVANCE_MS;
    app.tick();
    await settle();
    expect(state().phase).toBe('round-result');
  });

  it('shows the final result by itself after the last round, and stays there', async () => {
    const deadline = await atResult({ roundCount: 1 });
    clock.now = deadline;
    app.tick();
    for (const client of [host, guest])
      expect((await client.viewWhere((v) => v.phase === 'final')).advance).toBeNull();
    clock.now += 10 * AUTO_ADVANCE_MS;
    app.tick();
    await settle();
    expect(state().phase).toBe('final');
  });

  it('plays a whole session without the host pressing anything after Mulai', async () => {
    let deadline = await atResult();
    clock.now = deadline;
    app.tick();
    await host.viewWhere((v) => v.phase === 'intro' && v.round!.index === 1);
    await playRound();
    deadline = clock.now + AUTO_ADVANCE_MS;
    expect(state().advance).toEqual({ at: deadline, refused: null });
    clock.now = deadline;
    app.tick();
    const final = await guest.viewWhere((v) => v.phase === 'final');
    expect(final.outcomes.map((outcome) => outcome.index)).toEqual([0, 1]);
  });

  it('starts once when the host presses the button in the tick of the deadline', async () => {
    const deadline = await atResult({ roundCount: 3 });
    clock.now = deadline;
    expect(await host.emit('host:next', {})).toEqual({ ok: true });
    const started = state();
    expect(started).toMatchObject({ phase: 'intro', advance: null });
    expect(started.round!.index).toBe(1);
    app.tick();
    app.tick();
    await settle();
    expect(state()).toBe(started);
    expect(state().usedPairs).toHaveLength(2);
    expect(state().history).toHaveLength(1);
  });

  it('refuses the button pressed just after the countdown got there, and starts nothing twice', async () => {
    const deadline = await atResult({ roundCount: 3 });
    clock.now = deadline;
    app.tick();
    const started = state();
    expect(started.round!.index).toBe(1);
    expect(await host.emit('host:next', {})).toEqual({ ok: false, reason: 'wrong-phase' });
    expect(state()).toBe(started);
  });

  it('still obeys the buttons before the deadline', async () => {
    await atResult();
    clock.now += TICK_MS;
    expect(await host.emit('host:next', {})).toEqual({ ok: true });
    expect((await guest.viewWhere((v) => v.phase === 'intro')).round!.index).toBe(1);
    await playRound();
    clock.now += TICK_MS;
    expect(await host.emit('host:next', {})).toEqual({ ok: true });
    expect((await guest.viewWhere((v) => v.phase === 'final')).advance).toBeNull();
  });

  it('ends the session at once on Akhiri sesi, countdown or not', async () => {
    await atResult();
    expect(await host.emit('host:finish', {})).toEqual({ ok: true });
    expect(state()).toMatchObject({ phase: 'final', advance: null });
  });

  it('advances while the host is disconnected', async () => {
    const deadline = await atResult();
    host.disconnect();
    await settle();
    expect(state().players[0]!.disconnectedAt).not.toBeNull();
    clock.now = deadline - TICK_MS;
    app.tick();
    expect(state().phase).toBe('round-result');
    clock.now = deadline;
    app.tick();
    const view = await guest.viewWhere((v) => v.phase === 'intro');
    expect(view.round!.index).toBe(1);
    expect(state().round!.participants).toEqual([guest.id]);
  });

  it('advances under a host who left for good and was replaced', async () => {
    await atResult();
    host.disconnect();
    await settle();
    clock.now += GRACE_MS + AUTO_ADVANCE_MS;
    app.tick();
    const view = await guest.viewWhere((v) => v.phase === 'intro');
    expect(view.you.isHost).toBe(true);
  });

  it('lets only the host pause, holds while paused, and resumes with the full time', async () => {
    const deadline = await atResult();
    expect(await guest.emit('host:advance', { paused: true })).toEqual({
      ok: false,
      reason: 'not-host',
    });
    expect(await host.emit('host:advance', { paused: 'ya' })).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    clock.now += 5_000;
    expect(await host.emit('host:advance', { paused: true })).toEqual({ ok: true });
    expect((await guest.viewWhere((v) => v.advance?.at === null)).advance).toEqual({
      at: null,
      refused: null,
    });
    clock.now = deadline + 60_000;
    app.tick();
    await settle();
    expect(state().phase).toBe('round-result');
    expect(await guest.emit('host:advance', { paused: false })).toEqual({
      ok: false,
      reason: 'not-host',
    });
    expect(await host.emit('host:advance', { paused: false })).toEqual({ ok: true });
    const resumedAt = clock.now + AUTO_ADVANCE_MS;
    expect((await guest.viewWhere((v) => v.advance?.at != null)).advance!.at).toBe(resumedAt);
    clock.now = resumedAt - TICK_MS;
    app.tick();
    expect(state().phase).toBe('round-result');
    clock.now = resumedAt;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'intro');
  });

  it('refuses the pause where there is no countdown', async () => {
    expect(await host.emit('host:advance', { paused: true })).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    await atResult({ autoAdvance: false });
    expect(await host.emit('host:advance', { paused: true })).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
  });

  it('pauses with the reason when nobody is left to play, and does not try again', async () => {
    const deadline = await atResult();
    for (const client of [host, guest]) {
      clock.now += TICK_MS;
      expect(await client.emit('player:watch', { targetId: client.id, watching: true })).toEqual({
        ok: true,
      });
    }
    // The host's own change started the countdown afresh; the guest's did not.
    const restarted = state().advance!.at!;
    expect(restarted).toBe(deadline + TICK_MS);
    clock.now = restarted;
    app.tick();
    const view = await host.viewWhere((v) => v.advance?.refused != null);
    expect(view.phase).toBe('round-result');
    expect(view.advance).toEqual({ at: null, refused: 'no-players' });
    expect(view.startBlocked).toBe('no-players');
    const held = state();
    for (let tick = 0; tick < 5; tick += 1) {
      clock.now += TICK_MS;
      app.tick();
    }
    expect(state()).toBe(held);

    clock.now += TICK_MS;
    expect(await host.emit('player:watch', { targetId: guest.id, watching: false })).toEqual({
      ok: true,
    });
    expect(state().advance).toEqual({ at: null, refused: 'no-players' });
    expect(await host.emit('host:advance', { paused: false })).toEqual({ ok: true });
    clock.now += AUTO_ADVANCE_MS;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'intro');
  });

  it('pauses with the reason when a team has nobody to play', async () => {
    const third = await join('Citra');
    expect(await host.emit('host:settings', settings({ mode: 'tim-lawan-tim' }))).toEqual({
      ok: true,
    });
    const teams = [
      [host, 'a'],
      [guest, 'b'],
      [third, 'b'],
    ] as const;
    for (const [client, team] of teams)
      expect(await host.emit('team:set', { targetId: client.id, team })).toEqual({ ok: true });
    clock.now += CROWD_BROADCAST_MS;
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    await playRound();
    clock.now += TICK_MS;
    expect(await host.emit('team:set', { targetId: host.id, team: 'b' })).toEqual({ ok: true });
    clock.now += AUTO_ADVANCE_MS;
    app.tick();
    const view = await host.viewWhere((v) => v.advance?.refused != null);
    expect(view.advance).toEqual({ at: null, refused: 'team-empty' });
    expect(view.phase).toBe('round-result');
  });

  it('pauses with the reason when the theme of the session is gone', async () => {
    const deadline = await atResult();
    // A theme the session holds but the server no longer offers, as after its owner deleted it.
    app.rooms.update(code, (s) => ({
      ...s,
      settings: { ...s.settings, theme: 'pengguna:hilang' },
    }));
    clock.now = deadline;
    app.tick();
    const view = await host.viewWhere((v) => v.advance?.refused != null);
    expect(view.advance).toEqual({ at: null, refused: 'theme-unavailable' });
    expect(await host.emit('host:next', {})).toEqual({ ok: false, reason: 'theme-unavailable' });
  });

  it('starts the countdown afresh whenever the host arranges the next round', async () => {
    const deadline = await atResult({ roundCount: 3 });
    const arrange = async (name: string, payload: unknown, by: Client = host): Promise<void> => {
      clock.now += 3_000;
      expect(await by.emit(name, payload)).toEqual({ ok: true });
    };
    await arrange('host:settings', settings({ roundCount: 3, hints: false }));
    expect(state().advance!.at).toBe(deadline + 3_000);
    await arrange('player:watch', { targetId: guest.id, watching: true });
    expect(state().advance!.at).toBe(deadline + 6_000);
    await arrange('player:watch', { targetId: guest.id, watching: false }, guest);
    expect(state().advance!.at).toBe(deadline + 6_000);
    await arrange('host:presenter', { on: true, targetId: guest.id });
    expect(state().advance!.at).toBe(deadline + 12_000);
    await arrange('host:presenter', { on: false, targetId: guest.id });
    expect(state().advance!.at).toBe(deadline + 15_000);
    const view = await guest.viewWhere((v) => v.advance?.at === deadline + 15_000);
    expect(view.phase).toBe('round-result');
    clock.now = deadline + 15_000 - TICK_MS;
    app.tick();
    expect(state().phase).toBe('round-result');
    clock.now += TICK_MS;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'intro');
  });

  it('starts the countdown when the setting is turned on at a result, and drops it when turned off', async () => {
    await atResult({ autoAdvance: false });
    clock.now += 7_000;
    expect(await host.emit('host:settings', settings())).toEqual({ ok: true });
    const at = clock.now + AUTO_ADVANCE_MS;
    expect((await guest.viewWhere((v) => v.advance !== null)).advance).toEqual({
      at,
      refused: null,
    });
    clock.now += 1_000;
    expect(await host.emit('host:settings', settings({ autoAdvance: false }))).toEqual({
      ok: true,
    });
    expect((await guest.viewWhere((v) => v.advance === null)).settings.autoAdvance).toBe(false);
    clock.now = at + AUTO_ADVANCE_MS;
    app.tick();
    await settle();
    expect(state().phase).toBe('round-result');
  });

  it('keeps a paused countdown paused while the host arranges', async () => {
    await atResult();
    expect(await host.emit('host:advance', { paused: true })).toEqual({ ok: true });
    clock.now += TICK_MS;
    expect(await host.emit('host:settings', settings({ hints: false }))).toEqual({ ok: true });
    expect(state().advance).toEqual({ at: null, refused: null });
  });

  it('never moves on from the final result or the lobby', async () => {
    const deadline = await atResult({ roundCount: 1 });
    clock.now = deadline;
    app.tick();
    await host.viewWhere((v) => v.phase === 'final');
    clock.now += TICK_MS;
    expect(await host.emit('host:again', {})).toEqual({ ok: true });
    clock.now += 10 * AUTO_ADVANCE_MS;
    app.tick();
    await settle();
    expect(state()).toMatchObject({ phase: 'lobby', advance: null });
  });

  it('records an automatic session in the history as a manual one', async () => {
    await app.close();
    sockets.length = 0;
    await boot(':memory:');
    let deadline = await atResult();
    clock.now = deadline;
    app.tick();
    await host.viewWhere((v) => v.phase === 'intro' && v.round!.index === 1);
    await playRound();
    deadline = clock.now + AUTO_ADVANCE_MS;
    clock.now = deadline;
    app.tick();
    await host.viewWhere((v) => v.phase === 'final');
    const db = app.storage!;
    const rounds = db.prepare('SELECT round_index FROM game_rounds ORDER BY round_index').all();
    expect(rounds).toEqual([{ round_index: 0 }, { round_index: 1 }]);
    const sessions = db
      .prepare('SELECT round_count, ended_at, final_result FROM game_sessions')
      .all() as { round_count: number; ended_at: number | null; final_result: string | null }[];
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ round_count: 2, ended_at: deadline });
    expect(sessions[0]!.final_result).not.toBeNull();
  });

  it(
    'sends the automatic start to every member of a crowd at once',
    async () => {
      expect(await host.emit('host:settings', settings({ capacity: 50 }))).toEqual({ ok: true });
      const crowd = [host, guest];
      for (let i = 0; i < CROWD_MEMBERS_MIN + 3; i += 1) crowd.push(await join(`P${i + 1}`));
      clock.now += CROWD_BROADCAST_MS;
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      await playRound();
      const deadline = clock.now + AUTO_ADVANCE_MS;
      await Promise.all(crowd.map((client) => client.viewWhere((v) => v.advance !== null)));

      // The room was sent a moment before the deadline, so its gap has not run out.
      clock.now = deadline - TICK_MS;
      const last = crowd.at(-1)!;
      expect(await last.emit('player:watch', { targetId: last.id, watching: true })).toEqual({
        ok: true,
      });
      await settle();
      clock.now = deadline;
      app.tick();
      const intros = await Promise.all(
        crowd.map((client) => client.viewWhere((v) => v.phase === 'intro')),
      );
      expect(clock.now).toBe(deadline);
      expect(intros).toHaveLength(CROWD_MEMBERS_MIN + 5);
      for (const view of intros) expect(view.round!.index).toBe(1);
      expect(state().round!.participants).toHaveLength(CROWD_MEMBERS_MIN + 4);
    },
    CROWD_TIMEOUT_MS,
  );
});
