import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WATCH_SCROLL, defaultSettings } from '@wiki-sprint/shared';
import type { Ack, Capacity, ClientView, JoinAck, SessionSettings } from '@wiki-sprint/shared';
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
/** Generous: a hundred real sockets on a busy machine. */
const CROWD_TIMEOUT_MS = 60_000;

type Client = {
  id: string;
  emit(name: string, payload: unknown): Promise<Ack | JoinAck>;
  send(name: string, payload: unknown): void;
  views: ClientView[];
  scrolls: unknown[];
  /** The first view from now on, the latest one included, that passes. */
  viewWhere(pred: (view: ClientView) => boolean): Promise<ClientView>;
};

describe('a crowded room', () => {
  const clock = { now: T0 };
  const sockets: { disconnect(): void }[] = [];
  let app: Awaited<ReturnType<typeof buildApp>>;
  let url: string;
  let host: Client;
  let code: string;

  beforeEach(async () => {
    clock.now = T0;
    app = await buildApp({
      config: {
        host: '127.0.0.1',
        port: 0,
        basePath: BASE,
        apiContact: 'https://booster.id',
        poolsFile: '',
        themesFile: '',
        clientDir: null,
        databasePath: null,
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
    const created = (await host.emit('room:create', { name: 'Host' })) as JoinAck & { ok: true };
    code = created.code;
    host.id = created.playerId;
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
    const scrolls: unknown[] = [];
    const waiting: { pred: (view: ClientView) => boolean; resolve: (view: ClientView) => void }[] =
      [];
    socket.on('view', (view: ClientView) => {
      views.push(view);
      for (const waiter of waiting.splice(0))
        if (waiter.pred(view)) waiter.resolve(view);
        else waiting.push(waiter);
    });
    socket.on(WATCH_SCROLL, (event: unknown) => scrolls.push(event));
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return {
      id: '',
      views,
      scrolls,
      emit: (name, payload) =>
        new Promise((resolve) => socket.emit(name, payload, (ack: Ack | JoinAck) => resolve(ack))),
      send: (name, payload) => void socket.emit(name, payload),
      viewWhere(pred) {
        const latest = views.at(-1);
        if (latest !== undefined && pred(latest)) return Promise.resolve(latest);
        return new Promise((resolve) => waiting.push({ pred, resolve }));
      },
    };
  }

  function settings(patch: Partial<SessionSettings>): { settings: SessionSettings } {
    return {
      settings: {
        ...defaultSettings(),
        roundCount: 1,
        rounds: [defaultSettings().rounds[0]!],
        ...patch,
      },
    };
  }

  /** Seats `count` more players, one after the other, in a room made large enough first. */
  async function fill(count: number, capacity: Capacity, patch: Partial<SessionSettings> = {}) {
    expect(await host.emit('host:settings', settings({ capacity, ...patch }))).toEqual({
      ok: true,
    });
    const joined: Client[] = [];
    for (let i = 0; i < count; i += 1) {
      const client = await connect();
      const ack = (await client.emit('room:join', { code, name: `P${i + 1}` })) as JoinAck;
      if (!ack.ok) throw new Error(`join ${i + 1} refused: ${ack.reason}`);
      client.id = ack.playerId;
      joined.push(client);
    }
    return joined;
  }

  /** Lets what is already on its way arrive; the game clock does not move. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

  /** Moves the clock past the crowd's gap and ticks, so everything owed goes out. */
  function flush(): void {
    clock.now += CROWD_BROADCAST_MS;
    app.tick();
  }

  async function startPlaying(members: Client[]): Promise<ClientView> {
    flush();
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    await host.viewWhere((v) => v.phase === 'intro');
    clock.now += 5_000;
    app.tick();
    await Promise.all(members.map((client) => client.viewWhere((v) => v.phase === 'playing')));
    return host.viewWhere((v) => v.phase === 'playing');
  }

  it(
    'seats a hundred players, refuses the next, and plays a round to its result',
    async () => {
      const players = [host, ...(await fill(99, 100))];
      const late = await connect();
      expect(await late.emit('room:join', { code, name: 'Telat' })).toEqual({
        ok: false,
        reason: 'room-full',
        capacity: 100,
      });
      flush();
      const lobby = await host.viewWhere((v) => v.players.length === 100);
      expect(lobby.settings.capacity).toBe(100);

      const playing = await startPlaying(players);
      expect(playing.round!.board).toHaveLength(100);
      const target = playing.round!.pair.target;
      for (const [index, client] of players.entries()) {
        clock.now += 10;
        const move = { via: 'link', toTitle: target, round: 0, step: 0 };
        expect(await client.emit('move', move), `move ${index}`).toEqual({ ok: true });
      }
      // The last arrival ends the round: a new phase goes to the whole room at once.
      const results = await Promise.all(
        players.map((client) => client.viewWhere((v) => v.phase === 'round-result')),
      );
      const outcome = results[0]!.outcomes[0]!;
      expect(outcome.arrivals).toEqual(players.map((client) => client.id));
      expect(Object.values(outcome.points).every((points) => points >= 100)).toBe(true);
      const session = results[99]!.session;
      expect(session.mode === 'balapan' && session.standings).toHaveLength(100);
      expect(session.mode === 'balapan' && session.standings[0]).toMatchObject({
        playerId: host.id,
        rank: 1,
      });
    },
    CROWD_TIMEOUT_MS,
  );

  it(
    'sends a crowd one broadcast per gap, and each player their own view at once',
    async () => {
      const guests = await fill(CROWD_MEMBERS_MIN + 4, 50);
      flush();
      await Promise.all(
        [host, ...guests].map((c) => c.viewWhere((v) => v.players.length === guests.length + 1)),
      );
      await settle();
      const [watcherA, watcherB, bystander] = guests;
      const before = [watcherA!, watcherB!, bystander!].map((c) => c.views.length);
      const seen = (client: Client, index: number) => client.views.length - before[index]!;

      // The room was just sent: the changes that follow wait for the gap.
      for (const client of [watcherA!, watcherB!])
        expect(await client.emit('player:watch', { targetId: client.id, watching: true })).toEqual({
          ok: true,
        });
      await settle();
      expect([seen(watcherA!, 0), seen(watcherB!, 1), seen(bystander!, 2)]).toEqual([1, 1, 0]);
      const own = watcherA!.views.at(-1)!;
      expect(own.players.find((p) => p.id === watcherA!.id)!.watching).toBe(true);

      // A tick inside the gap sends nothing; the first one after it sends the room once.
      clock.now += TICK_MS;
      app.tick();
      await settle();
      expect(seen(bystander!, 2)).toBe(0);
      flush();
      await settle();
      expect([seen(watcherA!, 0), seen(watcherB!, 1), seen(bystander!, 2)]).toEqual([2, 2, 1]);
      const latest = bystander!.views.at(-1)!;
      expect(latest.players.filter((p) => p.watching).map((p) => p.id)).toEqual([
        watcherA!.id,
        watcherB!.id,
      ]);
    },
    CROWD_TIMEOUT_MS,
  );

  it(
    'keeps the tick as the gap of a room of twenty or fewer',
    async () => {
      const guests = await fill(CROWD_MEMBERS_MIN - 1, 20);
      clock.now += TICK_MS;
      app.tick();
      await guests[0]!.viewWhere((v) => v.players.length === CROWD_MEMBERS_MIN);
      await settle();
      const before = guests[1]!.views.length;
      clock.now += TICK_MS;
      const toggle = { targetId: guests[0]!.id, watching: true };
      expect(await guests[0]!.emit('player:watch', toggle)).toEqual({ ok: true });
      await settle();
      expect(guests[1]!.views.length - before).toBe(1);
    },
    CROWD_TIMEOUT_MS,
  );

  it(
    'keeps the tick as the gap of a room for twenty whose screen makes a twenty-first member',
    async () => {
      const guests = await fill(CROWD_MEMBERS_MIN - 1, 20);
      expect(await host.emit('host:presenter', { on: true })).toEqual({ ok: true });
      const extra = await connect();
      expect(await extra.emit('room:join', { code, name: 'Tambahan' })).toMatchObject({ ok: true });
      clock.now += TICK_MS;
      app.tick();
      await guests[0]!.viewWhere((v) => v.players.length === CROWD_MEMBERS_MIN + 1);
      await settle();
      const before = guests[1]!.views.length;
      clock.now += TICK_MS;
      const toggle = { targetId: guests[0]!.id, watching: true };
      expect(await guests[0]!.emit('player:watch', toggle)).toEqual({ ok: true });
      await settle();
      expect(guests[1]!.views.length - before).toBe(1);
    },
    CROWD_TIMEOUT_MS,
  );

  it(
    'passes a reading position to the screens that show that player, not to the whole room',
    async () => {
      // Tim Lawan Waktu: every article is open to everyone, so only the following decides.
      const guests = await fill(CROWD_MEMBERS_MIN + 9, 50, { mode: 'tim-lawan-waktu' });
      const players = [host, ...guests];
      const playing = await startPlaying(players);
      const target = playing.round!.pair.target;
      const [racerX, racerY, ...others] = guests;
      const arrived = others.slice(0, 20);
      for (const client of arrived) {
        const move = { via: 'link', toTitle: target, round: 0, step: 0 };
        expect(await client.emit('move', move)).toEqual({ ok: true });
      }
      const [onX, alsoOnX, onY, onNobody, leftX] = arrived;
      for (const client of [onX!, alsoOnX!, leftX!])
        expect(await client.emit('watch:follow', { playerId: racerX!.id })).toEqual({ ok: true });
      expect(await onY!.emit('watch:follow', { playerId: racerY!.id })).toEqual({ ok: true });
      expect(await leftX!.emit('watch:follow', { playerId: null })).toEqual({ ok: true });
      // A racer may say what they like: while racing they are passed nothing.
      expect(await racerY!.emit('watch:follow', { playerId: racerX!.id })).toEqual({ ok: true });

      const at = { step: 0, block: 4, offset: 0.5 };
      racerX!.send(WATCH_SCROLL, at);
      for (const client of players) await client.emit('host:endRound', null);
      await settle();
      const event = { ...at, playerId: racerX!.id };
      expect([onX!.scrolls, alsoOnX!.scrolls]).toEqual([[event], [event]]);
      const rest = players.filter((client) => client !== onX && client !== alsoOnX);
      expect(rest.flatMap((client) => client.scrolls)).toEqual([]);
      expect(onNobody!.scrolls).toEqual([]);

      racerY!.send(WATCH_SCROLL, at);
      for (const client of players) await client.emit('host:endRound', null);
      await settle();
      expect(onY!.scrolls).toEqual([{ ...at, playerId: racerY!.id }]);
      expect(onX!.scrolls).toHaveLength(1);
    },
    CROWD_TIMEOUT_MS,
  );

  it('notes a followed player only for a member of a room, small rooms included', async () => {
    const [racer, watcher] = await fill(2, 8, { mode: 'tim-lawan-waktu' });
    clock.now += TICK_MS;
    expect(await host.emit('host:start', {})).toEqual({ ok: true });
    clock.now += 5_000;
    app.tick();
    const playing = await watcher!.viewWhere((v) => v.phase === 'playing');
    const move = { via: 'link', toTitle: playing.round!.pair.target, round: 0, step: 0 };
    expect(await watcher!.emit('move', move)).toEqual({ ok: true });
    expect(await watcher!.emit('watch:follow', { playerId: racer!.id })).toEqual({ ok: true });
    expect(await (await connect()).emit('watch:follow', { playerId: racer!.id })).toEqual({
      ok: false,
      reason: 'not-in-room',
    });
    racer!.send(WATCH_SCROLL, { step: 0, block: 1, offset: 0 });
    await racer!.emit('host:endRound', null);
    await settle();
    expect(watcher!.scrolls).toHaveLength(1);
  });
});
