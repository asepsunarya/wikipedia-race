import { beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('explains a refusal in the words the caller gives', async () => {
    const { startSession, useSession } = await load();
    const fake = fakeSocket(() => ({ ok: false, reason: 'wrong-phase' }));
    startSession(fake.socket);
    fake.setConnected(true);
    await useSession.getState().send('team:set', {}, { explain: (reason) => `Ditolak: ${reason}` });
    expect(useSession.getState().notice).toBe('Ditolak: wrong-phase');
  });

  it('resumes before anything else after a reconnect', async () => {
    const { startSession, useSession, saveCredentials } = await load();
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
});
