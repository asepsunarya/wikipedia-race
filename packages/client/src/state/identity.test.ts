import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CREDENTIALS_MAX_AGE_MS,
  clearCredentials,
  loadCredentials,
  loadName,
  saveCredentials,
  saveName,
} from './identity';

const K7QM = { code: 'K7QM', playerId: 'p1', secret: 's' };

describe('identity', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('remembers the nickname on the device', () => {
    expect(loadName()).toBe('');
    saveName('Rani');
    expect(loadName()).toBe('Rani');
  });

  it('keeps room credentials on the device, so a new tab finds them', async () => {
    saveCredentials(K7QM);
    expect(sessionStorage.length).toBe(0);
    vi.resetModules();
    const fresh = await import('./identity');
    expect(fresh.loadCredentials('K7QM')).toEqual(K7QM);
  });

  it('keys credentials by room code and clears one room only', () => {
    saveCredentials(K7QM);
    saveCredentials({ code: 'ABCD', playerId: 'p2', secret: 't' });
    expect(loadCredentials('ZZZZ')).toBeNull();
    expect(loadCredentials('ABCD')).toEqual({ code: 'ABCD', playerId: 'p2', secret: 't' });
    clearCredentials('K7QM');
    expect(loadCredentials('K7QM')).toBeNull();
    expect(loadCredentials('ABCD')).not.toBeNull();
  });

  it('ignores and removes credentials saved more than 12 hours ago', () => {
    saveCredentials(K7QM);
    vi.setSystemTime(1_000_000 + CREDENTIALS_MAX_AGE_MS - 1);
    saveCredentials({ code: 'ABCD', playerId: 'p2', secret: 't' });
    expect(loadCredentials('K7QM')).toEqual(K7QM);
    vi.setSystemTime(1_000_000 + CREDENTIALS_MAX_AGE_MS);
    expect(loadCredentials('K7QM')).toBeNull();
    expect(localStorage.getItem('wiki-sprint:room:K7QM')).toBeNull();
    expect(loadCredentials('ABCD')).not.toBeNull();
  });

  it('ignores credentials of the wrong shape', () => {
    localStorage.setItem('wiki-sprint:room:K7QM', '{rusak');
    expect(loadCredentials('K7QM')).toBeNull();
    localStorage.setItem(
      'wiki-sprint:room:K7QM',
      JSON.stringify({ playerId: 1, secret: 's', savedAt: 1_000_000 }),
    );
    expect(loadCredentials('K7QM')).toBeNull();
  });

  it('treats credentials saved in the future as expired and removes them', () => {
    saveCredentials(K7QM);
    vi.setSystemTime(1_000_000 - 60_000);
    expect(loadCredentials('K7QM')).toBeNull();
    expect(localStorage.getItem('wiki-sprint:room:K7QM')).toBeNull();
  });

  it('removes every room entry it cannot read, and leaves other keys alone', () => {
    localStorage.setItem('wiki-sprint:room:K7QM', '{rusak');
    localStorage.setItem('wiki-sprint:room:ABCD', JSON.stringify({ playerId: 1 }));
    saveName('Rani');
    expect(loadCredentials('WXYZ')).toBeNull();
    expect(localStorage.getItem('wiki-sprint:room:K7QM')).toBeNull();
    expect(localStorage.getItem('wiki-sprint:room:ABCD')).toBeNull();
    expect(loadName()).toBe('Rani');
  });
});
