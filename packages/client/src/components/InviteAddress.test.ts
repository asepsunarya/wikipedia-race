import { describe, expect, it } from 'vitest';
import { addressParts } from './InviteAddress';

describe('addressParts', () => {
  it('cuts an invite address after each slash and before the query', () => {
    expect(addressParts('https://example.org/play/sprint-wiki/?room=K7QM')).toEqual([
      'https://',
      'example.org/',
      'play/',
      'sprint-wiki/',
      '?room=K7QM',
    ]);
  });

  it('keeps every character of the address', () => {
    const url = 'http://127.0.0.1:4173/?room=AB12';
    expect(addressParts(url).join('')).toBe(url);
  });
});
