import { describe, expect, it, vi } from 'vitest';
import { ACK_TIMEOUT_MS, request } from './connection';
import type { GameSocket } from './connection';

function fakeSocket(connected: boolean, answer: () => Promise<unknown>) {
  const emitWithAck = vi.fn(answer);
  const timeout = vi.fn(() => ({ emitWithAck }));
  return { socket: { connected, timeout } as unknown as GameSocket, timeout, emitWithAck };
}

describe('request', () => {
  it('returns the server answer', async () => {
    const fake = fakeSocket(true, async () => ({ ok: true }));
    expect(await request(fake.socket, 'host:start', {})).toEqual({ ok: true });
    expect(fake.timeout).toHaveBeenCalledWith(ACK_TIMEOUT_MS);
    expect(fake.emitWithAck).toHaveBeenCalledWith('host:start', {});
  });

  it('reports offline when the ack does not arrive in time', async () => {
    const fake = fakeSocket(true, async () => {
      throw new Error('operation has timed out');
    });
    expect(await request(fake.socket, 'host:start', {})).toEqual({ ok: false, reason: 'offline' });
    expect(ACK_TIMEOUT_MS).toBe(8_000);
  });

  it('reports offline without sending anything while disconnected', async () => {
    const fake = fakeSocket(false, async () => ({ ok: true }));
    expect(await request(fake.socket, 'host:start', {})).toEqual({ ok: false, reason: 'offline' });
    expect(fake.emitWithAck).not.toHaveBeenCalled();
    expect(fake.timeout).not.toHaveBeenCalled();
  });
});
