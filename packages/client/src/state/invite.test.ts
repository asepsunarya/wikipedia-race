import { describe, expect, it } from 'vitest';
import { inviteUrl, roomFromLocation, socketPath } from './invite';

describe('invite links', () => {
  it('builds invite links and socket paths under the base path', () => {
    const base = 'https://games.booster.id/play/sprint-wiki/';
    expect(inviteUrl('K7QM', base)).toBe('https://games.booster.id/play/sprint-wiki/?room=K7QM');
    expect(inviteUrl('K7QM', base + '?room=ABCD')).toBe(
      'https://games.booster.id/play/sprint-wiki/?room=K7QM',
    );
    expect(socketPath(base)).toBe('/play/sprint-wiki/socket.io');
    expect(socketPath('http://localhost:5173/')).toBe('/socket.io');
    expect(roomFromLocation('?room=k7qm')).toBe('K7QM');
    expect(roomFromLocation('?room=!!')).toBeNull();
  });

  it('finds no room in a location without one', () => {
    expect(roomFromLocation('')).toBeNull();
    expect(roomFromLocation('?other=1')).toBeNull();
    expect(roomFromLocation('?room=%20k7qm%20')).toBe('K7QM');
  });
});
