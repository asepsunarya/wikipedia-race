import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  JOURNEY_POSITIONS_MAX,
  MAX_STEPS_PER_ROUND,
  ROOM_IDLE_MS,
  ROOM_MAX_AGE_MS,
  WATCH_SCROLL,
  journeySchema,
} from '@wiki-sprint/shared';
import type {
  Ack,
  ClientView,
  JoinAck,
  Journey,
  JourneyAck,
  SessionSettings,
} from '@wiki-sprint/shared';
import { T0 } from '@wiki-sprint/shared/testkit';
import { Accounts } from './auth/accounts';
import { SESSION_COOKIE } from './auth/routes';
import { buildApp } from './app';
import { MAX_ROOMS } from './rooms/room-store';
import {
  JOURNEY_RATE_LIMIT,
  MAX_QUEUED_PACKETS,
  RATE_LIMIT_MESSAGES,
  SCROLL_RATE_LIMIT,
  RATE_LIMIT_WINDOW_MS,
  TICK_MS,
} from './transport/socket';
import { NO_AUTH } from './config';
import type { ServerConfig } from './config';
import { loadPools } from './pools/pools';
import { loadThemes } from './themes/themes';

const BASE = '/play/sprint-wiki/';
const POOLS = loadPools(
  fileURLToPath(new URL('../../../e2e/fixtures/pools.e2e.json', import.meta.url)),
);

const THEMES = loadThemes(
  fileURLToPath(new URL('../../../e2e/fixtures/themes.e2e.json', import.meta.url)),
);
const THEME = 'bawaan:uji-akhir';

type Client = {
  emit(name: string, payload: unknown): Promise<Ack | JoinAck | JourneyAck>;
  /** Sends without asking for an answer, as the reading position is sent. */
  send(name: string, payload: unknown): void;
  next(event: string): Promise<unknown>;
  nextView(): Promise<ClientView>;
  viewWhere(pred: (v: ClientView) => boolean): Promise<ClientView>;
  received(event: string): unknown[];
  disconnect(): void;
};

function lcgRng(): () => number {
  let seed = 4242;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

function settingsWith(timerSec: number | null, roundCount = 3): SessionSettings {
  return {
    mode: 'balapan',
    roundCount,
    perRound: false,
    rounds: Array.from({ length: roundCount }, () => ({
      difficulty: 'medium' as const,
      timerSec,
      pair: null,
      back: 'ikut' as const,
      find: 'boleh' as const,
      banned: [],
    })),
    turnSec: 20,
    teamPlay: 'serentak',
    theme: null,
    hints: true,
    capacity: 8,
    autoAdvance: false,
  };
}

describe('app', () => {
  const clock = { now: T0 };
  const clients: Client[] = [];
  const sockets: { disconnect(): void }[] = [];
  let logLines: string[];
  let app: Awaited<ReturnType<typeof buildApp>>;
  let ticking: ReturnType<typeof setInterval> | undefined;
  let url: string;
  let host: Client;
  let guest: Client;
  let stranger: Client;
  let code: string;
  let guestId: string;
  let guestSecret: string;

  function config(
    clientDir: string | null = null,
    overrides: Partial<ServerConfig> = {},
  ): ServerConfig {
    return {
      host: '127.0.0.1',
      port: 0,
      basePath: BASE,
      apiContact: 'https://booster.id',
      poolsFile: '',
      themesFile: '',
      clientDir,
      databasePath: null,
      auth: NO_AUTH,
      adminEmails: [],
      ...overrides,
    };
  }

  async function start(
    clientDir: string | null = null,
    overrides: Partial<ServerConfig> = {},
  ): Promise<void> {
    app = await buildApp({
      config: config(clientDir, overrides),
      pools: POOLS,
      themes: THEMES,
      now: () => clock.now,
      rng: lcgRng(),
      logger: {
        level: 'info',
        stream: { write: (line: string) => void logLines.push(line) },
      },
    });
    await app.listen();
    url = `http://127.0.0.1:${(app.fastify.server.address() as AddressInfo).port}`;
    // Like the server's own timer: the tick sends what a burst of messages left owed. It runs in
    // real time; the game's clock is still the injected one, so it only moves when a test moves it.
    stopTicking();
    ticking = setInterval(() => app.tick(), 20);
  }

  function stopTicking(): void {
    clearInterval(ticking);
    ticking = undefined;
  }

  async function connect(
    transport: 'websocket' | 'polling' = 'websocket',
    cookie?: string,
  ): Promise<Client> {
    const socket = io(url, {
      path: `${BASE}socket.io`,
      transports: [transport],
      forceNew: true,
      extraHeaders: cookie === undefined ? {} : { cookie },
    });
    sockets.push(socket);
    const buffered = new Map<string, unknown[]>();
    const waiting = new Map<string, ((value: unknown) => void)[]>();
    socket.onAny((event: string, payload: unknown) => {
      const waiter = waiting.get(event)?.shift();
      if (waiter !== undefined) waiter(payload);
      else buffered.set(event, [...(buffered.get(event) ?? []), payload]);
    });
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    const next = (event: string): Promise<unknown> => {
      const queue = buffered.get(event) ?? [];
      if (queue.length > 0) return Promise.resolve(queue.shift());
      return new Promise((resolve) => {
        waiting.set(event, [...(waiting.get(event) ?? []), resolve]);
      });
    };
    const nextView = (): Promise<ClientView> => next('view') as Promise<ClientView>;
    const client: Client = {
      emit: (name, payload) =>
        new Promise((resolve) =>
          socket.emit(name, payload, (ack: Ack | JoinAck | JourneyAck) => resolve(ack)),
        ),
      send: (name, payload) => void socket.emit(name, payload),
      next,
      nextView,
      async viewWhere(pred) {
        for (;;) {
          const view = await nextView();
          if (pred(view)) return view;
        }
      },
      received: (event) => buffered.get(event) ?? [],
      disconnect: () => socket.disconnect(),
    };
    clients.push(client);
    return client;
  }

  beforeEach(async () => {
    clock.now = T0;
    logLines = [];
    await start();
    [host, guest, stranger] = [await connect(), await connect(), await connect()];
    const created = (await host.emit('room:create', { name: 'Rani' })) as JoinAck & { ok: true };
    code = created.code;
    const joined = (await guest.emit('room:join', { code, name: 'Bimo' })) as JoinAck & {
      ok: true;
    };
    guestId = joined.playerId;
    guestSecret = joined.secret;
    await host.viewWhere((v) => v.players.length === 2);
  });

  afterEach(async () => {
    stopTicking();
    for (const socket of sockets) socket.disconnect();
    sockets.length = 0;
    clients.length = 0;
    await app.close();
  });

  it('serves health under the base path', async () => {
    const res = await app.fastify.inject({ method: 'GET', url: '/play/sprint-wiki/health' });
    expect([res.statusCode, res.json()]).toEqual([200, { ok: true }]);
  });

  it('writes no per-request log lines, so addresses and room codes stay out of the log', async () => {
    await app.fastify.inject({ method: 'GET', url: `${BASE}health?room=${code}` });
    const log = logLines.join('');
    expect(log).not.toContain('incoming request');
    expect(log).not.toContain('request completed');
    expect(log).not.toContain('remoteAddress');
  });

  it('greets a new connection with the API contact and the themes on offer, without their pairs', async () => {
    expect(await (await connect()).next('hello')).toEqual({
      apiContact: 'https://booster.id',
      themes: [
        {
          id: THEME,
          name: 'Huruf Akhir',
          description: 'Tema uji: Beta, Gama, Epsilon, dan Zeta.',
          articleCount: 4,
          fallbacks: { easy: 'medium', hard: 'medium', professional: 'medium' },
        },
        {
          id: 'bawaan:uji-awal',
          name: 'Huruf Awal',
          description: 'Tema uji: Alfa dan Delta.',
          articleCount: 2,
          fallbacks: { easy: 'hard', medium: 'hard', professional: 'hard' },
        },
      ],
    });
  });

  it('create → join → both receive the lobby', async () => {
    const [host2, guest2] = [await connect(), await connect()];
    const created = (await host2.emit('room:create', { name: 'Rani' })) as JoinAck & { ok: true };
    expect(created).toMatchObject({ ok: true, code: expect.stringMatching(/^[A-Z2-9]{4}$/) });
    expect(
      await guest2.emit('room:join', { code: created.code.toLowerCase(), name: 'Bimo' }),
    ).toMatchObject({ ok: true });
    const view = await host2.viewWhere((v) => v.players.length === 2);
    expect(view.players.map((p) => p.name)).toEqual(['Rani', 'Bimo']);
    expect(JSON.stringify(view)).not.toContain(created.secret);
    expect((await guest2.viewWhere((v) => v.players.length === 2)).you.isHost).toBe(false);
  });

  it('rejects malformed and unauthorised messages', async () => {
    expect(await host.emit('room:join', { code: '??', name: '' })).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    expect(await host.emit('host:start', undefined)).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    expect(await stranger.emit('host:start', {})).toEqual({ ok: false, reason: 'not-in-room' });
    expect(await guest.emit('host:start', {})).toEqual({ ok: false, reason: 'not-host' });
    expect(await stranger.emit('room:join', { code: 'ZZZZ', name: 'X' })).toEqual({
      ok: false,
      reason: 'room-not-found',
    });
  });

  it('tells a guest who tries to start or move on that only the host may, whatever the phase', async () => {
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    expect(await guest.emit('host:start', {})).toEqual({ ok: false, reason: 'not-host' });
    expect(await guest.emit('host:next', {})).toEqual({ ok: false, reason: 'not-host' });
  });

  /** Lets the sockets deliver what is on its way; the game clock does not move. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

  it('answers a lone message with a view at once, without waiting for a tick', async () => {
    stopTicking();
    clock.now += TICK_MS;
    expect(await guest.emit('player:watch', { targetId: guestId, watching: true })).toEqual({
      ok: true,
    });
    expect((await host.viewWhere((v) => v.players[1]!.watching)).players[1]!.watching).toBe(true);
  });

  it('sends a burst of messages as at most two views: one at once, the rest with the next tick', async () => {
    await settle();
    stopTicking();
    clock.now += TICK_MS;
    const before = [host, guest].map((c) => c.received('view').length);
    for (let toggle = 1; toggle <= 9; toggle++)
      expect(
        await guest.emit('player:watch', { targetId: guestId, watching: toggle % 2 === 1 }),
      ).toEqual({ ok: true });
    await settle();
    const counted = () => [host, guest].map((c, i) => c.received('view').length - before[i]!);
    for (const views of counted()) expect(views).toBeLessThanOrEqual(1);
    app.tick();
    await settle();
    for (const views of counted()) expect(views).toBeLessThanOrEqual(2);
    for (const client of [host, guest]) {
      const views = client.received('view') as ClientView[];
      expect(views.at(-1)!.players[1]!.watching).toBe(true);
    }
  });

  it('closes a connection that sends without reading once its queue passes the cap', async () => {
    // A raw long-polling client that posts messages and never polls: every ack waits in its queue.
    const endpoint = `${url}${BASE}socket.io/?EIO=4&transport=polling`;
    const open = await (await fetch(endpoint)).text();
    const sid = (JSON.parse(open.slice(1)) as { sid: string }).sid;
    const post = (body: string) => fetch(`${endpoint}&sid=${sid}`, { method: 'POST', body });
    expect((await post('40')).status).toBe(200);
    const messages = Array.from(
      { length: MAX_QUEUED_PACKETS + 10 },
      (_, id) => `42${id}["player:watch",{"targetId":"x","watching":true}]`,
    );
    expect((await post(messages.join('\x1e'))).status).toBe(200);
    await settle();
    expect((await fetch(`${endpoint}&sid=${sid}`)).status).toBe(400);

    clock.now += TICK_MS;
    expect(await guest.emit('player:watch', { targetId: guestId, watching: true })).toEqual({
      ok: true,
    });
    expect((await host.viewWhere((v) => v.players[1]!.watching)).players).toHaveLength(2);
  });

  it('keeps a client that reads through a burst of refused messages', async () => {
    const replies = await Promise.all(
      Array.from({ length: 3 * RATE_LIMIT_MESSAGES }, () =>
        guest.emit('player:watch', { targetId: guestId, watching: true }),
      ),
    );
    expect(replies.filter((r) => !r.ok && r.reason === 'rate-limited').length).toBeGreaterThan(0);
    clock.now += RATE_LIMIT_WINDOW_MS;
    expect(await guest.emit('player:watch', { targetId: guestId, watching: false })).toEqual({
      ok: true,
    });
    expect((await guest.viewWhere((v) => !v.players[1]!.watching)).you.id).toBe(guestId);
    expect(app.rooms.get(code)!.players[1]!.disconnectedAt).toBeNull();
  });

  it('keeps a polling client up to date through a burst', async () => {
    const polling = await connect('polling');
    expect(await polling.emit('room:join', { code, name: 'Sekar' })).toMatchObject({ ok: true });
    for (let toggle = 1; toggle <= 9; toggle++)
      await guest.emit('player:watch', { targetId: guestId, watching: toggle % 2 === 1 });
    expect(await host.emit('host:settings', { settings: settingsWith(null, 7) })).toEqual({
      ok: true,
    });
    const last = await polling.viewWhere((v) => v.settings.roundCount === 7);
    expect(last.players.map((p) => [p.name, p.watching])).toEqual([
      ['Rani', false],
      ['Bimo', true],
      ['Sekar', false],
    ]);
  });

  it('plays a Balapan round over the wire without leaking positions', async () => {
    await host.emit('host:start', {});
    const intro = await guest.viewWhere((v) => v.phase === 'intro');
    clock.now += 5_000;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'playing');
    expect(await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 })).toEqual({
      ok: true,
    });
    const seen = await host.viewWhere((v) => v.round?.board.some((r) => r.steps === 1) ?? false);
    expect(JSON.stringify(seen.round!.board)).not.toContain('Beta');
    clock.now += intro.round!.timerSec * 1000;
    app.tick();
    expect((await host.viewWhere((v) => v.phase === 'round-result')).outcomes[0]!.endedBy).toBe(
      'timeout',
    );
  });

  async function startPlaying(): Promise<void> {
    await host.emit('host:start', {});
    await guest.viewWhere((v) => v.phase === 'intro');
    clock.now += 5_000;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'playing');
  }

  const guestRoute = (): string[] => app.rooms.get(code)!.round!.travelers[guestId]!.route;

  it('refuses a move whose title is not well-formed Unicode', async () => {
    await startPlaying();
    expect(
      await guest.emit('move', { via: 'link', toTitle: 'A\uD800', round: 0, step: 0 }),
    ).toEqual({ ok: false, reason: 'invalid-message' });
    expect(guestRoute()).toEqual(['Alfa']);
  });

  it('refuses a move past the step limit over the wire and keeps the route', async () => {
    await startPlaying();
    const route = Array.from({ length: MAX_STEPS_PER_ROUND + 1 }, (_, i) =>
      i % 2 ? 'Beta' : 'Alfa',
    );
    app.rooms.update(code, (s) => ({
      ...s,
      round: {
        ...s.round!,
        travelers: {
          ...s.round!.travelers,
          [guestId]: { route, trail: ['Alfa'], arrivedAt: null },
        },
      },
    }));
    expect(
      await guest.emit('move', {
        via: 'link',
        toTitle: 'Gama',
        round: 0,
        step: MAX_STEPS_PER_ROUND,
      }),
    ).toEqual({ ok: false, reason: 'step-limit' });
    expect(guestRoute()).toEqual(route);
  });

  it('a link move sent twice with the same step counts once', async () => {
    await startPlaying();
    const move = { via: 'link', toTitle: 'Beta', round: 0, step: 0 };
    expect(await guest.emit('move', move)).toEqual({ ok: true });
    expect(await guest.emit('move', move)).toEqual({ ok: false, reason: 'stale-move' });
    expect(guestRoute()).toEqual(['Alfa', 'Beta']);
  });

  it('records a hint once per round and tells the room only that it was taken', async () => {
    await startPlaying();
    const at = { round: 0, step: 0 };
    expect(await guest.emit('hint:request', at)).toEqual({ ok: true });
    const seen = await host.viewWhere((v) => v.round?.board.some((r) => r.hinted) ?? false);
    expect(seen.round!.board.map((r) => [r.playerId === guestId, r.hinted])).toEqual([
      [false, false],
      [true, true],
    ]);
    expect(await guest.emit('hint:request', at)).toEqual({ ok: false, reason: 'hint-used' });
    expect(await host.emit('hint:request', at)).toEqual({ ok: true });
    expect(app.rooms.get(code)!.round!.hinted).toHaveLength(2);
  });

  it('refuses a hint for another step or round as stale, and uses nothing up', async () => {
    await startPlaying();
    await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 });
    for (const late of [
      { round: 0, step: 0 },
      { round: 1, step: 1 },
    ])
      expect(await guest.emit('hint:request', late)).toEqual({ ok: false, reason: 'stale-move' });
    expect(await guest.emit('hint:request', { round: 0 })).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    expect(app.rooms.get(code)!.round!.hinted).toEqual([]);
    expect(await guest.emit('hint:request', { round: 0, step: 1 })).toEqual({ ok: true });
  });

  it('refuses a hint when the host turned hints off, and outside a round', async () => {
    expect(await guest.emit('hint:request', { round: 0, step: 0 })).toEqual({
      ok: false,
      reason: 'stale-move',
    });
    await host.emit('host:settings', { settings: { ...settingsWith(null), hints: false } });
    await startPlaying();
    expect(app.rooms.get(code)!.settings.hints).toBe(false);
    expect(await guest.emit('hint:request', { round: 0, step: 0 })).toEqual({
      ok: false,
      reason: 'hint-disabled',
    });
    expect(await stranger.emit('hint:request', { round: 0, step: 0 })).toEqual({
      ok: false,
      reason: 'not-in-room',
    });
    expect(app.rooms.get(code)!.round!.hinted).toEqual([]);
  });

  it('the hint costs its taker 150 in the round result everyone gets', async () => {
    await host.emit('host:start', {});
    const intro = await guest.viewWhere((v) => v.phase === 'intro');
    clock.now += 5_000;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'playing');
    const target = intro.round!.pair.target;
    expect(await guest.emit('hint:request', { round: 0, step: 0 })).toEqual({ ok: true });
    clock.now += 60_000;
    for (const client of [guest, host])
      await client.emit('move', { via: 'link', toTitle: target, round: 0, step: 0 });
    const result = await host.viewWhere((v) => v.phase === 'round-result');
    const outcome = result.outcomes[0]!;
    const hostId = result.you.id;
    expect(outcome.hinted).toEqual([guestId]);
    expect(outcome.scores[guestId]).toEqual({
      steps: 500,
      time: 330,
      penalty: 150,
      total: 680,
      tookMs: 60_000,
    });
    expect(outcome.scores[hostId]).toMatchObject({ penalty: 0, total: 830 });
    expect(outcome.points).toEqual({ [guestId]: 680, [hostId]: 830 });
    expect(result.session).toMatchObject({
      standings: [
        { playerId: hostId, points: 830, rank: 1 },
        { playerId: guestId, points: 680, rank: 2 },
      ],
    });
  });

  it('answers the next move with room-not-found once the room was swept mid-round', async () => {
    await startPlaying();
    clock.now += ROOM_MAX_AGE_MS;
    app.sweep();
    expect(app.rooms.get(code)).toBeUndefined();
    expect(await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 })).toEqual({
      ok: false,
      reason: 'room-not-found',
    });
  });

  it('a second Back with the old step pops the trail once', async () => {
    await startPlaying();
    await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 });
    await guest.emit('move', { via: 'link', toTitle: 'Alfa', round: 0, step: 1 });
    const back = { via: 'back', round: 0, step: 2 };
    expect(await guest.emit('move', back)).toEqual({ ok: true });
    expect(await guest.emit('move', back)).toEqual({ ok: false, reason: 'stale-move' });
    const traveler = app.rooms.get(code)!.round!.travelers[guestId]!;
    expect(traveler.trail).toEqual(['Alfa', 'Beta']);
    expect(traveler.route).toEqual(['Alfa', 'Beta', 'Alfa', 'Beta']);
  });

  it('a move for the previous round changes nothing in the next one', async () => {
    await startPlaying();
    await host.emit('host:endRound', {});
    await host.viewWhere((v) => v.phase === 'round-result');
    await host.emit('host:next', {});
    clock.now += 5_000;
    app.tick();
    await guest.viewWhere((v) => v.phase === 'playing' && v.round?.index === 1);
    const before = app.rooms.get(code)!;
    expect(await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 })).toEqual({
      ok: false,
      reason: 'stale-move',
    });
    expect(app.rooms.get(code)).toBe(before);
  });

  it('plays an Estafet round: the step is the team step, and suggestions are wired', async () => {
    expect(
      await host.emit('host:settings', {
        settings: { ...settingsWith(null), mode: 'estafet' },
      }),
    ).toEqual({ ok: true });
    await startPlaying();
    const relay = app.rooms.get(code)!.round!.relay!;
    const [turnId, otherId] = relay.turnOrder as [string, string];
    const byId = new Map([
      [guestId, guest],
      [turnId === guestId ? otherId : turnId, host],
    ]);
    const [holder, other] = [byId.get(turnId)!, byId.get(otherId)!];
    const first = { via: 'link', toTitle: 'Beta', round: 0, step: 0 };
    expect(await other.emit('move', first)).toEqual({ ok: false, reason: 'not-your-turn' });
    expect(await other.emit('relay:suggest', { title: 'Gama' })).toEqual({ ok: true });
    expect(await holder.emit('relay:suggest', { title: 'Gama' })).toEqual({
      ok: false,
      reason: 'own-turn',
    });
    expect(await holder.emit('relay:suggest', { title: '' })).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    expect(await stranger.emit('relay:suggest', { title: 'Gama' })).toEqual({
      ok: false,
      reason: 'not-in-room',
    });
    const seen = await holder.viewWhere((v) => v.round?.relay?.suggestions.length === 1);
    expect(seen.round!.relay!.suggestions).toEqual([{ playerId: otherId, title: 'Gama' }]);
    expect(await holder.emit('move', first)).toEqual({ ok: true });
    for (const client of [holder, other])
      expect(await client.emit('move', first)).toEqual({ ok: false, reason: 'stale-move' });
    expect(app.rooms.get(code)!.round!.relay).toMatchObject({
      traveler: { route: ['Alfa', 'Beta'] },
      suggestions: {},
    });
    expect(await other.emit('move', { ...first, step: 1 })).toEqual({ ok: true });
  });

  it('validates how the teams play like any other setting, and defaults it when missing', async () => {
    const relay = { ...settingsWith(null), mode: 'tim-lawan-tim', teamPlay: 'estafet' };
    for (const teamPlay of ['relay', '', null, 3])
      expect(await host.emit('host:settings', { settings: { ...relay, teamPlay } })).toEqual({
        ok: false,
        reason: 'invalid-message',
      });
    expect(app.rooms.get(code)!.settings.teamPlay).toBe('serentak');
    expect(await host.emit('host:settings', { settings: relay })).toEqual({ ok: true });
    expect(app.rooms.get(code)!.settings.teamPlay).toBe('estafet');
    expect(await guest.emit('host:settings', { settings: relay })).toEqual({
      ok: false,
      reason: 'not-host',
    });
    // A client from before the setting existed sends no such field.
    const older: Record<string, unknown> = { ...relay };
    delete older.teamPlay;
    expect(await host.emit('host:settings', { settings: older })).toEqual({ ok: true });
    expect(app.rooms.get(code)!.settings).toMatchObject({
      mode: 'tim-lawan-tim',
      teamPlay: 'serentak',
    });
    expect(await host.emit('host:settings', { settings: { ...relay, mode: 'balapan' } })).toEqual({
      ok: true,
    });
    expect(app.rooms.get(code)!.settings).toMatchObject({ mode: 'balapan', teamPlay: 'serentak' });
  });

  it('plays a team relay round: each team moves only itself and never learns the rival article', async () => {
    const rival = await connect();
    const joined = (await rival.emit('room:join', { code, name: 'Sari' })) as JoinAck & {
      ok: true;
    };
    const rivalId = joined.playerId;
    const hostId = app.rooms.get(code)!.hostId;
    expect(
      await host.emit('host:settings', {
        settings: { ...settingsWith(null), mode: 'tim-lawan-tim', teamPlay: 'estafet' },
      }),
    ).toEqual({ ok: true });
    for (const [targetId, team] of [
      [hostId, 'a'],
      [guestId, 'a'],
      [rivalId, 'b'],
    ])
      expect(await host.emit('team:set', { targetId, team })).toEqual({ ok: true });
    await host.emit('host:start', {});
    const intro = await rival.viewWhere((v) => v.phase === 'intro');
    const target = intro.round!.pair.target;
    clock.now += 5_000;
    app.tick();
    await rival.viewWhere((v) => v.phase === 'playing');

    const relays = () => app.rooms.get(code)!.round!.teamRelays!;
    const [turnId, otherId] = relays().a.turnOrder as [string, string];
    const byId = new Map([
      [guestId, guest],
      [hostId, host],
    ]);
    const [holder, other] = [byId.get(turnId)!, byId.get(otherId)!];
    const first = { via: 'link', toTitle: 'Beta', round: 0, step: 0 };

    expect(await other.emit('move', first)).toEqual({ ok: false, reason: 'not-your-turn' });
    expect(await other.emit('relay:suggest', { title: 'Gama' })).toEqual({ ok: true });
    expect(await holder.emit('relay:suggest', { title: 'Gama' })).toEqual({
      ok: false,
      reason: 'own-turn',
    });
    // The lone member of team B always holds its turn; her suggestion is refused as her own turn
    // and never lands in team A's list.
    expect(await rival.emit('relay:suggest', { title: 'Omega' })).toEqual({
      ok: false,
      reason: 'own-turn',
    });
    expect(relays().a.suggestions).toEqual({ [otherId]: 'Gama' });
    expect(relays().b.suggestions).toEqual({});

    expect(await holder.emit('move', first)).toEqual({ ok: true });
    expect(relays().a.traveler.route).toEqual(['Alfa', 'Beta']);
    expect(relays().b.traveler.route).toEqual(['Alfa']);
    // Team A stands at step 1. A rival who names that step is not current for her own team:
    // the answer is the same as for any stale move, and nothing moves.
    expect(await rival.emit('move', { via: 'link', toTitle: 'Delta', round: 0, step: 1 })).toEqual({
      ok: false,
      reason: 'stale-move',
    });
    expect(relays().a.traveler.route).toEqual(['Alfa', 'Beta']);
    expect(await rival.emit('move', { via: 'link', toTitle: 'Delta', round: 0, step: 0 })).toEqual({
      ok: true,
    });
    expect(relays().a.traveler.route).toEqual(['Alfa', 'Beta']);
    expect(relays().b.traveler.route).toEqual(['Alfa', 'Delta']);

    const seenByRival = await rival.viewWhere(
      (v) => v.round?.teamRelays?.[0]?.steps === 1 && v.round.relay?.steps === 1,
    );
    expect(seenByRival.round!.teamRelays).toEqual([
      { team: 'a', steps: 1, arrived: false, stage: null },
      { team: 'b', steps: 1, arrived: false, stage: null },
    ]);
    expect(seenByRival.round!.relay).toMatchObject({ current: 'Delta', turnOrder: [rivalId] });
    for (const view of [seenByRival, ...(rival.received('view') as ClientView[])]) {
      expect(JSON.stringify(view)).not.toContain('Beta');
      expect(JSON.stringify(view)).not.toContain('Gama');
    }
    const seenByHolder = await holder.viewWhere((v) => v.round?.teamRelays?.[1]?.steps === 1);
    expect(seenByHolder.round!.relay!.current).toBe('Beta');
    expect(JSON.stringify(seenByHolder)).not.toContain('Delta');

    expect(await rival.emit('move', { via: 'link', toTitle: target, round: 0, step: 1 })).toEqual({
      ok: true,
    });
    const result = await host.viewWhere((v) => v.phase === 'round-result');
    expect(result.outcomes[0]).toMatchObject({
      endedBy: 'complete',
      winner: 'b',
      teamRoutes: {
        a: { route: ['Alfa', 'Beta'], arrived: false },
        b: { route: ['Alfa', 'Delta', target], arrived: true },
      },
    });
    expect(result.session).toMatchObject({ wins: { a: 0, b: 1 }, winner: 'b' });
  });

  describe('the Back rule and the banned articles of a round', () => {
    function ruled(round: Partial<SessionSettings['rounds'][number]>): SessionSettings {
      const settings = settingsWith(null);
      return { ...settings, rounds: settings.rounds.map((r) => ({ ...r, ...round })) };
    }

    it('keeps both settings, in the normalised form, and shows the titles to the host only', async () => {
      const settings = ruled({ back: 'tidak', banned: [' zeta_', 'Gama#Sejarah'] });
      expect(await host.emit('host:settings', { settings })).toEqual({ ok: true });
      const kept = { back: 'tidak', backAllowed: false, bannedCount: 2 };
      const seen = (v: ClientView): boolean => v.settings.rounds[0]!.bannedCount === 2;
      expect((await host.viewWhere(seen)).settings.rounds[0]).toMatchObject({
        ...kept,
        banned: ['Zeta', 'Gama'],
      });
      expect((await guest.viewWhere(seen)).settings.rounds[0]).toMatchObject({
        ...kept,
        banned: [],
      });
      expect(app.rooms.get(code)!.settings.rounds[0]).toMatchObject({
        back: 'tidak',
        banned: ['Zeta', 'Gama'],
      });
    });

    it('refuses a fourth banned title, a title banned twice and an unknown Back rule', async () => {
      const refused = { ok: false, reason: 'invalid-message' };
      for (const round of [
        { banned: ['Alfa', 'Beta', 'Gama', 'Delta'] },
        { banned: ['Beta', 'beta'] },
        { banned: [''] },
        { back: 'kadang' },
      ])
        expect(await host.emit('host:settings', { settings: ruled(round as never) })).toEqual(
          refused,
        );
      expect(app.rooms.get(code)!.settings.rounds[0]).toMatchObject({ back: 'ikut', banned: [] });
    });

    it('tells the host why a ban on the start or target of a hand-picked pair is refused', async () => {
      const picked = { ...ruled({ banned: ['Delta'] }), perRound: true };
      picked.rounds[0] = { ...picked.rounds[0]!, pair: { start: 'Alfa', target: 'Delta' } };
      expect(await host.emit('host:settings', { settings: picked })).toEqual({
        ok: false,
        reason: 'banned-endpoint',
      });
      picked.rounds[0] = { ...picked.rounds[0]!, banned: ['Beta'] };
      expect(await host.emit('host:settings', { settings: picked })).toEqual({ ok: true });
    });

    it('refuses a move onto a banned article with the reason, and changes nothing', async () => {
      await host.emit('host:settings', { settings: ruled({ banned: ['Zeta'], back: 'tidak' }) });
      await host.emit('host:start', {});
      const intro = await guest.viewWhere((v) => v.phase === 'intro');
      expect(intro.round!.banned).toEqual(['Zeta']);
      clock.now += 5_000;
      app.tick();
      const playing = await host.viewWhere((v) => v.phase === 'playing');
      expect(playing.round).toMatchObject({ banned: ['Zeta'], backAllowed: false });
      const before = app.rooms.get(code);
      for (const toTitle of ['Zeta', 'zeta_#Isi'])
        expect(await guest.emit('move', { via: 'link', toTitle, round: 0, step: 0 })).toEqual({
          ok: false,
          reason: 'banned-article',
        });
      expect(app.rooms.get(code)).toBe(before);
      expect(guestRoute()).toHaveLength(1);
      expect(await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 })).toEqual(
        { ok: true },
      );
      expect(await guest.emit('move', { via: 'back', round: 0, step: 1 })).toEqual({
        ok: false,
        reason: 'back-disabled',
      });
    });

    it('draws a pair that neither starts nor ends at a banned article when it can', async () => {
      await host.emit('host:settings', { settings: ruled({ banned: ['Zeta', 'Epsilon'] }) });
      await host.emit('host:start', {});
      const round = (await host.viewWhere((v) => v.phase === 'intro')).round!;
      expect(round.pair).toEqual({ start: 'Alfa', target: 'Delta' });
      expect(round.banned).toEqual(['Zeta', 'Epsilon']);
    });

    it('drops a ban no draw can avoid for that round, and says which bans are in force', async () => {
      await host.emit('host:settings', { settings: ruled({ banned: ['Alfa', 'Beta'] }) });
      await host.emit('host:start', {});
      const round = (await guest.viewWhere((v) => v.phase === 'intro')).round!;
      expect(round.pair.start).toBe('Alfa');
      expect(round.banned).toEqual(['Beta']);
      expect(app.rooms.get(code)!.settings.rounds[0]!.banned).toEqual(['Alfa', 'Beta']);
    });
  });

  it('host:next starts the next round with an unused pair, then finishes after the last', async () => {
    const pairs: string[] = [];
    await host.emit('host:start', {});
    for (let round = 0; round < 3; round++) {
      const intro = await host.viewWhere((v) => v.phase === 'intro');
      pairs.push(`${intro.round!.pair.start}>${intro.round!.pair.target}`);
      clock.now += 5_000;
      app.tick();
      await host.viewWhere((v) => v.phase === 'playing');
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      await host.viewWhere((v) => v.phase === 'round-result');
      if (round < 2) expect(await host.emit('host:next', {})).toEqual({ ok: true });
    }
    expect(new Set(pairs).size).toBe(3);
    expect(await host.emit('host:next', {})).toEqual({ ok: true });
    const final = await host.viewWhere((v) => v.phase === 'final');
    expect(final.outcomes).toHaveLength(3);
  });

  describe('themes', () => {
    const THEME_PAIRS = ['Beta>Zeta', 'Gama>Epsilon', 'Zeta>Beta'];

    /** Plays `count` rounds to their result and returns the pair of each. */
    async function playRounds(count: number): Promise<string[]> {
      const pairs: string[] = [];
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      for (let round = 0; round < count; round++) {
        const intro = await host.viewWhere((v) => v.phase === 'intro' && v.round?.index === round);
        pairs.push(`${intro.round!.pair.start}>${intro.round!.pair.target}`);
        clock.now += 5_000;
        app.tick();
        await host.viewWhere((v) => v.phase === 'playing');
        expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
        await host.viewWhere((v) => v.phase === 'round-result');
        if (round < count - 1) expect(await host.emit('host:next', {})).toEqual({ ok: true });
      }
      return pairs;
    }

    it('shows everyone the name of the theme the host chose', async () => {
      expect(
        await host.emit('host:settings', { settings: { ...settingsWith(null), theme: THEME } }),
      ).toEqual({ ok: true });
      const view = await guest.viewWhere((v) => v.settings.theme !== null);
      expect(view.settings.theme).toEqual({ id: THEME, name: 'Huruf Akhir' });
      expect(await host.emit('host:settings', { settings: settingsWith(null) })).toEqual({
        ok: true,
      });
      expect((await guest.viewWhere((v) => v.settings.theme === null)).settings.theme).toBeNull();
    });

    it('draws every random pair of a themed session from that theme, without a repeat', async () => {
      await host.emit('host:settings', { settings: { ...settingsWith(null), theme: THEME } });
      const pairs = await playRounds(3);
      expect([...pairs].sort()).toEqual(THEME_PAIRS);
    });

    it('starts the theme over once its pairs are used up, and still stays inside it', async () => {
      await host.emit('host:settings', { settings: { ...settingsWith(null, 5), theme: THEME } });
      const pairs = await playRounds(5);
      for (const pair of pairs) expect(THEME_PAIRS).toContain(pair);
      expect(new Set(pairs.slice(0, 3)).size).toBe(3);
    });

    it('falls back to the nearest difficulty of the theme, never to the general pools', async () => {
      const hard = settingsWith(null, 1);
      hard.rounds[0]!.difficulty = 'hard';
      await host.emit('host:settings', { settings: { ...hard, theme: THEME } });
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      const round = (await host.viewWhere((v) => v.phase === 'intro')).round!;
      expect(THEME_PAIRS).toContain(`${round.pair.start}>${round.pair.target}`);
      // The pair comes from Medium; the round keeps the rules and the timer of Hard.
      expect([round.difficulty, round.timerSec]).toEqual(['hard', 240]);
    });

    it('plays a hand-picked pair in a themed session as picked', async () => {
      const picked = { ...settingsWith(null, 2), perRound: true, theme: THEME };
      picked.rounds[0]!.pair = { start: 'Alfa', target: 'Delta' };
      expect(await host.emit('host:settings', { settings: picked })).toEqual({ ok: true });
      const pairs = await playRounds(2);
      expect(pairs[0]).toBe('Alfa>Delta');
      expect(THEME_PAIRS).toContain(pairs[1]);
    });

    it('lets the host change the theme between rounds, as the difficulty may change', async () => {
      await playRounds(1);
      expect(
        await host.emit('host:settings', { settings: { ...settingsWith(null), theme: THEME } }),
      ).toEqual({ ok: true });
      expect(await host.emit('host:next', {})).toEqual({ ok: true });
      const intro = await host.viewWhere((v) => v.phase === 'intro' && v.round?.index === 1);
      expect(THEME_PAIRS).toContain(`${intro.round!.pair.start}>${intro.round!.pair.target}`);
    });

    it('refuses a theme it does not know and a theme id that is not a bounded string', async () => {
      const settings = settingsWith(null);
      expect(
        await host.emit('host:settings', { settings: { ...settings, theme: 'bawaan:tidak-ada' } }),
      ).toEqual({ ok: false, reason: 'invalid-settings' });
      for (const theme of ['', 'x'.repeat(65), 7, { id: THEME }])
        expect(await host.emit('host:settings', { settings: { ...settings, theme } })).toEqual({
          ok: false,
          reason: 'invalid-message',
        });
      expect(
        await guest.emit('host:settings', { settings: { ...settings, theme: THEME } }),
      ).toEqual({ ok: false, reason: 'not-host' });
    });

    it('takes settings sent without a theme as Campuran', async () => {
      await host.emit('host:settings', { settings: { ...settingsWith(null), theme: THEME } });
      await guest.viewWhere((v) => v.settings.theme !== null);
      const older: Record<string, unknown> = { ...settingsWith(null) };
      delete older.theme;
      expect(await host.emit('host:settings', { settings: older })).toEqual({ ok: true });
      expect((await guest.viewWhere((v) => v.settings.theme === null)).settings.theme).toBeNull();
    });
  });

  describe('themes made by people', () => {
    const ARTICLES = ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Teta'];
    const WRITE = { 'x-wiki-sprint': '1' };
    let owner: string;
    let themeId: string;

    /** The room of `beforeEach` again, on a server with a database and one theme made by a user. */
    beforeEach(async () => {
      for (const socket of sockets) socket.disconnect();
      await app.close();
      await start(null, { databasePath: ':memory:' });
      const accounts = new Accounts(app.storage!, randomUUID);
      const userId = accounts.upsertUser(
        { sub: 's1', email: 'sari@example.com', name: 'Sari', givenName: null, pictureUrl: null },
        clock.now,
      );
      owner = `${SESSION_COOKIE}=${accounts.createSession(userId, clock.now)}`;
      const made = await app.fastify.inject({
        method: 'POST',
        url: `${BASE}api/themes`,
        headers: { cookie: owner, ...WRITE },
        payload: { name: 'Huruf Yunani', description: 'Delapan huruf.', articles: ARTICLES },
      });
      themeId = (made.json() as { id: string }).id;
      [host, guest] = [await connect(), await connect()];
      code = ((await host.emit('room:create', { name: 'Rani' })) as JoinAck & { ok: true }).code;
      await guest.emit('room:join', { code, name: 'Bimo' });
      await host.viewWhere((v) => v.players.length === 2);
    });

    const themed = (roundCount = 3): SessionSettings => ({
      ...settingsWith(null, roundCount),
      theme: themeId,
    });
    const deleteTheme = async (): Promise<number> =>
      (
        await app.fastify.inject({
          method: 'DELETE',
          url: `${BASE}api/themes/${themeId}`,
          headers: { cookie: owner, ...WRITE },
        })
      ).statusCode;

    async function toPlaying(round: number): Promise<{ start: string; target: string }> {
      const intro = await host.viewWhere((v) => v.phase === 'intro' && v.round?.index === round);
      clock.now += 5_000;
      app.tick();
      await host.viewWhere((v) => v.phase === 'playing');
      return intro.round!.pair;
    }

    async function toResult(): Promise<void> {
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      await host.viewWhere((v) => v.phase === 'round-result');
    }

    it('lets a host who is not signed in choose it, shows its name, and leaves it out of the offers', async () => {
      const hello = (await (await connect()).next('hello')) as { themes: { id: string }[] };
      expect(hello.themes.map((theme) => theme.id)).toEqual([THEME, 'bawaan:uji-awal']);
      expect(await host.emit('host:settings', { settings: themed() })).toEqual({ ok: true });
      const view = await guest.viewWhere((v) => v.settings.theme !== null);
      expect(view.settings.theme).toEqual({ id: themeId, name: 'Huruf Yunani' });
    });

    it('draws every round of the room from the articles of the theme, with no pair twice', async () => {
      const rounds = 5;
      await host.emit('host:settings', { settings: themed(rounds) });
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      const pairs: string[] = [];
      const targets: string[] = [];
      for (let round = 0; round < rounds; round++) {
        const pair = await toPlaying(round);
        expect(ARTICLES).toContain(pair.start);
        expect(ARTICLES).toContain(pair.target);
        expect(pair.start).not.toBe(pair.target);
        pairs.push(`${pair.start}>${pair.target}`);
        targets.push(pair.target);
        await toResult();
        if (round < rounds - 1) expect(await host.emit('host:next', {})).toEqual({ ok: true });
      }
      expect(new Set(pairs).size).toBe(rounds);
      expect(new Set(targets).size).toBe(rounds);
    });

    it('draws for a difficulty the same way: it only sets the rules and the timer', async () => {
      const hard = themed(1);
      hard.rounds = hard.rounds.map((round) => ({ ...round, difficulty: 'professional' as const }));
      await host.emit('host:settings', { settings: hard });
      await host.emit('host:start', {});
      const intro = await host.viewWhere((v) => v.phase === 'intro');
      expect(ARTICLES).toContain(intro.round!.pair.start);
      expect(intro.round!.difficulty).toBe('professional');
    });

    it('refuses to start once the theme was deleted, says why, and plays on with another theme', async () => {
      await host.emit('host:settings', { settings: themed() });
      expect(await deleteTheme()).toBe(204);
      expect(await host.emit('host:start', {})).toEqual({ ok: false, reason: 'theme-unavailable' });
      expect(await host.emit('host:start', {})).toEqual({ ok: false, reason: 'theme-unavailable' });
      const kept = { ...themed(), roundCount: 2, rounds: themed().rounds.slice(0, 2) };
      expect(await host.emit('host:settings', { settings: kept })).toEqual({
        ok: false,
        reason: 'theme-unavailable',
      });
      expect(await host.emit('host:settings', { settings: settingsWith(null) })).toEqual({
        ok: true,
      });
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      const intro = await guest.viewWhere((v) => v.phase === 'intro');
      expect(intro.settings.theme).toBeNull();
    });

    it('finishes the round that was running when the theme was deleted; only the next start fails', async () => {
      await host.emit('host:settings', { settings: themed() });
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      const pair = await toPlaying(0);
      expect(await deleteTheme()).toBe(204);
      await toResult();
      const result = await guest.viewWhere((v) => v.phase === 'round-result');
      expect(result.outcomes).toHaveLength(1);
      expect(ARTICLES).toContain(pair.target);
      expect(result.settings.theme).toEqual({ id: themeId, name: 'Huruf Yunani' });

      expect(await host.emit('host:next', {})).toEqual({ ok: false, reason: 'theme-unavailable' });
      expect(
        (await host.emit('host:settings', { settings: { ...themed(), theme: THEME } })).ok,
      ).toBe(true);
      expect(await host.emit('host:next', {})).toEqual({ ok: true });
      const intro = await guest.viewWhere((v) => v.phase === 'intro' && v.round?.index === 1);
      expect(['Beta', 'Gama', 'Zeta']).toContain(intro.round!.pair.start);
    });

    it('keeps the name the theme had when it was chosen after its owner renames it', async () => {
      await host.emit('host:settings', { settings: themed() });
      await guest.viewWhere((v) => v.settings.theme !== null);
      const renamed = await app.fastify.inject({
        method: 'PUT',
        url: `${BASE}api/themes/${themeId}`,
        headers: { cookie: owner, ...WRITE },
        payload: { name: 'Nama Baru', description: '', articles: ARTICLES.slice().reverse() },
      });
      expect(renamed.statusCode).toBe(200);
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      const intro = await guest.viewWhere((v) => v.phase === 'intro');
      expect(intro.settings.theme).toEqual({ id: themeId, name: 'Huruf Yunani' });
      expect(ARTICLES).toContain(intro.round!.pair.start);
    });
  });

  it('ends the round within 1 s of the configured timer', async () => {
    expect(await host.emit('host:settings', { settings: settingsWith(60) })).toEqual({ ok: true });
    await host.emit('host:start', {});
    await host.viewWhere((v) => v.phase === 'intro');
    const introAt = clock.now;
    clock.now = introAt + 5_000;
    app.tick();
    await host.viewWhere((v) => v.phase === 'playing');
    clock.now = introAt + 5_000 + 59_900;
    app.tick();
    expect(app.rooms.get(code)!.phase).toBe('playing');
    clock.now = introAt + 5_000 + 60_250;
    app.tick();
    await host.viewWhere((v) => v.phase === 'round-result');
  });

  it('reconnect within the grace period resumes the same player', async () => {
    guest.disconnect();
    expect((await host.viewWhere((v) => v.players[1]!.connected === false)).players).toHaveLength(
      2,
    );
    const back = await connect();
    expect(
      await back.emit('room:resume', { code, playerId: guestId, secret: guestSecret }),
    ).toEqual({ ok: true });
    expect((await back.nextView()).you.id).toBe(guestId);
    expect(await back.emit('room:resume', { code, playerId: guestId, secret: 'salah' })).toEqual({
      ok: false,
      reason: 'unknown-player',
    });
  });

  it('a second connection for the same player replaces the first', async () => {
    const second = await connect();
    expect(
      await second.emit('room:resume', { code, playerId: guestId, secret: guestSecret }),
    ).toEqual({ ok: true });
    await guest.next('replaced');
    const viewsBefore = guest.received('view').length;
    expect(await second.emit('player:watch', { targetId: guestId, watching: true })).toEqual({
      ok: true,
    });
    await second.viewWhere((v) => v.players[1]!.watching);
    expect(await guest.emit('host:start', {})).toEqual({ ok: false, reason: 'not-in-room' });
    expect(guest.received('view')).toHaveLength(viewsBefore);
  });

  it('refuses join from a seated socket without touching its seat', async () => {
    expect(await guest.emit('room:join', { code: 'ZZZZ', name: 'X' })).toEqual({
      ok: false,
      reason: 'already-in-room',
    });
    expect(await guest.emit('room:join', { code, name: 'Bimo' })).toEqual({
      ok: false,
      reason: 'already-in-room',
    });
    const players = app.rooms.get(code)!.players;
    expect(players.map((p) => [p.name, p.disconnectedAt])).toEqual([
      ['Rani', null],
      ['Bimo', null],
    ]);
  });

  it('refuses create from a seated socket without adding a room', async () => {
    const rooms = app.rooms.size;
    expect(await host.emit('room:create', { name: 'Rani' })).toEqual({
      ok: false,
      reason: 'already-in-room',
    });
    expect([app.rooms.size, app.rooms.get(code)!.players[0]!.disconnectedAt]).toEqual([
      rooms,
      null,
    ]);
  });

  it('lets a socket start or join a room again after its room was swept', async () => {
    const other = await connect();
    clock.now += ROOM_MAX_AGE_MS;
    const live = (await other.emit('room:create', { name: 'Sari' })) as JoinAck & { ok: true };
    app.sweep();
    expect(app.rooms.get(code)).toBeUndefined();
    expect(await host.emit('host:start', {})).toEqual({ ok: false, reason: 'room-not-found' });
    expect(await guest.emit('room:join', { code: live.code, name: 'Bimo' })).toMatchObject({
      ok: true,
    });
    expect(await host.emit('room:create', { name: 'Rani' })).toMatchObject({
      ok: true,
      code: expect.stringMatching(/^[A-Z2-9]{4}$/),
    });
  });

  it('resume is idempotent for the seated player and refused for another', async () => {
    expect(
      await guest.emit('room:resume', { code, playerId: guestId, secret: guestSecret }),
    ).toEqual({ ok: true });
    expect(await guest.emit('room:resume', { code, playerId: 'x', secret: 'y' })).toEqual({
      ok: false,
      reason: 'already-in-room',
    });
    expect(app.rooms.get(code)!.players.map((p) => p.disconnectedAt)).toEqual([null, null]);
  });

  it('answers server-busy to a create beyond the ceiling of live rooms', async () => {
    while (app.rooms.size < MAX_ROOMS) app.rooms.create('Sari');
    expect(await stranger.emit('room:create', { name: 'Dodi' })).toEqual({
      ok: false,
      reason: 'server-busy',
    });
    expect(app.rooms.size).toBe(MAX_ROOMS);
    expect(await stranger.emit('room:join', { code, name: 'Dodi' })).toMatchObject({ ok: true });
  });

  it('resuming a room that no longer exists says so', async () => {
    expect(
      await stranger.emit('room:resume', { code: 'ZZZZ', playerId: 'x', secret: 'y' }),
    ).toEqual({
      ok: false,
      reason: 'room-not-found',
    });
  });

  it('keeps a quiet room while someone in it is connected', async () => {
    clock.now += ROOM_IDLE_MS + 60_000;
    app.sweep();
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
  });

  it('tells the connected sockets of a room when it is closed', async () => {
    clock.now += ROOM_MAX_AGE_MS;
    app.sweep();
    await Promise.all([host.next('closed'), guest.next('closed')]);
    expect(stranger.received('closed')).toEqual([]);
  });

  it('closes a room 30 minutes after its last player disconnected', async () => {
    host.disconnect();
    guest.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    while (app.rooms.get(code)?.players.some((p) => p.disconnectedAt === null))
      await new Promise((resolve) => setTimeout(resolve, 10));
    clock.now += ROOM_IDLE_MS;
    app.sweep();
    expect(app.rooms.get(code)).toBeUndefined();
  });

  it('answers room-not-found to a connection whose room expired', async () => {
    clock.now += ROOM_MAX_AGE_MS;
    app.sweep();
    expect(await guest.emit('player:watch', { targetId: guestId, watching: true })).toEqual({
      ok: false,
      reason: 'room-not-found',
    });
    const back = await connect();
    expect(
      await back.emit('room:resume', { code, playerId: guestId, secret: guestSecret }),
    ).toEqual({ ok: false, reason: 'room-not-found' });
  });

  it('a player who joins mid-round watches until the next round', async () => {
    await host.emit('host:start', {});
    await host.viewWhere((v) => v.phase === 'intro');
    clock.now += 5_000;
    app.tick();
    await host.viewWhere((v) => v.phase === 'playing');
    const late = await connect();
    expect(await late.emit('room:join', { code, name: 'Citra' })).toMatchObject({ ok: true });
    const watching = await late.viewWhere((v) => v.phase === 'playing');
    expect([watching.you.participating, watching.round!.me]).toEqual([false, null]);
    await host.emit('host:endRound', {});
    await host.viewWhere((v) => v.phase === 'round-result');
    await host.emit('host:next', {});
    const next = await late.viewWhere((v) => v.phase === 'intro');
    expect(next.you.participating).toBe(true);
    expect(next.round!.me).not.toBeNull();
  });

  it('host:presenter switches the host device to the presenter view', async () => {
    expect(await guest.emit('host:presenter', { on: true })).toEqual({
      ok: false,
      reason: 'not-host',
    });
    expect(await host.emit('host:presenter', { on: 'yes' })).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    expect(await host.emit('host:presenter', { on: true })).toEqual({ ok: true });
    const own = await host.viewWhere((v) => v.you.role === 'presenter');
    expect(own.you).toMatchObject({ isHost: true, participating: false });
    expect(
      (await guest.viewWhere((v) => v.players[0]!.role === 'presenter')).players[0],
    ).toMatchObject({ isHost: true });
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    const round = await host.viewWhere((v) => v.phase === 'intro');
    expect([round.round!.me, round.round!.board.map((r) => r.playerId)]).toEqual([null, [guestId]]);
    expect(await host.emit('move', { via: 'back', round: 0, step: 0 })).toEqual({
      ok: false,
      reason: 'stale-move',
    });
    expect(await host.emit('host:presenter', { on: false })).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
  });

  describe('a guest device as the presenter screen', () => {
    const AT = { step: 0, block: 3, offset: 0.25 };
    let screen: Client;
    let screenId: string;
    let screenSecret: string;
    let hostId: string;

    beforeEach(async () => {
      screen = await connect();
      const joined = (await screen.emit('room:join', { code, name: 'Layar' })) as JoinAck & {
        ok: true;
      };
      [screenId, screenSecret] = [joined.playerId, joined.secret];
      hostId = (await host.viewWhere((v) => v.players.length === 3)).you.id;
      // Every screen says it shows the guest, so only what a screen may see decides what it gets.
      for (const client of [host, screen])
        expect(await client.emit('watch:follow', { playerId: guestId })).toEqual({ ok: true });
    });

    async function designate(): Promise<ClientView> {
      expect(await host.emit('host:presenter', { on: true, targetId: screenId })).toEqual({
        ok: true,
      });
      return screen.viewWhere((v) => v.you.role === 'presenter');
    }

    async function play(): Promise<ClientView> {
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      await screen.viewWhere((v) => v.phase === 'intro');
      clock.now += 5_000;
      app.tick();
      return screen.viewWhere((v) => v.phase === 'playing');
    }

    it('only the host designates it, and each device then gets its own view', async () => {
      for (const client of [guest, screen]) {
        for (const targetId of [undefined, screenId, guestId])
          expect(await client.emit('host:presenter', { on: true, targetId })).toEqual({
            ok: false,
            reason: 'not-host',
          });
      }
      expect(await host.emit('host:presenter', { on: true, targetId: 7 })).toEqual({
        ok: false,
        reason: 'invalid-message',
      });
      expect(await host.emit('host:presenter', { on: true, targetId: 'nobody' })).toEqual({
        ok: false,
        reason: 'unknown-player',
      });
      const shown = await designate();
      expect(shown.you).toEqual({
        id: screenId,
        isHost: false,
        role: 'presenter',
        participating: false,
      });
      const own = await host.viewWhere((v) => v.players[2]?.role === 'presenter');
      expect(own.you).toEqual({ id: hostId, isHost: true, role: 'player', participating: true });
      const seen = await guest.viewWhere((v) => v.players[2]?.role === 'presenter');
      expect(seen.players.map((p) => [p.name, p.role, p.isHost])).toEqual([
        ['Rani', 'player', true],
        ['Bimo', 'player', false],
        ['Layar', 'presenter', false],
      ]);
      expect(await screen.emit('host:presenter', { on: false, targetId: screenId })).toEqual({
        ok: false,
        reason: 'not-host',
      });
      expect(await host.emit('host:presenter', { on: false, targetId: screenId })).toEqual({
        ok: true,
      });
      expect((await screen.viewWhere((v) => v.you.role === 'player')).you.participating).toBe(true);
    });

    it('shows the round without playing it, and changes nothing in the room', async () => {
      await designate();
      const settings = (await host.viewWhere((v) => v.players.length === 3)).settings;
      const refused = { ok: false, reason: 'not-host' };
      expect(await screen.emit('host:start', {})).toEqual(refused);
      expect(await screen.emit('host:settings', { settings: settingsWith(60, 2) })).toEqual(
        refused,
      );
      expect(await screen.emit('player:watch', { targetId: guestId, watching: true })).toEqual(
        refused,
      );
      const round = (await play()).round!;
      expect([round.me, round.board.map((r) => r.playerId)]).toEqual([null, [hostId, guestId]]);
      expect(await host.emit('host:presenter', { on: false, targetId: screenId })).toEqual({
        ok: false,
        reason: 'wrong-phase',
      });
      expect(await screen.emit('host:endRound', {})).toEqual(refused);
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      await screen.viewWhere((v) => v.phase === 'round-result');
      expect(await screen.emit('host:next', {})).toEqual(refused);
      expect(await screen.emit('host:finish', {})).toEqual(refused);
      expect(await host.emit('host:finish', {})).toEqual({ ok: true });
      await screen.viewWhere((v) => v.phase === 'final');
      expect(await screen.emit('host:again', {})).toEqual(refused);
      expect(await host.emit('host:again', {})).toEqual({ ok: true });
      const lobby = await screen.viewWhere((v) => v.phase === 'lobby');
      expect([lobby.you.role, lobby.settings]).toEqual(['presenter', settings]);
    });

    it('holds at most three screens in a room, the host’s own included', async () => {
      const more = [await connect(), await connect()];
      const ids: string[] = [];
      for (const [i, client] of more.entries()) {
        const joined = (await client.emit('room:join', { code, name: `Layar ${i + 2}` })) as {
          playerId: string;
        };
        ids.push(joined.playerId);
      }
      await designate();
      expect(await host.emit('host:presenter', { on: true, targetId: ids[0] })).toEqual({
        ok: true,
      });
      expect(await host.emit('host:presenter', { on: true })).toEqual({ ok: true });
      expect(await host.emit('host:presenter', { on: true, targetId: ids[1] })).toEqual({
        ok: false,
        reason: 'presenter-limit',
      });
      const view = await host.viewWhere((v) => v.you.role === 'presenter');
      expect(view.players.filter((p) => p.role === 'presenter')).toHaveLength(3);
    });

    it('may ask for a journey once the round is over, like any member', async () => {
      await designate();
      const target = (await play()).round!.pair.target;
      guest.send(WATCH_SCROLL, AT);
      expect(await screen.emit('replay:journey', { playerId: guestId })).toEqual({
        ok: false,
        reason: 'wrong-phase',
      });
      expect(await guest.emit('move', { via: 'link', toTitle: target, round: 0, step: 0 })).toEqual(
        { ok: true },
      );
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      await screen.viewWhere((v) => v.phase === 'round-result');
      const ack = (await screen.emit('replay:journey', { playerId: guestId })) as JourneyAck;
      expect(ack.ok && ack.journey.steps.map((step) => step.title).at(-1)).toBe(target);
      clock.now += RATE_LIMIT_WINDOW_MS;
      expect(await screen.emit('replay:journey', { playerId: screenId })).toEqual({
        ok: false,
        reason: 'unknown-player',
      });
    });

    it('is passed no reading position in Balapan, not even once a player has arrived', async () => {
      await designate();
      const target = (await play()).round!.pair.target;
      expect(await host.emit('move', { via: 'link', toTitle: target, round: 0, step: 0 })).toEqual({
        ok: true,
      });
      guest.send(WATCH_SCROLL, AT);
      expect(await host.next(WATCH_SCROLL)).toEqual({ ...AT, playerId: guestId });
      screen.send(WATCH_SCROLL, AT);
      for (const client of clients) await client.emit('host:endRound', null);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(screen.received(WATCH_SCROLL)).toEqual([]);
      expect(host.received(WATCH_SCROLL)).toEqual([]);
      expect(app.rooms.journeys(code)!.positionCount(screenId)).toBe(0);
    });

    it('is passed no reading position of either team in Tim Lawan Tim', async () => {
      const settings = { ...settingsWith(60, 2), mode: 'tim-lawan-tim' as const };
      expect(await host.emit('host:settings', { settings })).toEqual({ ok: true });
      await designate();
      expect(await host.emit('team:set', { targetId: hostId, team: 'a' })).toEqual({ ok: true });
      expect(await host.emit('team:set', { targetId: guestId, team: 'b' })).toEqual({ ok: true });
      await play();
      host.send(WATCH_SCROLL, AT);
      guest.send(WATCH_SCROLL, AT);
      for (const client of clients) await client.emit('host:endRound', null);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(screen.received(WATCH_SCROLL)).toEqual([]);
    });

    it('keeps its seat through a reconnect, and the room goes on when it is gone for good', async () => {
      await designate();
      await play();
      screen.disconnect();
      await host.viewWhere((v) => v.players[2]?.connected === false);
      const back = await connect();
      expect(
        await back.emit('room:resume', { code, playerId: screenId, secret: screenSecret }),
      ).toEqual({ ok: true });
      const resumed = await back.viewWhere((v) => v.phase === 'playing');
      expect(resumed.you).toMatchObject({ role: 'presenter', isHost: false });
      back.disconnect();
      await host.viewWhere((v) => v.players[2]?.connected === false);
      clock.now += 60_000;
      app.tick();
      const after = await host.viewWhere((v) => v.players.length === 2);
      expect([after.phase, after.you.isHost]).toEqual(['playing', true]);
    });
  });

  it('team:set moves players between teams and gates the start on both teams', async () => {
    expect(await host.emit('team:set', { targetId: guestId, team: 'a' })).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    expect(await host.emit('team:set', { targetId: guestId, team: 'c' })).toEqual({
      ok: false,
      reason: 'invalid-message',
    });
    expect(
      await host.emit('host:settings', {
        settings: { ...settingsWith(null), mode: 'tim-lawan-tim' },
      }),
    ).toEqual({ ok: true });
    const split = await guest.viewWhere((v) => v.settings.mode === 'tim-lawan-tim');
    expect(split.players.map((p) => p.team).sort()).toEqual(['a', 'b']);
    expect(await stranger.emit('team:set', { targetId: guestId, team: 'a' })).toEqual({
      ok: false,
      reason: 'not-in-room',
    });
    expect(await guest.emit('team:set', { targetId: 'nobody', team: 'a' })).toEqual({
      ok: false,
      reason: 'unknown-player',
    });
    const hostId = split.players.find((p) => p.isHost)!.id;
    expect(await guest.emit('team:set', { targetId: hostId, team: 'a' })).toEqual({
      ok: false,
      reason: 'not-host',
    });
    expect(await guest.emit('team:set', { targetId: guestId, team: 'a' })).toEqual({ ok: true });
    expect(await host.emit('team:set', { targetId: hostId, team: 'a' })).toEqual({ ok: true });
    expect(await host.emit('host:start', {})).toEqual({ ok: false, reason: 'team-empty' });
    expect(await host.emit('team:set', { targetId: guestId, team: 'b' })).toEqual({ ok: true });
    const ready = await guest.viewWhere((v) => v.startBlocked === null);
    expect(ready.players.find((p) => p.id === guestId)!.team).toBe('b');
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    expect(await host.emit('team:set', { targetId: guestId, team: 'a' })).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
  });

  it('answers a message that fails inside the server with a generic failure and keeps going', async () => {
    app.rooms.update(code, (s) => ({ ...s, settings: { ...s.settings, rounds: [] } }));
    expect(await host.emit('host:start', {})).toEqual({ ok: false, reason: 'server-error' });
    expect(logLines.join('')).toContain('message.failed');
    expect(logLines.join('')).not.toMatch(/Rani|Bimo/);
    expect(await guest.emit('player:watch', { targetId: guestId, watching: true })).toEqual({
      ok: true,
    });
  });

  it('skips a room whose tick fails and still ticks the others', async () => {
    const other = await connect();
    const live = (await other.emit('room:create', { name: 'Sari' })) as JoinAck & { ok: true };
    expect(await other.emit('host:start', {})).toEqual({ ok: true });
    app.rooms.update(code, (s) => ({ ...s, players: null as unknown as typeof s.players }));
    clock.now += 5_000;
    app.tick();
    expect(app.rooms.get(live.code)!.phase).toBe('playing');
    expect(logLines.join('')).toContain('tick.failed');
  });

  it('moves the host after the grace period', async () => {
    host.disconnect();
    await guest.viewWhere((v) => v.players[0]!.connected === false);
    clock.now += 20_000;
    app.tick();
    expect((await guest.viewWhere((v) => v.you.isHost)).you.id).toBe(guestId);
  });

  it('limits a connection to 20 messages per second', async () => {
    clock.now += 1_000;
    const acks = await Promise.all(
      Array.from({ length: 25 }, () =>
        guest.emit('player:watch', { targetId: guestId, watching: false }),
      ),
    );
    expect(acks.filter((a) => !a.ok && a.reason === 'rate-limited')).toHaveLength(5);
  });

  it('logs room and round events without player names', async () => {
    await host.emit('host:start', {});
    await host.viewWhere((v) => v.phase === 'intro');
    clock.now += 5_000;
    app.tick();
    await host.viewWhere((v) => v.phase === 'playing');
    await host.emit('host:endRound', {});
    await host.viewWhere((v) => v.phase === 'round-result');
    clock.now += ROOM_MAX_AGE_MS;
    app.sweep();
    const log = logLines.join('');
    for (const event of ['room.created', 'round.started', 'round.ended', 'room.closed'])
      expect(log).toContain(event);
    expect(log).toContain(code);
    expect(log).not.toMatch(/Rani|Bimo/);
  });

  it('redirects the base path without its slash, keeping the query', async () => {
    const page = await app.fastify.inject({ method: 'GET', url: '/play/sprint-wiki?room=ABCD' });
    expect(page.statusCode).toBe(301);
    expect(page.headers.location).toBe('/play/sprint-wiki/?room=ABCD');
    const bare = await app.fastify.inject({ method: 'GET', url: '/play/sprint-wiki' });
    expect([bare.statusCode, bare.headers.location]).toEqual([301, '/play/sprint-wiki/']);
  });

  it('adds no redirect when the base path is the root', async () => {
    await app.close();
    app = await buildApp({ config: { ...config(), basePath: '/' }, pools: POOLS, themes: THEMES });
    expect((await app.fastify.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    expect((await app.fastify.inject({ method: 'GET', url: '/?room=ABCD' })).statusCode).toBe(404);
  });

  it('marks every response nosniff and gives the page a content security policy', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-'));
    writeFileSync(join(dir, 'index.html'), '<title>Wiki Sprint</title>');
    writeFileSync(join(dir, 'app.js'), 'export {};');
    await app.close();
    try {
      await start(dir);
      const page = await app.fastify.inject({ method: 'GET', url: BASE });
      expect(page.headers['x-content-type-options']).toBe('nosniff');
      const policy = String(page.headers['content-security-policy']);
      for (const directive of [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' data: https://wikimedia.org https://*.wikimedia.org",
        "connect-src 'self' https://id.wikipedia.org",
        "object-src 'none'",
        "frame-ancestors 'self'",
        "base-uri 'self'",
      ])
        expect(policy).toContain(directive);
      expect(policy).not.toContain('unsafe');
      for (const url of [`${BASE}health`, `${BASE}app.js`, `${BASE}nothing-here`]) {
        const other = await app.fastify.inject({ method: 'GET', url });
        expect(other.headers['x-content-type-options'], url).toBe('nosniff');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('live watching', () => {
    const AT = { step: 0, block: 3, offset: 0.25 };
    let third: Client;
    let hostId: string;
    let thirdId: string;

    beforeEach(async () => {
      third = await connect();
      const joined = (await third.emit('room:join', { code, name: 'Citra' })) as JoinAck & {
        ok: true;
      };
      thirdId = joined.playerId;
      hostId = (await host.viewWhere((v) => v.players.length === 3)).you.id;
      // Every screen says it shows the guest, so only what a screen may see decides what it gets.
      for (const client of [host, guest, third])
        expect(await client.emit('watch:follow', { playerId: guestId })).toEqual({ ok: true });
    });

    async function play(): Promise<ClientView> {
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      await third.viewWhere((v) => v.phase === 'intro');
      clock.now += 5_000;
      app.tick();
      return third.viewWhere((v) => v.phase === 'playing');
    }

    async function arrive(client: Client, target: string): Promise<void> {
      const move = { via: 'link', toTitle: target, round: 0, step: 0 };
      expect(await client.emit('move', move)).toEqual({ ok: true });
    }

    /** Whatever the server passed on has reached its sockets once every client was answered. */
    async function settled(): Promise<void> {
      for (const client of clients) await client.emit('host:endRound', null);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }

    const scrolls = (client: Client): unknown[] => client.received(WATCH_SCROLL);

    it('passes a racing player the reading position on to a Balapan player who has arrived', async () => {
      const { round } = await play();
      await arrive(host, round!.pair.target);
      guest.send(WATCH_SCROLL, AT);
      expect(await host.next(WATCH_SCROLL)).toEqual({ ...AT, playerId: guestId });
      await settled();
      expect([scrolls(guest), scrolls(third), scrolls(stranger)]).toEqual([[], [], []]);
      expect(app.rooms.get(code)!.round!.travelers[guestId]!.route).toHaveLength(1);
    });

    it('sends nothing while every player of a Balapan round is still racing', async () => {
      await play();
      guest.send(WATCH_SCROLL, AT);
      await settled();
      expect([scrolls(host), scrolls(third)]).toEqual([[], []]);
    });

    it('passes it on to a member marked as watching from the start of a Balapan round, never to one racing or to a presenter screen', async () => {
      const screen = await connect();
      const seat = (await screen.emit('room:join', { code, name: 'Layar' })) as JoinAck & {
        ok: true;
      };
      expect(await screen.emit('watch:follow', { playerId: guestId })).toEqual({ ok: true });
      expect(await host.emit('host:presenter', { on: true, targetId: seat.playerId })).toEqual({
        ok: true,
      });
      expect(await host.emit('player:watch', { targetId: thirdId, watching: true })).toEqual({
        ok: true,
      });
      const view = await play();
      expect([view.you.participating, view.round!.board.map((row) => row.current)]).toEqual([
        false,
        [view.round!.pair.start, view.round!.pair.start],
      ]);
      guest.send(WATCH_SCROLL, AT);
      expect(await third.next(WATCH_SCROLL)).toEqual({ ...AT, playerId: guestId });
      await settled();
      expect([scrolls(host), scrolls(screen), scrolls(guest)]).toEqual([[], [], []]);
    });

    it('passes nothing on to a member who joined after the Balapan round started', async () => {
      await play();
      const late = await connect();
      expect(await late.emit('room:join', { code, name: 'Dewi' })).toMatchObject({ ok: true });
      expect(await late.emit('watch:follow', { playerId: guestId })).toEqual({ ok: true });
      const view = await late.viewWhere((v) => v.phase === 'playing');
      expect(view.round!.board.map((row) => row.current)).toEqual([null, null, null]);
      expect(await late.emit('player:watch', { targetId: view.you.id, watching: true })).toEqual({
        ok: false,
        reason: 'wrong-phase',
      });
      guest.send(WATCH_SCROLL, AT);
      await settled();
      expect([scrolls(late), scrolls(host), scrolls(third)]).toEqual([[], [], []]);
    });

    it('keeps a reading position inside its room', async () => {
      const other = (await stranger.emit('room:create', { name: 'Dewi' })) as JoinAck & {
        ok: true;
      };
      const visitor = await connect();
      await visitor.emit('room:join', { code: other.code, name: 'Eko' });
      for (const client of [stranger, visitor])
        await client.emit('watch:follow', { playerId: guestId });
      const { round } = await play();
      await arrive(host, round!.pair.target);
      expect(await stranger.emit('host:start', {})).toEqual({ ok: true });
      clock.now += 5_000;
      app.tick();
      const there = await visitor.viewWhere((v) => v.phase === 'playing');
      await arrive(stranger, there.round!.pair.target);
      guest.send(WATCH_SCROLL, AT);
      expect(await host.next(WATCH_SCROLL)).toMatchObject({ playerId: guestId });
      await settled();
      expect([scrolls(stranger), scrolls(visitor)]).toEqual([[], []]);
    });

    it('stamps the sender itself, whatever player the payload names', async () => {
      const { round } = await play();
      await arrive(host, round!.pair.target);
      guest.send(WATCH_SCROLL, { ...AT, playerId: thirdId, code: 'ZZZZ' });
      expect(await host.next(WATCH_SCROLL)).toEqual({ ...AT, playerId: guestId });
    });

    it('drops a malformed reading position and keeps the connection', async () => {
      const { round } = await play();
      await arrive(host, round!.pair.target);
      for (const bad of [{ ...AT, offset: 2 }, { ...AT, block: -1 }, { ...AT, step: 'x' }, null])
        guest.send(WATCH_SCROLL, bad);
      guest.send(WATCH_SCROLL, { ...AT, block: 9 });
      expect(await host.next(WATCH_SCROLL)).toMatchObject({ block: 9 });
      expect(scrolls(host)).toEqual([]);
    });

    it('in Tim Lawan Tim reaches an arrived team-mate and never the rival team', async () => {
      // A fourth player keeps team B racing, so the round goes on after Citra has arrived.
      const fourth = await connect();
      const seat = (await fourth.emit('room:join', { code, name: 'Dewi' })) as JoinAck & {
        ok: true;
      };
      await host.emit('host:settings', {
        settings: { ...settingsWith(null), mode: 'tim-lawan-tim' },
      });
      for (const [id, team] of [
        [hostId, 'a'],
        [guestId, 'a'],
        [thirdId, 'b'],
        [seat.playerId, 'b'],
      ])
        expect(await host.emit('team:set', { targetId: id, team })).toEqual({ ok: true });
      await fourth.emit('watch:follow', { playerId: guestId });
      const { round } = await play();
      await arrive(host, round!.pair.target);
      await arrive(third, round!.pair.target);
      guest.send(WATCH_SCROLL, AT);
      expect(await host.next(WATCH_SCROLL)).toEqual({ ...AT, playerId: guestId });
      await settled();
      expect([scrolls(third), scrolls(fourth)]).toEqual([[], []]);
    });

    it(`drops reading positions past ${SCROLL_RATE_LIMIT} a second without an answer`, async () => {
      const { round } = await play();
      await arrive(host, round!.pair.target);
      clock.now += 1_000;
      for (let block = 0; block < SCROLL_RATE_LIMIT; block++) {
        guest.send(WATCH_SCROLL, { ...AT, block });
        expect(await host.next(WATCH_SCROLL)).toMatchObject({ block });
      }
      guest.send(WATCH_SCROLL, { ...AT, block: 100 });
      await settled();
      expect(scrolls(host)).toEqual([]);
      clock.now += 1_000;
      guest.send(WATCH_SCROLL, { ...AT, block: 101 });
      expect(await host.next(WATCH_SCROLL)).toMatchObject({ block: 101 });
      expect(await guest.emit('player:watch', { targetId: guestId, watching: false })).toEqual({
        ok: false,
        reason: 'wrong-phase',
      });
    });

    it('ignores a reading position outside a playing round, or from someone not racing', async () => {
      guest.send(WATCH_SCROLL, AT);
      await host.emit('host:start', {});
      await third.viewWhere((v) => v.phase === 'intro');
      guest.send(WATCH_SCROLL, AT);
      clock.now += 5_000;
      app.tick();
      const { round } = await third.viewWhere((v) => v.phase === 'playing');
      await arrive(host, round!.pair.target);
      host.send(WATCH_SCROLL, AT);
      stranger.send(WATCH_SCROLL, AT);
      await arrive(guest, round!.pair.target);
      guest.send(WATCH_SCROLL, AT);
      await settled();
      expect([scrolls(host), scrolls(guest), scrolls(third)]).toEqual([[], [], []]);
      await host.emit('host:endRound', {});
      await third.viewWhere((v) => v.phase === 'round-result');
      third.send(WATCH_SCROLL, AT);
      await settled();
      expect([scrolls(host), scrolls(guest)]).toEqual([[], []]);
    });
  });

  describe('journey replay', () => {
    const AT = { step: 0, block: 3, offset: 0.25 };
    let third: Client;
    let target: string;

    beforeEach(async () => {
      third = await connect();
      await third.emit('room:join', { code, name: 'Citra' });
      await host.viewWhere((v) => v.players.length === 3);
    });

    async function play(): Promise<void> {
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      await third.viewWhere((v) => v.phase === 'intro');
      clock.now += 5_000;
      app.tick();
      target = (await third.viewWhere((v) => v.phase === 'playing')).round!.pair.target;
    }

    async function endRound(): Promise<void> {
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      await third.viewWhere((v) => v.phase === 'round-result');
    }

    /** The server has taken every reading position once a later message of each client is answered. */
    async function settled(): Promise<void> {
      for (const client of clients) await client.emit('player:watch', null);
    }

    const kept = (): number => app.rooms.journeys(code)!.positionCount(guestId);

    async function journeyOf(client: Client, playerId: string): Promise<Journey> {
      const ack = (await client.emit('replay:journey', { playerId })) as JourneyAck;
      if (!ack.ok) throw new Error(`journey refused: ${ack.reason}`);
      return ack.journey;
    }

    it('times the steps and the reading positions of a round and gives them to any member after it', async () => {
      await play();
      clock.now += 1_000;
      guest.send(WATCH_SCROLL, AT);
      await settled();
      clock.now += 2_000;
      expect(await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 })).toEqual(
        {
          ok: true,
        },
      );
      clock.now += 500;
      guest.send(WATCH_SCROLL, { step: 1, block: 9, offset: 0.5 });
      await settled();
      clock.now += 1_500;
      expect(await guest.emit('move', { via: 'back', round: 0, step: 1 })).toEqual({ ok: true });
      clock.now += 1_000;
      expect(await guest.emit('move', { via: 'link', toTitle: target, round: 0, step: 2 })).toEqual(
        {
          ok: true,
        },
      );
      await endRound();
      const start = app.rooms.get(code)!.history[0]!.pair.start;
      const journey = await journeyOf(third, guestId);
      expect(journey).toEqual({
        steps: [
          { title: start, atMs: 0 },
          { title: 'Beta', atMs: 3_000 },
          { title: start, atMs: 5_000, back: true },
          { title: target, atMs: 6_000 },
        ],
        positions: [
          { ...AT, atMs: 1_000 },
          { step: 1, atMs: 3_500, block: 9, offset: 0.5 },
        ],
      });
      expect(journeySchema.safeParse(journey).success).toBe(true);
      expect(await journeyOf(host, guestId)).toEqual(journey);
      expect(await journeyOf(guest, guestId)).toEqual(journey);
    });

    it('records while nobody is watching, and nothing reaches the views', async () => {
      await play();
      guest.send(WATCH_SCROLL, AT);
      await settled();
      expect(kept()).toBe(1);
      expect(host.received(WATCH_SCROLL)).toEqual([]);
      await endRound();
      const result = await host.viewWhere((v) => v.phase === 'round-result');
      expect(JSON.stringify([result, app.rooms.get(code)])).not.toContain('"block"');
    });

    it('keeps only positions for the step the sender is really on', async () => {
      await play();
      guest.send(WATCH_SCROLL, { ...AT, step: 1 });
      guest.send(WATCH_SCROLL, { ...AT, step: 7 });
      await settled();
      expect(kept()).toBe(0);
      await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 });
      guest.send(WATCH_SCROLL, AT);
      guest.send(WATCH_SCROLL, { ...AT, step: 1 });
      await settled();
      await endRound();
      expect((await journeyOf(host, guestId)).positions).toEqual([{ ...AT, step: 1, atMs: 0 }]);
    });

    it('keeps nothing from someone who is not racing, or outside a playing round', async () => {
      guest.send(WATCH_SCROLL, AT);
      await host.emit('host:start', {});
      await third.viewWhere((v) => v.phase === 'intro');
      guest.send(WATCH_SCROLL, AT);
      await settled();
      expect(kept()).toBe(0);
      clock.now += 5_000;
      app.tick();
      target = (await third.viewWhere((v) => v.phase === 'playing')).round!.pair.target;
      stranger.send(WATCH_SCROLL, AT);
      for (const bad of [{ ...AT, offset: 2 }, { ...AT, block: -1 }, null])
        guest.send(WATCH_SCROLL, bad);
      await guest.emit('move', { via: 'link', toTitle: target, round: 0, step: 0 });
      guest.send(WATCH_SCROLL, { ...AT, step: 1 });
      await settled();
      expect(kept()).toBe(0);
      await endRound();
      guest.send(WATCH_SCROLL, { ...AT, step: 1 });
      await settled();
      expect((await journeyOf(host, guestId)).positions).toEqual([]);
    });

    it(`keeps at most ${JOURNEY_POSITIONS_MAX} positions of a player in a round`, async () => {
      // The round has to outlast the seconds this test moves the clock through.
      await host.emit('host:settings', { settings: settingsWith(600) });
      await play();
      for (let sent = 0; sent < JOURNEY_POSITIONS_MAX + SCROLL_RATE_LIMIT;) {
        clock.now += RATE_LIMIT_WINDOW_MS;
        for (let burst = 0; burst < SCROLL_RATE_LIMIT; burst++, sent++)
          guest.send(WATCH_SCROLL, { ...AT, block: sent });
        await guest.emit('player:watch', null);
      }
      expect(kept()).toBe(JOURNEY_POSITIONS_MAX);
      await endRound();
      const { positions } = await journeyOf(host, guestId);
      expect(positions).toHaveLength(JOURNEY_POSITIONS_MAX);
      expect(positions.at(-1)).toMatchObject({ block: JOURNEY_POSITIONS_MAX - 1 });
    });

    it('drops the recording when the next round starts', async () => {
      await play();
      guest.send(WATCH_SCROLL, AT);
      await guest.emit('move', { via: 'link', toTitle: 'Beta', round: 0, step: 0 });
      await endRound();
      expect(kept()).toBe(1);
      expect(await host.emit('host:next', {})).toEqual({ ok: true });
      expect(kept()).toBe(0);
      await third.viewWhere((v) => v.phase === 'intro');
      clock.now += 5_000;
      app.tick();
      await third.viewWhere((v) => v.phase === 'playing');
      await endRound();
      const start = app.rooms.get(code)!.history[1]!.pair.start;
      expect(await journeyOf(host, guestId)).toEqual({
        steps: [{ title: start, atMs: 0 }],
        positions: [],
      });
    });

    it('drops the recording when the session is played again from the lobby', async () => {
      await host.emit('host:settings', { settings: settingsWith(null, 1) });
      await play();
      guest.send(WATCH_SCROLL, AT);
      await settled();
      await endRound();
      expect(kept()).toBe(1);
      expect(await host.emit('host:finish', {})).toEqual({ ok: true });
      expect(kept()).toBe(0);
    });

    it('goes with the room when it closes', async () => {
      await play();
      guest.send(WATCH_SCROLL, AT);
      await settled();
      for (const client of [host, guest, third]) client.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 30));
      clock.now += ROOM_IDLE_MS;
      app.sweep();
      expect(app.rooms.journeys(code)).toBeUndefined();
    });

    it('refuses a journey in every phase but the round result', async () => {
      const ask = () => guest.emit('replay:journey', { playerId: guestId });
      const refused = { ok: false, reason: 'wrong-phase' };
      expect(await ask()).toEqual(refused);
      await host.emit('host:settings', { settings: settingsWith(null, 1) });
      await host.emit('host:start', {});
      await third.viewWhere((v) => v.phase === 'intro');
      expect(await ask()).toEqual(refused);
      clock.now += 5_000;
      app.tick();
      await third.viewWhere((v) => v.phase === 'playing');
      expect(await ask()).toEqual(refused);
      await endRound();
      expect(await ask()).toMatchObject({ ok: true });
      await host.emit('host:finish', {});
      clock.now += RATE_LIMIT_WINDOW_MS;
      expect(await ask()).toEqual(refused);
    });

    it('refuses a player the round did not have, and anyone outside the room', async () => {
      const other = (await stranger.emit('room:create', { name: 'Dewi' })) as JoinAck & {
        ok: true;
      };
      const outsider = await connect();
      await play();
      await endRound();
      for (const playerId of ['nobody', other.playerId])
        expect(await host.emit('replay:journey', { playerId })).toEqual({
          ok: false,
          reason: 'unknown-player',
        });
      expect(await outsider.emit('replay:journey', { playerId: guestId })).toEqual({
        ok: false,
        reason: 'not-in-room',
      });
      // Dewi sits in another room, which is in its lobby; Bimo's round is not hers to ask about.
      expect(await stranger.emit('replay:journey', { playerId: guestId })).toEqual({
        ok: false,
        reason: 'wrong-phase',
      });
      expect(await stranger.emit('host:start', {})).toEqual({ ok: true });
      clock.now += 5_000;
      app.tick();
      await stranger.viewWhere((v) => v.phase === 'playing');
      expect(await stranger.emit('host:endRound', {})).toEqual({ ok: true });
      clock.now += RATE_LIMIT_WINDOW_MS;
      expect(await stranger.emit('replay:journey', { playerId: guestId })).toEqual({
        ok: false,
        reason: 'unknown-player',
      });
    });

    it('has no journey in a relay round, where no player has an article of their own', async () => {
      await host.emit('host:settings', { settings: { ...settingsWith(null), mode: 'estafet' } });
      await play();
      await endRound();
      expect(await host.emit('replay:journey', { playerId: guestId })).toEqual({
        ok: false,
        reason: 'unknown-player',
      });
    });

    it('validates the request', async () => {
      await play();
      await endRound();
      for (const bad of [
        {},
        { playerId: '' },
        { playerId: 7 },
        { playerId: 'x'.repeat(65) },
        null,
      ]) {
        clock.now += RATE_LIMIT_WINDOW_MS;
        expect(await host.emit('replay:journey', bad)).toEqual({
          ok: false,
          reason: 'invalid-message',
        });
      }
    });

    it(`answers ${JOURNEY_RATE_LIMIT} journeys a second and counts them in the message budget`, async () => {
      await play();
      await endRound();
      clock.now += RATE_LIMIT_WINDOW_MS;
      const ask = () => host.emit('replay:journey', { playerId: guestId });
      for (let asked = 0; asked < JOURNEY_RATE_LIMIT; asked++)
        expect(await ask()).toMatchObject({ ok: true });
      expect(await ask()).toEqual({ ok: false, reason: 'rate-limited' });
      for (let sent = JOURNEY_RATE_LIMIT; sent < RATE_LIMIT_MESSAGES; sent++)
        expect(await host.emit('player:watch', null)).toEqual({
          ok: false,
          reason: 'invalid-message',
        });
      expect(await host.emit('player:watch', null)).toEqual({ ok: false, reason: 'rate-limited' });
      clock.now += RATE_LIMIT_WINDOW_MS;
      expect(await ask()).toMatchObject({ ok: true });
    });
  });

  describe('history', () => {
    type Row = Record<string, unknown>;
    const rows = (sql: string, ...params: string[]): Row[] =>
      app.storage!.prepare(sql).all(...params) as Row[];
    const sessions = (): Row[] => rows('SELECT * FROM game_sessions ORDER BY rowid');
    const rounds = (): Row[] => rows('SELECT * FROM game_rounds ORDER BY session_id, round_index');

    /** A user as a sign-in leaves one, and the cookie their browser would send. */
    function signedInAs(sub: string): { userId: string; cookie: string } {
      const accounts = new Accounts(app.storage!, randomUUID);
      const userId = accounts.upsertUser(
        {
          sub,
          email: `${sub}@example.com`,
          name: 'Rani Wijaya',
          givenName: 'Rani',
          pictureUrl: null,
        },
        clock.now,
      );
      return { userId, cookie: `${SESSION_COOKIE}=${accounts.createSession(userId, clock.now)}` };
    }

    /** The room of `beforeEach` again, on a server that has a database. */
    async function restartWithStorage(hostCookie?: string): Promise<void> {
      for (const socket of sockets) socket.disconnect();
      await app.close();
      await start(null, { databasePath: ':memory:' });
      const cookie = hostCookie === 'signed-in' ? signedInAs('host-sub').cookie : undefined;
      [host, guest] = [await connect('websocket', cookie), await connect()];
      code = ((await host.emit('room:create', { name: 'Rani' })) as JoinAck & { ok: true }).code;
      guestId = ((await guest.emit('room:join', { code, name: 'Bimo' })) as JoinAck & { ok: true })
        .playerId;
      await host.viewWhere((v) => v.players.length === 2);
    }

    async function playRound(): Promise<ClientView> {
      const intro = await host.viewWhere((v) => v.phase === 'intro');
      clock.now += 5_000;
      app.tick();
      await host.viewWhere((v) => v.phase === 'playing');
      clock.now += 7_000;
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      await host.viewWhere((v) => v.phase === 'round-result');
      return intro;
    }

    it.each([
      ['balapan', 'serentak'],
      ['tim-lawan-waktu', 'serentak'],
      ['estafet', 'serentak'],
      ['tim-lawan-tim', 'serentak'],
      ['tim-lawan-tim', 'estafet'],
    ] as const)(
      'keeps a played %s session (%s): its rounds, players and result',
      async (mode, teamPlay) => {
        await restartWithStorage('signed-in');
        const settings = { ...settingsWith(60, 2), mode, teamPlay };
        expect(await host.emit('host:settings', { settings })).toEqual({ ok: true });
        expect(await host.emit('host:start', {})).toEqual({ ok: true });
        const first = await playRound();
        expect(rounds()).toHaveLength(1);
        expect(sessions()[0]).toMatchObject({ ended_at: null, final_result: null });
        expect(await host.emit('host:next', {})).toEqual({ ok: true });
        await playRound();
        expect(await host.emit('host:next', {})).toEqual({ ok: true });
        const final = await host.viewWhere((v) => v.phase === 'final');

        const [session, ...others] = sessions();
        expect(others).toEqual([]);
        expect(session).toMatchObject({
          room_code: code,
          mode,
          team_play: teamPlay,
          theme_id: null,
          hints: 1,
          round_count: 2,
          started_at: T0,
          ended_at: T0 + 24_000,
        });
        expect(session!.host_user_id).toBe(rows('SELECT id FROM users')[0]!.id);
        expect(JSON.parse(session!.final_result as string)).toEqual(final.session);
        const kept = rounds();
        expect(kept.map((r) => [r.round_index, r.timer_sec, r.difficulty])).toEqual([
          [0, 60, 'medium'],
          [1, 60, 'medium'],
        ]);
        expect(kept[0]).toMatchObject({
          start_title: first.round!.pair.start,
          target_title: first.round!.pair.target,
          ended_at: T0 + 12_000,
        });
        const state = app.rooms.get(code)!;
        expect(kept.map((r) => JSON.parse(r.outcome as string))).toEqual(state.history);
        expect(JSON.parse(kept[0]!.outcome as string)).toMatchObject({ endedBy: 'host', mode });
        expect(
          rows('SELECT player_id, display_name, user_id FROM game_players ORDER BY display_name'),
        ).toEqual([
          { player_id: guestId, display_name: 'Bimo', user_id: null },
          { player_id: state.hostId, display_name: 'Rani', user_id: session!.host_user_id },
        ]);
      },
    );

    it('keeps each route, score and arrival of a Balapan round, and no reading position', async () => {
      await restartWithStorage();
      const settings = settingsWith(60, 1);
      settings.rounds[0] = { ...settings.rounds[0]!, back: 'tidak', banned: ['Omega'] };
      expect(await host.emit('host:settings', { settings })).toEqual({ ok: true });
      await host.emit('host:start', {});
      const intro = await guest.viewWhere((v) => v.phase === 'intro');
      const { target } = intro.round!.pair;
      clock.now += 5_000;
      app.tick();
      await guest.viewWhere((v) => v.phase === 'playing');
      guest.send(WATCH_SCROLL, { step: 0, anchor: null, offset: 0.5 });
      expect(await guest.emit('move', { via: 'link', toTitle: target, round: 0, step: 0 })).toEqual(
        { ok: true },
      );
      clock.now += 60_000;
      app.tick();
      await host.viewWhere((v) => v.phase === 'round-result');
      const outcome = JSON.parse(rounds()[0]!.outcome as string);
      expect(outcome).toMatchObject({
        backAllowed: false,
        banned: ['Omega'],
        endedBy: 'timeout',
        arrivals: [guestId],
        routes: {
          [guestId]: { route: [intro.round!.pair.start, target], steps: 1, arrived: true },
        },
      });
      expect(outcome.scores[guestId].total).toBeGreaterThan(0);
      expect(sessions()[0]!.host_user_id).toBeNull();
      expect(JSON.stringify([sessions(), rounds()])).not.toMatch(/offset|anchor/);
    });

    it('keeps no player row for a guest device that was the presenter screen', async () => {
      await restartWithStorage();
      const screen = await connect();
      const { playerId } = (await screen.emit('room:join', { code, name: 'Layar' })) as JoinAck & {
        ok: true;
      };
      expect(await host.emit('host:presenter', { on: true, targetId: playerId })).toEqual({
        ok: true,
      });
      expect(await host.emit('host:start', {})).toEqual({ ok: true });
      await playRound();
      expect(
        rows('SELECT display_name FROM game_players ORDER BY rowid').map((r) => r.display_name),
      ).toEqual(['Rani', 'Bimo']);
    });

    it('starts a new session row when the host plays again in the same room', async () => {
      await restartWithStorage();
      expect(await host.emit('host:settings', { settings: settingsWith(60, 1) })).toEqual({
        ok: true,
      });
      for (let session = 0; session < 2; session++) {
        expect(await host.emit('host:start', {})).toEqual({ ok: true });
        await playRound();
        expect(await host.emit('host:next', {})).toEqual({ ok: true });
        await host.viewWhere((v) => v.phase === 'final');
        if (session === 0) expect(await host.emit('host:again', {})).toEqual({ ok: true });
      }
      const kept = sessions();
      expect(kept.map((s) => s.room_code)).toEqual([code, code]);
      expect(new Set(kept.map((s) => s.id)).size).toBe(2);
      expect(kept.every((s) => s.ended_at !== null)).toBe(true);
      expect(rounds().map((r) => r.session_id)).toEqual(kept.map((s) => s.id).sort());
    });

    it('leaves a session abandoned before the final screen with its rounds and no end', async () => {
      await restartWithStorage();
      await host.emit('host:start', {});
      await playRound();
      for (const socket of sockets) socket.disconnect();
      while (app.rooms.get(code)?.players.some((p) => p.disconnectedAt === null))
        await new Promise((resolve) => setTimeout(resolve, 10));
      clock.now += ROOM_IDLE_MS + 1;
      app.sweep();
      expect(app.rooms.get(code)).toBeUndefined();
      expect(sessions()).toMatchObject([{ room_code: code, ended_at: null, final_result: null }]);
      expect(rounds()).toHaveLength(1);
    });

    it('plays on when the database fails mid-session, and says so once in the log', async () => {
      await restartWithStorage();
      expect(await host.emit('host:settings', { settings: settingsWith(60, 2) })).toEqual({
        ok: true,
      });
      await host.emit('host:start', {});
      app.storage!.exec('DROP TABLE game_rounds');
      await playRound();
      expect(await host.emit('host:next', {})).toEqual({ ok: true });
      await playRound();
      expect(await host.emit('host:next', {})).toEqual({ ok: true });
      const final = await host.viewWhere((v) => v.phase === 'final');
      expect(final.outcomes).toHaveLength(2);
      expect(logLines.filter((line) => line.includes('history.failed'))).toHaveLength(1);
      expect(logLines.join('')).not.toMatch(/Rani|Bimo/);
    });

    it('writes a finished round in well under a tick', async () => {
      await restartWithStorage();
      await host.emit('host:start', {});
      await host.viewWhere((v) => v.phase === 'intro');
      clock.now += 5_000;
      app.tick();
      await host.viewWhere((v) => v.phase === 'playing');
      const before = performance.now();
      expect(await host.emit('host:endRound', {})).toEqual({ ok: true });
      const took = performance.now() - before;
      expect(rounds()).toHaveLength(1);
      expect(took).toBeLessThan(TICK_MS);
    });

    it('ties a seat to the account its connection is signed in with, and no other', async () => {
      await restartWithStorage('signed-in');
      const state = app.rooms.get(code)!;
      const userId = rows('SELECT id FROM users')[0]!.id;
      expect(app.rooms.userOf(code, state.hostId)).toBe(userId);
      expect(app.rooms.userOf(code, guestId)).toBeNull();
      const stale = await connect('websocket', `${SESSION_COOKIE}=not-a-session`);
      const joined = (await stale.emit('room:join', { code, name: 'Sari' })) as JoinAck & {
        ok: true;
      };
      expect(app.rooms.userOf(code, joined.playerId)).toBeNull();
    });

    it('records nothing and plays the same without a database', async () => {
      expect(app.storage).toBeNull();
      await host.emit('host:start', {});
      await playRound();
      expect(logLines.join('')).not.toContain('history.failed');
    });
  });

  it('serves the built client under the base path when it exists', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-'));
    writeFileSync(join(dir, 'index.html'), '<title>Wiki Sprint</title>');
    await app.close();
    try {
      await start(dir);
      const page = await app.fastify.inject({ method: 'GET', url: BASE });
      expect([page.statusCode, page.body]).toEqual([200, '<title>Wiki Sprint</title>']);
      const health = await app.fastify.inject({ method: 'GET', url: `${BASE}health` });
      expect(health.statusCode).toBe(200);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
