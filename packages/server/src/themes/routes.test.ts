import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  USER_THEMES_PAGE_SIZE,
  USER_THEMES_PER_USER,
  USER_THEME_MAX_ARTICLES,
  USER_THEME_MIN_ARTICLES,
} from '@wiki-sprint/shared';
import type { UserThemeDetail, UserThemePage } from '@wiki-sprint/shared';
import { T0 } from '@wiki-sprint/shared/testkit';
import { Accounts } from '../auth/accounts';
import { LOGOUT_HEADER, SESSION_COOKIE } from '../auth/routes';
import { buildApp } from '../app';
import type { App } from '../app';
import { NO_AUTH } from '../config';
import type { ServerConfig } from '../config';
import { loadPools } from '../pools/pools';
import { loadThemes } from './themes';
import { THEME_READ_RATE_LIMIT, THEME_WRITE_RATE_LIMIT, THEME_RATE_WINDOW_MS } from './routes';

const BASE = '/play/sprint-wiki/';
const ORIGIN = 'https://games.test';
const fixture = (name: string): string =>
  fileURLToPath(new URL(`../../../../e2e/fixtures/${name}`, import.meta.url));
const POOLS = loadPools(fixture('pools.e2e.json'));
const THEMES = loadThemes(fixture('themes.e2e.json'));

type Reply = Awaited<ReturnType<App['fastify']['inject']>>;
type Person = { userId: string; cookie: string };
type Sent = { cookie?: string; headers?: Record<string, string>; body?: unknown };

const titles = (count: number, prefix = 'Artikel'): string[] =>
  Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`);
const theme = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  name: 'Kuliner Nusantara',
  description: 'Makanan dari berbagai daerah.',
  articles: titles(USER_THEME_MIN_ARTICLES),
  ...overrides,
});

describe('theme routes', () => {
  const clock = { now: T0 };
  let app: App;
  let logLines: string[] = [];

  async function start(overrides: Partial<ServerConfig> = {}): Promise<void> {
    clock.now = T0;
    logLines = [];
    app = await buildApp({
      config: {
        host: '127.0.0.1',
        port: 0,
        basePath: BASE,
        apiContact: 'https://booster.id',
        poolsFile: '',
        themesFile: '',
        clientDir: null,
        databasePath: ':memory:',
        auth: { ...NO_AUTH, publicUrl: new URL(`${ORIGIN}${BASE}`) },
        adminEmails: ['admin@example.com'],
        ...overrides,
      },
      pools: POOLS,
      themes: THEMES,
      now: () => clock.now,
      logger: { level: 'info', stream: { write: (line: string) => void logLines.push(line) } },
    });
  }

  afterEach(async () => {
    await app.close();
  });

  function signedIn(
    name: string,
    email = `${name.toLowerCase()}@example.com`,
    givenName: string | null = null,
  ): Person {
    const accounts = new Accounts(app.storage!, randomUUID);
    const userId = accounts.upsertUser(
      { sub: `sub-${email}`, email, name, givenName, pictureUrl: null },
      clock.now,
    );
    return { userId, cookie: `${SESSION_COOKIE}=${accounts.createSession(userId, clock.now)}` };
  }

  function send(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, sent: Sent = {}) {
    return app.fastify.inject({
      method,
      url: `${BASE}api/themes${path}`,
      headers: {
        ...(sent.cookie === undefined ? {} : { cookie: sent.cookie }),
        ...(method === 'GET' ? {} : { [LOGOUT_HEADER]: '1', origin: ORIGIN }),
        ...sent.headers,
      },
      ...(sent.body === undefined ? {} : { payload: sent.body as object }),
    });
  }

  async function create(person: Person, overrides: Record<string, unknown> = {}): Promise<string> {
    clock.now += 1_000;
    const reply = await send('POST', '', { cookie: person.cookie, body: theme(overrides) });
    expect(reply.statusCode).toBe(201);
    return (reply.json() as UserThemeDetail).id;
  }

  const list = async (query = '', cookie?: string): Promise<UserThemePage> =>
    (await send('GET', query, { cookie })).json();
  const names = (page: UserThemePage): string[] => page.themes.map((item) => item.name);
  const liveRows = (): number =>
    Number(
      app.storage!.prepare('SELECT count(*) AS n FROM themes WHERE deleted_at IS NULL').get()!.n,
    );

  describe('creating', () => {
    it('keeps a theme for a signed-in user and answers with it, tidied', async () => {
      await start();
      const rani = signedIn('Rani');
      const reply = await send('POST', '', {
        cookie: rani.cookie,
        body: theme({
          name: '  Kuliner   Nusantara ',
          description: ' Makanan\tdaerah. ',
          articles: [' nasi_goreng ', ...titles(USER_THEME_MIN_ARTICLES - 1)],
        }),
      });
      expect(reply.statusCode).toBe(201);
      expect(reply.headers['cache-control']).toBe('no-store');
      expect(reply.json()).toEqual({
        id: expect.stringMatching(/^u:[0-9a-f-]{36}$/),
        name: 'Kuliner Nusantara',
        description: 'Makanan daerah.',
        articleCount: USER_THEME_MIN_ARTICLES,
        owner: 'Rani',
        icon: 'buku',
        mine: true,
        articles: ['Nasi goreng', ...titles(USER_THEME_MIN_ARTICLES - 1)],
      });
    });

    it('keeps the icon sent with a theme, and gives the default to a theme sent without one', async () => {
      await start();
      const rani = signedIn('Rani');
      const withIcon = await send('POST', '', {
        cookie: rani.cookie,
        body: theme({ icon: 'roket' }),
      });
      expect([withIcon.statusCode, withIcon.json()]).toEqual([
        201,
        expect.objectContaining({ icon: 'roket' }),
      ]);
      const id = await create(rani, { name: 'Tanpa ikon' });
      expect((await send('GET', `/${id}`)).json()).toMatchObject({ icon: 'buku' });
      expect((await list()).themes.map((item) => [item.name, item.icon])).toEqual([
        ['Tanpa ikon', 'buku'],
        ['Kuliner Nusantara', 'roket'],
      ]);
      expect(app.storage!.prepare('SELECT icon FROM themes ORDER BY created_at').all()).toEqual([
        { icon: 'roket' },
        { icon: 'buku' },
      ]);
    });

    it.each([
      ['a name of two characters', { name: 'ab' }, 'name-length'],
      ['a name of two characters and spaces', { name: '  ab   ' }, 'name-length'],
      ['a name of 41 characters', { name: 'n'.repeat(41) }, 'name-length'],
      ['a name with a control character', { name: 'Tema\u0007ku' }, 'name-characters'],
      ['a name with a direction override', { name: 'Tema‮ku' }, 'name-characters'],
      ['a name that is not text', { name: 7 }, 'shape'],
      ['a description of 121 characters', { description: 'd'.repeat(121) }, 'description-length'],
      ['a description with a hidden character', { description: 'a​b' }, 'description-characters'],
      ['no description', { description: undefined }, 'shape'],
      ['an icon that is not in the set', { icon: 'naga' }, 'shape'],
      ['an icon that is not text', { icon: 7 }, 'shape'],
      ['an icon spelled in capitals', { icon: 'Roket' }, 'shape'],
      ['seven articles', { articles: titles(7) }, 'articles-count'],
      ['61 articles', { articles: titles(USER_THEME_MAX_ARTICLES + 1) }, 'articles-count'],
      ['articles that are not a list', { articles: 'Alfa' }, 'articles-count'],
      ['an empty title', { articles: [...titles(8), '  '] }, 'title-invalid'],
      ['a title of 256 characters', { articles: [...titles(8), 'x'.repeat(256)] }, 'title-invalid'],
      [
        'a title with a control character',
        { articles: [...titles(8), 'Al\u0000fa'] },
        'title-invalid',
      ],
      ['a title that is not text', { articles: [...titles(8), 5] }, 'title-invalid'],
      [
        'a title of another namespace',
        { articles: [...titles(8), 'Pengguna:X/y'] },
        'title-not-article',
      ],
      ['a title of another wiki', { articles: [...titles(8), 'en:Foo'] }, 'title-not-article'],
      ['a title with a pipe', { articles: [...titles(8), 'a|b'] }, 'title-invalid'],
      [
        'a title that hides its direction',
        { articles: [...titles(8), '\u202EaflA'] },
        'title-invalid',
      ],
      ['the same title twice', { articles: [...titles(8), 'Artikel 1'] }, 'articles-duplicate'],
      [
        'the same title spelled two ways',
        { articles: [...titles(8), 'nasi_goreng', ' Nasi  goreng '] },
        'articles-duplicate',
      ],
    ])('refuses %s', async (_what, overrides, problem) => {
      await start();
      const reply = await send('POST', '', {
        cookie: signedIn('Rani').cookie,
        body: theme(overrides),
      });
      expect([reply.statusCode, reply.json()]).toEqual([400, { error: 'invalid', problem }]);
      expect(liveRows()).toBe(0);
    });

    it('takes the longest name, description and list a theme may have', async () => {
      await start();
      const reply = await send('POST', '', {
        cookie: signedIn('Rani').cookie,
        body: theme({
          name: 'n'.repeat(40),
          description: 'd'.repeat(120),
          articles: [...titles(USER_THEME_MAX_ARTICLES - 1), 'x'.repeat(255)],
        }),
      });
      expect(reply.statusCode).toBe(201);
      expect((reply.json() as UserThemeDetail).articleCount).toBe(USER_THEME_MAX_ARTICLES);
    });

    it('stops at 30 live themes per user; a deleted one makes room again', async () => {
      await start();
      const rani = signedIn('Rani');
      const ids: string[] = [];
      for (let made = 0; made < USER_THEMES_PER_USER; made++) {
        // A new window of the write limit every ten, so the limit does not end the test first.
        if (made % 10 === 0) clock.now += THEME_RATE_WINDOW_MS;
        ids.push(await create(rani, { name: `Tema ${made}` }));
      }
      clock.now += THEME_RATE_WINDOW_MS;
      const { cookie } = rani;
      const full = await send('POST', '', { cookie, body: theme() });
      expect([full.statusCode, full.json()]).toEqual([409, { error: 'theme-limit' }]);
      expect(liveRows()).toBe(USER_THEMES_PER_USER);

      expect((await send('DELETE', `/${ids[0]}`, { cookie })).statusCode).toBe(204);
      expect((await send('POST', '', { cookie, body: theme() })).statusCode).toBe(201);
      expect(
        (await send('POST', '', { cookie: signedIn('Bimo').cookie, body: theme() })).statusCode,
      ).toBe(201);
    });
  });

  describe('who may write', () => {
    it('refuses every write from a visitor who is not signed in, and keeps reads open', async () => {
      await start();
      const id = await create(signedIn('Rani'));
      for (const [method, path] of [
        ['POST', ''],
        ['PUT', `/${id}`],
        ['DELETE', `/${id}`],
      ] as const) {
        const reply = await send(method, path, { body: method === 'DELETE' ? undefined : theme() });
        expect([reply.statusCode, reply.json()]).toEqual([401, { error: 'unauthenticated' }]);
        expect(reply.headers['cache-control']).toBe('no-store');
      }
      const stale = await send('POST', '', { cookie: `${SESSION_COOKIE}=made-up`, body: theme() });
      expect(stale.statusCode).toBe(401);
      expect(liveRows()).toBe(1);
      expect(names(await list())).toEqual(['Kuliner Nusantara']);
      expect((await send('GET', `/${id}`)).statusCode).toBe(200);
    });

    it('refuses a write without the app header or from another origin, whoever is signed in', async () => {
      await start();
      const rani = signedIn('Rani');
      const id = await create(rani);
      const attempts: Record<string, string>[] = [
        { [LOGOUT_HEADER]: '' },
        { [LOGOUT_HEADER]: 'true' },
        { origin: 'https://evil.example' },
        { origin: 'null' },
        { origin: `${ORIGIN}.evil.example` },
      ];
      for (const headers of attempts)
        for (const [method, path] of [
          ['POST', ''],
          ['PUT', `/${id}`],
          ['DELETE', `/${id}`],
        ] as const) {
          const reply = await send(method, path, {
            cookie: rani.cookie,
            headers,
            body: method === 'DELETE' ? undefined : theme({ name: 'Diganti' }),
          });
          expect([reply.statusCode, reply.json()]).toEqual([403, { error: 'forbidden' }]);
        }
      expect(names(await list())).toEqual(['Kuliner Nusantara']);
    });

    it('takes a write that carries the header and no Origin, as a same-origin request may', async () => {
      await start();
      const reply = await app.fastify.inject({
        method: 'POST',
        url: `${BASE}api/themes`,
        headers: { cookie: signedIn('Rani').cookie, [LOGOUT_HEADER]: '1' },
        payload: theme(),
      });
      expect(reply.statusCode).toBe(201);
    });

    it('without a public address, takes only an Origin that is the host the request came to', async () => {
      await start({ auth: NO_AUTH });
      const rani = signedIn('Rani');
      const from = (origin: string): Promise<Reply> =>
        send('POST', '', {
          cookie: rani.cookie,
          headers: { origin, host: 'main.test:8080' },
          body: theme(),
        });
      expect((await from('https://evil.example')).statusCode).toBe(403);
      expect((await from('http://main.test')).statusCode).toBe(403);
      expect((await from('http://main.test:8080')).statusCode).toBe(201);
    });

    it('lets only the owner change a theme', async () => {
      await start();
      const [rani, bimo, admin] = [signedIn('Rani'), signedIn('Bimo'), signedIn('Admin')];
      const id = await create(rani);
      for (const other of [bimo, admin]) {
        const reply = await send('PUT', `/${id}`, {
          cookie: other.cookie,
          body: theme({ name: 'Punya orang lain' }),
        });
        expect([reply.statusCode, reply.json()]).toEqual([403, { error: 'forbidden' }]);
      }
      clock.now += 5_000;
      const changed = await send('PUT', `/${id}`, {
        cookie: rani.cookie,
        body: theme({
          name: 'Kuliner Jawa',
          description: '',
          articles: titles(9, 'Masakan'),
          icon: 'makanan',
        }),
      });
      expect(changed.statusCode).toBe(200);
      expect(changed.json()).toMatchObject({
        id,
        name: 'Kuliner Jawa',
        description: '',
        articleCount: 9,
        icon: 'makanan',
        mine: true,
        articles: titles(9, 'Masakan'),
      });
      const row = app.storage!.prepare('SELECT created_at, updated_at FROM themes').get()!;
      expect(Number(row.updated_at) - Number(row.created_at)).toBe(5_000);
      const invalid = await send('PUT', `/${id}`, {
        cookie: rani.cookie,
        body: theme({ articles: titles(7) }),
      });
      expect(invalid.json()).toEqual({ error: 'invalid', problem: 'articles-count' });
      const unknownIcon = await send('PUT', `/${id}`, {
        cookie: rani.cookie,
        body: theme({ icon: 'naga' }),
      });
      expect([unknownIcon.statusCode, unknownIcon.json()]).toEqual([
        400,
        { error: 'invalid', problem: 'shape' },
      ]);
      expect((await send('GET', `/${id}`)).json()).toMatchObject({
        articleCount: 9,
        icon: 'makanan',
      });
    });

    it('lets the owner delete a theme, and nobody else who is not an admin', async () => {
      await start();
      const [rani, bimo] = [signedIn('Rani'), signedIn('Bimo')];
      const id = await create(rani);
      const refused = await send('DELETE', `/${id}`, { cookie: bimo.cookie });
      expect([refused.statusCode, refused.json()]).toEqual([403, { error: 'forbidden' }]);
      expect(liveRows()).toBe(1);
      const gone = await send('DELETE', `/${id}`, { cookie: rani.cookie });
      expect([gone.statusCode, gone.body]).toEqual([204, '']);
      expect(liveRows()).toBe(0);
    });

    it('lets an admin delete any theme, matching the account email without regard to case', async () => {
      await start({ adminEmails: ['someone@example.com', 'admin@example.com'] });
      const id = await create(signedIn('Rani'));
      const admin = signedIn('Admin', 'Admin@Example.COM');
      expect((await send('DELETE', `/${id}`, { cookie: admin.cookie })).statusCode).toBe(204);
      expect(liveRows()).toBe(0);
      expect(logLines.join('')).toContain('"asAdmin":true');
    });

    it('has no admin when ADMIN_EMAILS is empty', async () => {
      await start({ adminEmails: [] });
      const id = await create(signedIn('Rani'));
      const reply = await send('DELETE', `/${id}`, { cookie: signedIn('Admin').cookie });
      expect(reply.statusCode).toBe(403);
    });

    it('answers 404 for a theme that does not exist or was deleted', async () => {
      await start();
      const rani = signedIn('Rani');
      const id = await create(rani);
      await send('DELETE', `/${id}`, { cookie: rani.cookie });
      for (const path of [
        `/${id}`,
        '/u:00000000-0000-4000-8000-000000000000',
        '/bawaan:uji-akhir',
        '/x',
      ]) {
        expect((await send('GET', path)).statusCode).toBe(404);
        expect((await send('PUT', path, { cookie: rani.cookie, body: theme() })).statusCode).toBe(
          404,
        );
        expect((await send('DELETE', path, { cookie: rani.cookie })).statusCode).toBe(404);
      }
    });

    it('limits writes per user, not per address, and reads per address', async () => {
      await start();
      const [rani, bimo] = [signedIn('Rani'), signedIn('Bimo')];
      const id = await create(rani);
      const put = (person: Person): Promise<Reply> =>
        send('PUT', `/${id}`, { cookie: person.cookie, body: theme() });
      for (let sent = 1; sent < THEME_WRITE_RATE_LIMIT; sent++)
        expect((await put(rani)).statusCode).toBe(200);
      const limited = await put(rani);
      expect([limited.statusCode, limited.json()]).toEqual([429, { error: 'rate-limited' }]);
      expect(limited.headers['retry-after']).toBe('60');
      expect((await put(bimo)).statusCode).toBe(403);
      clock.now += THEME_RATE_WINDOW_MS;
      expect((await put(rani)).statusCode).toBe(200);

      clock.now += THEME_RATE_WINDOW_MS;
      for (let sent = 0; sent < THEME_READ_RATE_LIMIT; sent++)
        expect((await send('GET', '')).statusCode).toBe(200);
      expect((await send('GET', '')).statusCode).toBe(429);
      expect((await send('GET', `/${id}`)).statusCode).toBe(429);
    });
  });

  describe('reading', () => {
    it('lists live themes newest first to anyone, with the owner by name and never an email', async () => {
      await start();
      const [rani, bimo] = [signedIn('Rani Wijaya', 'rani.rahasia@example.com'), signedIn('Bimo')];
      const first = await create(rani, { name: 'Pertama' });
      const second = await create(bimo, { name: 'Kedua', description: '' });
      const reply = await send('GET', '');
      expect(reply.headers['cache-control']).toBe('no-store');
      expect(reply.json()).toEqual({
        themes: [
          {
            id: second,
            name: 'Kedua',
            description: '',
            articleCount: 8,
            owner: 'Bimo',
            icon: 'buku',
            mine: false,
          },
          {
            id: first,
            name: 'Pertama',
            description: 'Makanan dari berbagai daerah.',
            articleCount: 8,
            owner: 'Rani',
            icon: 'buku',
            mine: false,
          },
        ],
        nextCursor: null,
      });
      const asRani = await list('', rani.cookie);
      expect(asRani.themes.map((item) => item.mine)).toEqual([false, true]);

      const detail = await send('GET', `/${first}`);
      expect(detail.headers['cache-control']).toBe('no-store');
      expect(detail.json()).toMatchObject({ id: first, owner: 'Rani', mine: false });
      expect((detail.json() as UserThemeDetail).articles).toEqual(titles(8));
      expect(
        ((await send('GET', `/${first}`, { cookie: rani.cookie })).json() as UserThemeDetail).mine,
      ).toBe(true);

      const everything = [
        reply.body,
        detail.body,
        (await send('GET', '', { cookie: rani.cookie })).body,
        (await send('GET', '?mine=1', { cookie: rani.cookie })).body,
        (await send('POST', '', { cookie: rani.cookie, body: theme() })).body,
        (await send('PUT', `/${first}`, { cookie: rani.cookie, body: theme() })).body,
        logLines.join(''),
      ].join('\n');
      expect(everything).not.toMatch(/example\.com|rahasia|sub-|Wijaya/);
    });

    it('names an owner by given name or first name, and never by an email', async () => {
      await start();
      // An account without a name claim carries its email as its name.
      const nameless = signedIn('tanpa.nama@example.com', 'tanpa.nama@example.com');
      const sneaky = signedIn('Dewi Lestari', 'dewi@example.com', 'dewi@example.com');
      const given = signedIn('Sari Dewi Kusuma', 'sari@example.com', ' Sari ');
      const ids = [await create(nameless), await create(sneaky), await create(given)];
      const owners = (await list()).themes.map((item) => item.owner);
      expect(owners).toEqual(['Sari', 'Dewi', 'Pengguna']);
      for (const [index, owner] of ['Pengguna', 'Dewi', 'Sari'].entries()) {
        const detail = await send('GET', `/${ids[index]}`);
        expect((detail.json() as UserThemeDetail).owner).toBe(owner);
        expect(detail.body).not.toContain('@');
      }
      expect((await send('GET', '')).body).not.toContain('@');
      expect((await send('GET', '?mine=1', { cookie: nameless.cookie })).body).not.toContain('@');
    });

    it('shows only the asker their own themes with mine=1, and asks a visitor to sign in', async () => {
      await start();
      const [rani, bimo] = [signedIn('Rani'), signedIn('Bimo')];
      await create(rani, { name: 'Punya Rani' });
      await create(bimo, { name: 'Punya Bimo' });
      expect(names(await list('?mine=1', rani.cookie))).toEqual(['Punya Rani']);
      expect(names(await list('?mine=1&q=bimo', rani.cookie))).toEqual([]);
      const visitor = await send('GET', '?mine=1');
      expect([visitor.statusCode, visitor.json()]).toEqual([401, { error: 'unauthenticated' }]);
    });

    it('searches names without regard to case and takes % and _ as plain characters', async () => {
      await start();
      const rani = signedIn('Rani');
      for (const name of [
        'Diskon 100% Asli',
        'Diskon 100 Persen',
        'huruf_kecil',
        'hurufXkecil',
        'Kuliner',
      ])
        await create(rani, { name });
      const found = async (q: string): Promise<string[]> =>
        names(await list(`?q=${encodeURIComponent(q)}`)).sort();
      expect(await found('KULI')).toEqual(['Kuliner']);
      expect(await found('  diskon  ')).toEqual(['Diskon 100 Persen', 'Diskon 100% Asli']);
      expect(await found('100%')).toEqual(['Diskon 100% Asli']);
      expect(await found('%')).toEqual(['Diskon 100% Asli']);
      expect(await found('f_k')).toEqual(['huruf_kecil']);
      expect(await found('_')).toEqual(['huruf_kecil']);
      expect(await found('\\')).toEqual([]);
      expect(await found("' OR 1=1 --")).toEqual([]);
      expect(await found('')).toHaveLength(5);
    });

    it('pages through the themes 20 at a time, each once, also when many were made at one moment', async () => {
      await start();
      const made: string[] = [];
      for (let owner = 0; owner < 3; owner++) {
        const person = signedIn(`Orang ${owner}`);
        for (let index = 0; index < 15; index++) {
          const reply = await send('POST', '', {
            cookie: person.cookie,
            body: theme({ name: `Tema ${owner}-${index}` }),
          });
          made.push((reply.json() as UserThemeDetail).id);
          if (index % 5 === 4) clock.now += 1;
        }
      }
      const seen: string[] = [];
      let cursor: string | null = null;
      const sizes: number[] = [];
      do {
        const page: UserThemePage = await list(cursor === null ? '' : `?cursor=${cursor}`);
        sizes.push(page.themes.length);
        seen.push(...page.themes.map((item) => item.id));
        cursor = page.nextCursor;
      } while (cursor !== null);
      expect(sizes).toEqual([USER_THEMES_PAGE_SIZE, USER_THEMES_PAGE_SIZE, 5]);
      expect([...seen].sort()).toEqual([...made].sort());
      expect(new Set(seen).size).toBe(45);

      const exact = await list('?q=Tema%200-');
      expect([exact.themes.length, exact.nextCursor]).toEqual([15, null]);
      for (const bad of ['?cursor=abc', '?cursor=1_x', '?mine=yes', `?q=${'q'.repeat(201)}`])
        expect((await send('GET', bad)).statusCode).toBe(400);
    });

    it('never returns a deleted theme, by list, search, id or as its owner', async () => {
      await start();
      const rani = signedIn('Rani');
      const kept = await create(rani, { name: 'Tetap ada' });
      const gone = await create(rani, { name: 'Dihapus' });
      expect((await send('DELETE', `/${gone}`, { cookie: rani.cookie })).statusCode).toBe(204);
      expect(names(await list())).toEqual(['Tetap ada']);
      expect(names(await list('?q=dihapus'))).toEqual([]);
      expect(names(await list('?mine=1', rani.cookie))).toEqual(['Tetap ada']);
      expect((await send('GET', `/${gone}`, { cookie: rani.cookie })).statusCode).toBe(404);
      expect((await send('GET', `/${kept}`)).statusCode).toBe(200);
      const row = app
        .storage!.prepare('SELECT name, deleted_at FROM themes WHERE deleted_at IS NOT NULL')
        .get();
      expect(row).toEqual({ name: 'Dihapus', deleted_at: clock.now });
    });
  });

  describe('without storage', () => {
    it('answers 503 on every theme route and says so on api/me', async () => {
      await start({ databasePath: null });
      for (const [method, path] of [
        ['GET', ''],
        ['GET', '?mine=1'],
        ['GET', '/u:00000000-0000-4000-8000-000000000000'],
        ['POST', ''],
        ['PUT', '/u:00000000-0000-4000-8000-000000000000'],
        ['DELETE', '/u:00000000-0000-4000-8000-000000000000'],
      ] as const) {
        const body = method === 'POST' || method === 'PUT' ? theme() : undefined;
        const reply = await send(method, path, { body });
        expect([reply.statusCode, reply.json()]).toEqual([503, { error: 'unavailable' }]);
        expect(reply.headers['cache-control']).toBe('no-store');
      }
      const me = await app.fastify.inject({ method: 'GET', url: `${BASE}api/me` });
      expect(me.json()).toEqual({ user: null, signInAvailable: false, themesAvailable: false });
    });
  });
});
