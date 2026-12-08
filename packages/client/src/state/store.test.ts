import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameSocket } from './connection';

type Handler = (...args: unknown[]) => void;

function fakeSocket(reply: (name: string) => unknown = () => ({ ok: true })) {
  const handlers = new Map<string, Handler>();
  const sent: string[] = [];
  const state = { connected: false };
  const socket = {
    get connected() {
      return state.connected;
    },
    on(event: string, handler: Handler) {
      handlers.set(event, handler);
      return socket;
    },
    timeout: () => ({
      emitWithAck: async (name: string) => {
        sent.push(name);
        return reply(name);
      },
    }),
  };
  return {
    socket: socket as unknown as GameSocket,
    sent,
    setConnected(value: boolean) {
      state.connected = value;
      handlers.get(value ? 'connect' : 'disconnect')?.();
    },
    failToConnect() {
      handlers.get('connect_error')?.(new Error('xhr poll error'));
    },
    hello(payload: unknown) {
      handlers.get('hello')?.(payload);
    },
    receive(view: unknown) {
      handlers.get('view')?.(view);
    },
    closeRoom() {
      handlers.get('closed')?.();
    },
  };
}

/** A view of a relay round with just what decides the turn: phase, holder and steps. */
function relayView(turnPlayerId: string | null, steps: number, phase = 'playing') {
  return {
    serverNow: 0,
    phase,
    round: phase === 'playing' ? { index: 0, relay: { turnPlayerId, steps } } : null,
  };
}

async function load() {
  const store = await import('./store');
  const identity = await import('./identity');
  const { t } = await import('../text/id');
  return { ...store, ...identity, t };
}

describe('session store connection', () => {
  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
    localStorage.clear();
    history.replaceState(null, '', '/');
  });

  it('keeps the themes the server offers when it greets the connection', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket();
    startSession(fake.socket);
    expect(useSession.getState().themes).toEqual([]);
    const themes = [
      { id: 'bawaan:alam', name: 'Alam', description: 'Satwa.', articleCount: 35, fallbacks: {} },
    ];
    fake.hello({ apiContact: 'kontak@contoh.id', themes });
    expect(useSession.getState()).toMatchObject({ apiContact: 'kontak@contoh.id', themes });
  });

  it('tracks whether the socket is online', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket();
    startSession(fake.socket);
    expect(useSession.getState()).toMatchObject({ online: false, unreachable: false });
    fake.failToConnect();
    expect(useSession.getState()).toMatchObject({ online: false, unreachable: true });
    fake.setConnected(true);
    expect(useSession.getState()).toMatchObject({ online: true, unreachable: false });
    fake.setConnected(false);
    expect(useSession.getState()).toMatchObject({ online: false, unreachable: false });
  });

  it('refuses a room action at once while offline', async () => {
    const { startSession, useSession, t } = await load();
    const fake = fakeSocket();
    startSession(fake.socket);
    expect(await useSession.getState().send('host:start', {})).toEqual({
      ok: false,
      reason: 'offline',
    });
    expect(useSession.getState().notice).toBe(t.notice.offline);
    expect(fake.sent).toEqual([]);
  });

  it('a quiet send leaves the notice alone, whether it fails or not', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket(() => ({ ok: false, reason: 'stale-move' }));
    startSession(fake.socket);
    fake.setConnected(true);
    useSession.setState({ notice: 'Pesan host' });
    const ack = await useSession.getState().send('move', {}, { quiet: true });
    expect(ack).toEqual({ ok: false, reason: 'stale-move' });
    expect(useSession.getState().notice).toBe('Pesan host');
  });

  it('asks for a journey and hands it over, or nothing when it is refused, without a notice', async () => {
    const journey = { steps: [{ title: 'Alfa', atMs: 0 }], positions: [] };
    const { startSession, useSession } = await load();
    let answer: unknown = { ok: true, journey };
    const fake = fakeSocket(() => answer);
    startSession(fake.socket);
    expect(await useSession.getState().journeyOf('p1')).toBeNull();
    fake.setConnected(true);
    useSession.setState({ notice: 'Pesan host' });
    expect(await useSession.getState().journeyOf('p1')).toEqual(journey);
    expect(fake.sent.at(-1)).toBe('replay:journey');
    answer = { ok: false, reason: 'wrong-phase' };
    expect(await useSession.getState().journeyOf('p1')).toBeNull();
    expect(useSession.getState().notice).toBe('Pesan host');
  });

  it('explains a refusal in the words the caller gives', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket(() => ({ ok: false, reason: 'wrong-phase' }));
    startSession(fake.socket);
    fake.setConnected(true);
    await useSession.getState().send('team:set', {}, { explain: (reason) => `Ditolak: ${reason}` });
    expect(useSession.getState().notice).toBe('Ditolak: wrong-phase');
  });

  it('shows no notice for a refusal the caller has no words for', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket(() => ({ ok: false, reason: 'wrong-phase' }));
    startSession(fake.socket);
    fake.setConnected(true);
    useSession.setState({ notice: 'Pesan lama' });
    await useSession.getState().send('host:next', {}, { explain: () => null });
    expect(useSession.getState().notice).toBeNull();
  });

  it('resumes before anything else after a reconnect', async () => {
    const { startSession, useSession, saveCredentials } = await load();
    history.replaceState(null, '', '/?room=K7QM');
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    const fake = fakeSocket();
    startSession(fake.socket);
    fake.setConnected(true);
    fake.setConnected(false);
    await useSession.getState().send('player:watch', { targetId: 'p1', watching: true });
    fake.setConnected(true);
    await useSession.getState().send('host:start', {});
    expect(fake.sent).toEqual(['room:resume', 'room:resume', 'host:start']);
  });

  it('never resumes a room from a plain visit to the home page', async () => {
    const { startSession, useSession, saveCredentials } = await load();
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    const fake = fakeSocket();
    startSession(fake.socket);
    expect(useSession.getState().status).toBe('home');
    fake.setConnected(true);
    expect(fake.sent).toEqual([]);
  });

  it('resumes the stored seat when the address names its room', async () => {
    const { startSession, useSession, saveCredentials } = await load();
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    history.replaceState(null, '', '/?room=K7QM');
    const fake = fakeSocket();
    startSession(fake.socket);
    expect(useSession.getState().status).toBe('connecting');
    fake.setConnected(true);
    expect(fake.sent).toEqual(['room:resume']);
  });

  it('settles a create that gets no answer with the offline notice', async () => {
    const { startSession, useSession, t } = await load();
    const fake = fakeSocket(() => {
      throw new Error('operation has timed out');
    });
    startSession(fake.socket);
    fake.setConnected(true);
    await useSession.getState().createRoom('Rani');
    expect(useSession.getState()).toMatchObject({ status: 'home', notice: t.notice.offline });
  });

  it('forgets the invite once the stored seat is resumed', async () => {
    const { startSession, useSession, saveCredentials } = await load();
    history.replaceState(null, '', '/?room=K7QM');
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    const fake = fakeSocket();
    startSession(fake.socket);
    expect(useSession.getState().invite).toBe('K7QM');
    fake.setConnected(true);
    await vi.waitFor(() => expect(useSession.getState().invite).toBeNull());
  });

  it('drops the invite from the page when its room is gone', async () => {
    const { startSession, useSession, t } = await load();
    history.replaceState(null, '', '/?room=ZZZZ');
    const fake = fakeSocket(() => ({ ok: false, reason: 'room-not-found' }));
    startSession(fake.socket);
    fake.setConnected(true);
    await useSession.getState().joinRoom('ZZZZ', 'Sari');
    expect(useSession.getState()).toMatchObject({ invite: null, notice: t.notice.roomNotFound });
    expect(location.search).toBe('');
    expect('forgetInvite' in useSession.getState()).toBe(false);
  });

  it.each([
    ['a room action', false],
    ['a quiet move', true],
  ])('sends the player home when %s finds the room gone', async (_case, quiet) => {
    const { startSession, useSession, saveCredentials, loadCredentials, t } = await load();
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    history.replaceState(null, '', '/?room=K7QM');
    const fake = fakeSocket((name) =>
      name === 'room:resume' ? { ok: true } : { ok: false, reason: 'room-not-found' },
    );
    startSession(fake.socket);
    fake.setConnected(true);
    fake.receive({ serverNow: 0, phase: 'playing', round: null });
    expect(useSession.getState().status).toBe('in-room');
    const ack = await useSession.getState().send('move', {}, { quiet });
    expect(ack).toEqual({ ok: false, reason: 'room-not-found' });
    expect(useSession.getState()).toMatchObject({
      status: 'home',
      view: null,
      invite: null,
      notice: t.notice.roomNotFound,
    });
    expect(loadCredentials('K7QM')).toBeNull();
    expect(location.search).toBe('');
  });
});

describe('the server clock offset', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(10_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the sample with the least delay on a connection and starts again after a reconnect', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket();
    startSession(fake.socket);
    fake.setConnected(true);
    fake.receive({ serverNow: 15_000, phase: 'lobby', round: null });
    expect(useSession.getState().clockOffsetMs).toBe(5_000);
    fake.receive({ serverNow: 14_200, phase: 'lobby', round: null });
    expect(useSession.getState().clockOffsetMs).toBe(5_000);
    fake.receive({ serverNow: 15_100, phase: 'lobby', round: null });
    expect(useSession.getState().clockOffsetMs).toBe(5_100);
    fake.setConnected(false);
    fake.setConnected(true);
    fake.receive({ serverNow: 12_000, phase: 'lobby', round: null });
    expect(useSession.getState().clockOffsetMs).toBe(2_000);
  });
});

describe('a room the server closes', () => {
  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
    localStorage.clear();
    history.replaceState(null, '', '/');
  });

  it('sends its screens home with the room-not-found notice and forgets the seat', async () => {
    const { startSession, useSession, saveCredentials, loadCredentials, t } = await load();
    history.replaceState(null, '', '/?room=K7QM');
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    const fake = fakeSocket();
    startSession(fake.socket);
    fake.setConnected(true);
    fake.receive({ serverNow: 0, phase: 'lobby', round: null });
    expect(useSession.getState().status).toBe('in-room');
    fake.closeRoom();
    expect(useSession.getState()).toMatchObject({
      status: 'home',
      view: null,
      invite: null,
      notice: t.notice.roomNotFound,
    });
    expect(loadCredentials('K7QM')).toBeNull();
    expect(location.search).toBe('');
  });
});

describe('the relay turn-over notice', () => {
  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
  });

  async function explained() {
    const { startSession, useSession, t } = await load();
    const fake = fakeSocket();
    startSession(fake.socket);
    fake.receive(relayView('rani', 0));
    fake.receive(relayView('bimo', 0));
    useSession.getState().explainTurnOver();
    expect(useSession.getState().notice).toBe(t.relay.turnOver);
    return { fake, useSession };
  }

  it('stays while the turn it describes is unchanged', async () => {
    const { fake, useSession } = await explained();
    fake.receive(relayView('bimo', 0));
    expect(useSession.getState().notice).not.toBeNull();
  });

  it('goes once the turn passes on', async () => {
    const { fake, useSession } = await explained();
    fake.receive(relayView('rani', 0));
    expect(useSession.getState().notice).toBeNull();
  });

  it('goes once the team has moved', async () => {
    const { fake, useSession } = await explained();
    fake.receive(relayView('bimo', 1));
    expect(useSession.getState().notice).toBeNull();
  });

  it('goes when the round is over', async () => {
    const { fake, useSession } = await explained();
    fake.receive(relayView(null, 0, 'round-result'));
    expect(useSession.getState().notice).toBeNull();
  });

  it('leaves a later notice alone', async () => {
    const { fake, useSession } = await explained();
    useSession.setState({ notice: 'Pesan lain' });
    fake.receive(relayView('rani', 0));
    expect(useSession.getState().notice).toBe('Pesan lain');
  });
});
