import { beforeEach, describe, expect, it } from 'vitest';
import { clearCredentials, loadCredentials, loadName, saveCredentials, saveName } from './identity';

describe('identity', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('remembers the nickname on the device and the room per tab', () => {
    saveName('Rani');
    expect(loadName()).toBe('Rani');
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    expect(loadCredentials()).toEqual({ code: 'K7QM', playerId: 'p1', secret: 's' });
    clearCredentials();
    expect(loadCredentials()).toBeNull();
    sessionStorage.setItem('wiki-sprint:room', '{rusak');
    expect(loadCredentials()).toBeNull();
  });

  it('stores the nickname in localStorage and the room in sessionStorage', () => {
    saveName('Bimo');
    saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
    expect(localStorage.getItem('wiki-sprint:name')).toBe('Bimo');
    expect(JSON.parse(sessionStorage.getItem('wiki-sprint:room') ?? 'null')).toEqual({
      code: 'K7QM',
      playerId: 'p1',
      secret: 's',
    });
  });

  it('starts with an empty name and ignores credentials of the wrong shape', () => {
    expect(loadName()).toBe('');
    sessionStorage.setItem('wiki-sprint:room', JSON.stringify({ code: 'K7QM', playerId: 1 }));
    expect(loadCredentials()).toBeNull();
  });
});
