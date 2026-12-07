import { describe, expect, it } from 'vitest';
import { readCookie, serializeCookie, sign, unsign } from './cookies';
import { RateLimiter } from './rate-limit';
import { safeReturnPath } from './routes';

describe('cookies', () => {
  it('marks every cookie HttpOnly and SameSite=Lax, and Secure only when asked', () => {
    expect(serializeCookie('a', 'b', { path: '/play/', secure: false, maxAgeSec: 60 })).toBe(
      'a=b; Path=/play/; Max-Age=60; HttpOnly; SameSite=Lax',
    );
    expect(serializeCookie('a', 'b', { path: '/', secure: true, maxAgeSec: 0 })).toBe(
      'a=b; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure',
    );
  });

  it('reads one cookie out of a header and nothing from a missing one', () => {
    expect(readCookie('x=1; wiki=abc.def; y=2', 'wiki')).toBe('abc.def');
    expect(readCookie('x=1', 'wiki')).toBeNull();
    expect(readCookie(undefined, 'wiki')).toBeNull();
    expect(readCookie('notwiki=1; wiki=2', 'wiki')).toBe('2');
  });

  it('gives back a signed value only to the secret that signed it, unchanged', () => {
    const signed = sign({ state: 's', n: 1 }, 'secret-a');
    expect(unsign(signed, 'secret-a')).toEqual({ state: 's', n: 1 });
    expect(unsign(signed, 'secret-b')).toBeNull();
    const [payload, mac] = signed.split('.') as [string, string];
    const forged = Buffer.from(JSON.stringify({ state: 'other' })).toString('base64url');
    expect(unsign(`${forged}.${mac}`, 'secret-a')).toBeNull();
    expect(unsign(payload, 'secret-a')).toBeNull();
    expect(unsign('', 'secret-a')).toBeNull();
  });
});

describe('RateLimiter', () => {
  it('lets a key through up to the limit, then again once the window is over', () => {
    const limiter = new RateLimiter(2, 1_000);
    expect([limiter.allow('a', 0), limiter.allow('a', 1), limiter.allow('a', 2)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow('b', 2)).toBe(true);
    expect(limiter.allow('a', 999)).toBe(false);
    expect(limiter.allow('a', 1_000)).toBe(true);
  });
});

describe('safeReturnPath', () => {
  const BASE = '/play/sprint-wiki/';

  it.each([
    ['/play/sprint-wiki/', '/play/sprint-wiki/'],
    ['/play/sprint-wiki/?room=ABCD', '/play/sprint-wiki/?room=ABCD'],
    ['/play/sprint-wiki/?room=ABCD#frag', '/play/sprint-wiki/?room=ABCD'],
  ])('keeps %j', (raw, expected) => {
    expect(safeReturnPath(raw, BASE)).toBe(expected);
  });

  it.each([
    undefined,
    '',
    'https://evil.example/play/sprint-wiki/',
    '//evil.example/play/sprint-wiki/',
    '/\\evil.example',
    '/play/sprint-wiki/../../other-game/',
    '/play/sprint-wiki/%2e%2e/%2e%2e/admin',
    '/play/sprint-wiki/\\..\\..',
    '/play/sprint-wiki/\r\nSet-Cookie: x=1',
    '/other/',
    'javascript:alert(1)',
  ])('sends %j home', (raw) => {
    expect(safeReturnPath(raw, BASE)).toBe(BASE);
  });

  it.each([
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'https://evil.example/',
    '/.//evil.example',
    '/%2e//evil.example',
    '/x/../..//evil.example',
    '/%2e%2e//evil.example/x?y=1',
  ])('sends %j home when the app is at the root', (raw) => {
    expect(safeReturnPath(raw, '/')).toBe('/');
  });
});
