import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('loadConfig', () => {
  it('applies defaults and normalises the base path', () => {
    expect(loadConfig({})).toMatchObject({
      port: 3001,
      basePath: '/',
      apiContact: 'https://booster.id',
    });
    expect(
      loadConfig({ PORT: '8080', BASE_PATH: 'play/sprint-wiki', API_CONTACT: 'x@y.id' }),
    ).toMatchObject({ port: 8080, basePath: '/play/sprint-wiki/', apiContact: 'x@y.id' });
    expect(loadConfig({}).poolsFile).toMatch(/packages\/server\/data\/pools\.json$/);
    expect(loadConfig({}).themesFile).toMatch(/packages\/server\/data\/themes\.json$/);
    expect(loadConfig({ THEMES_FILE: '/tmp/themes.json' }).themesFile).toBe('/tmp/themes.json');
  });

  it.each(['abc', '', '0', '70000', '80.5', '-1', '0x50', '1e3', ' 80 '])(
    'rejects PORT=%j and names the variable',
    (port) => {
      expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
    },
  );

  it('listens on every interface unless HOST says otherwise', () => {
    expect(loadConfig({}).host).toBe('0.0.0.0');
    expect(loadConfig({ HOST: '127.0.0.1' }).host).toBe('127.0.0.1');
    expect(() => loadConfig({ HOST: '' })).toThrow(/HOST/);
  });

  it.each(['', '   ', 'kontak – tim', 'tim 😀'])(
    'rejects API_CONTACT=%j and names the variable',
    (contact) => {
      expect(() => loadConfig({ API_CONTACT: contact })).toThrow(/API_CONTACT/);
    },
  );

  it('accepts an API_CONTACT in Latin-1', () => {
    expect(loadConfig({ API_CONTACT: 'mailto:tim@booster.id' }).apiContact).toBe(
      'mailto:tim@booster.id',
    );
    expect(loadConfig({ API_CONTACT: 'Café Booster' }).apiContact).toBe('Café Booster');
  });

  it('lets POOLS_FILE override the pools path', () => {
    expect(loadConfig({ POOLS_FILE: '/tmp/pools.json' }).poolsFile).toBe('/tmp/pools.json');
  });

  it('keeps a base path that already has both slashes', () => {
    expect(loadConfig({ BASE_PATH: '/play/sprint-wiki/' }).basePath).toBe('/play/sprint-wiki/');
  });

  it('points clientDir at the built client only when it exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-'));
    try {
      expect(loadConfig({}, join(dir, 'dist')).clientDir).toBeNull();
      mkdirSync(join(dir, 'dist'));
      expect(loadConfig({}, join(dir, 'dist')).clientDir).toBe(join(dir, 'dist'));
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('keeps the database in ./data unless DATABASE_PATH says otherwise', () => {
    expect(loadConfig({}).databasePath).toBe('./data/wiki-sprint.db');
    expect(loadConfig({ DATABASE_PATH: '' }).databasePath).toBe('./data/wiki-sprint.db');
    expect(loadConfig({ DATABASE_PATH: '/data/wiki-sprint.db' }).databasePath).toBe(
      '/data/wiki-sprint.db',
    );
  });

  it('leaves sign-in unconfigured when its variables are absent or empty', () => {
    const empty = { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: ' ', PUBLIC_URL: '' };
    for (const env of [{}, { ...empty, SESSION_SECRET: '' }])
      expect(loadConfig(env).auth).toEqual({
        googleClientId: null,
        googleClientSecret: null,
        publicUrl: null,
        sessionSecret: null,
      });
  });

  it('reads ADMIN_EMAILS as a list in lower case, and has no admin without it', () => {
    expect(loadConfig({}).adminEmails).toEqual([]);
    expect(loadConfig({ ADMIN_EMAILS: ' , ' }).adminEmails).toEqual([]);
    expect(
      loadConfig({ ADMIN_EMAILS: ' Rani@Example.com,bimo@example.com ,, ' }).adminEmails,
    ).toEqual(['rani@example.com', 'bimo@example.com']);
  });

  it('reads the Google client and the public address, adding its closing slash', () => {
    const { auth } = loadConfig({
      BASE_PATH: '/play/sprint-wiki/',
      GOOGLE_CLIENT_ID: 'id.apps.example',
      GOOGLE_CLIENT_SECRET: 'shh',
      PUBLIC_URL: 'https://games.booster.id/play/sprint-wiki',
      SESSION_SECRET: 'x'.repeat(32),
    });
    expect(auth).toMatchObject({
      googleClientId: 'id.apps.example',
      googleClientSecret: 'shh',
      sessionSecret: 'x'.repeat(32),
    });
    expect(auth.publicUrl?.href).toBe('https://games.booster.id/play/sprint-wiki/');
  });

  it.each([
    'games.booster.id',
    'ftp://games.booster.id/',
    'https://games.booster.id/?x=1',
    'https://games.booster.id/other/',
  ])('rejects PUBLIC_URL=%j and names the variable', (publicUrl) => {
    expect(() => loadConfig({ BASE_PATH: '/play/sprint-wiki/', PUBLIC_URL: publicUrl })).toThrow(
      /PUBLIC_URL/,
    );
  });

  it('rejects a SESSION_SECRET too short to sign with, without repeating it', () => {
    expect(() => loadConfig({ SESSION_SECRET: 'short-secret' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ SESSION_SECRET: 'short-secret' })).not.toThrow(/short-secret/);
  });
});
