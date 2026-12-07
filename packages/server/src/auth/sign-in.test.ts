import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import type { JoinAck } from '@wiki-sprint/shared';
import { T0 } from '@wiki-sprint/shared/testkit';
import { buildApp } from '../app';
import type { App } from '../app';
import type { AuthConfig, ServerConfig } from '../config';
import { loadPools } from '../pools/pools';
import { loadThemes } from '../themes/themes';
import { SESSION_REFRESH_MS, SESSION_TTL_MS } from './accounts';
import {
  AUTH_RATE_LIMIT,
  AUTH_RATE_WINDOW_MS,
  LOGOUT_HEADER,
  SESSION_COOKIE,
  STATE_COOKIE,
  STATE_TTL_MS,
} from './routes';

const BASE = '/play/sprint-wiki/';
const fixture = (name: string): string =>
  fileURLToPath(new URL(`../../../../e2e/fixtures/${name}`, import.meta.url));
const POOLS = loadPools(fixture('pools.e2e.json'));
const THEMES = loadThemes(fixture('themes.e2e.json'));

const CLIENT_ID = 'client-id.apps.example';
const AUTHORIZE_URL = 'https://google.test/authorize';
const TOKEN_URL = 'https://google.test/token';
const AUTH: AuthConfig = {
  googleClientId: CLIENT_ID,
  googleClientSecret: 'client-secret-for-tests',
  publicUrl: new URL(`http://games.test${BASE}`),
  sessionSecret: 'a-session-secret-of-at-least-32-chars',
};
const DAY_MS = 24 * 60 * 60 * 1000;

type Claims = Record<string, unknown>;
type Reply = Awaited<ReturnType<App['fastify']['inject']>>;

function idToken(claims: Claims): string {
  const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'RS256' })}.${part(claims)}.signature`;
}

/** The `name=value` pair of a cookie a response sets, as a browser would send it back. */
function cookiePair(reply: Reply, name: string): string | null {
  const set = [reply.headers['set-cookie'] ?? []].flat();
  const line = set.find((cookie) => cookie.startsWith(`${name}=`));
  return line === undefined ? null : line.split(';')[0]!;
}

function setCookieLine(reply: Reply, name: string): string {
  return [reply.headers['set-cookie'] ?? []].flat().find((c) => c.startsWith(`${name}=`)) ?? '';
}

describe('sign-in with Google', () => {
  const clock = { now: T0 };
  let app: App;
  let logLines: string[] = [];
  /** What the stub token endpoint answers next, and every request it was sent. */
  let tokenAnswer: () => Response | Promise<Response>;
  let tokenRequests: URLSearchParams[] = [];
  const closers: (() => void)[] = [];

  const claimsFor = (overrides: Claims = {}): Claims => ({
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    exp: Math.floor(clock.now / 1000) + 3600,
    sub: 'google-sub-1',
    email: 'rani@example.com',
    email_verified: true,
    name: 'Rani Wijaya',
    given_name: 'Rani',
    picture: 'https://lh3.googleusercontent.com/a/rani',
    ...overrides,
  });
  const answerWith = (claims: Claims): void => {
    tokenAnswer = () => Response.json({ id_token: idToken(claims), access_token: 'unused' });
  };

  async function start(overrides: Partial<ServerConfig> = {}): Promise<void> {
    clock.now = T0;
    logLines = [];
    tokenRequests = [];
    answerWith(claimsFor());
    const config: ServerConfig = {
      host: '127.0.0.1',
      port: 0,
      basePath: BASE,
      apiContact: 'https://booster.id',
      poolsFile: '',
      themesFile: '',
      clientDir: null,
      databasePath: ':memory:',
      auth: AUTH,
      adminEmails: [],
      ...overrides,
    };
    app = await buildApp({
      config,
      pools: POOLS,
      themes: THEMES,
      now: () => clock.now,
      logger: { level: 'info', stream: { write: (line: string) => void logLines.push(line) } },
      google: {
        authorizeUrl: AUTHORIZE_URL,
        tokenUrl: TOKEN_URL,
        fetch: async (input, init) => {
          if (String(input) !== TOKEN_URL)
            throw new Error(`unexpected request to ${String(input)}`);
          tokenRequests.push(new URLSearchParams(String(init?.body)));
          return tokenAnswer();
        },
      },
    });
  }

  afterEach(async () => {
    for (const close of closers.splice(0)) close();
    await app.close();
  });

  const get = (path: string, cookie?: string): Promise<Reply> =>
    app.fastify.inject({
      method: 'GET',
      url: `${BASE}${path}`,
      headers: cookie === undefined ? {} : { cookie },
    });

  /** Starts a sign-in: where Google is asked, and the cookie that remembers the attempt. */
  async function begin(returnTo?: string): Promise<{ authorize: URL; stateCookie: string }> {
    const query = returnTo === undefined ? '' : `?return=${encodeURIComponent(returnTo)}`;
    const reply = await get(`auth/google${query}`);
    expect(reply.statusCode).toBe(302);
    return {
      authorize: new URL(reply.headers.location as string),
      stateCookie: cookiePair(reply, STATE_COOKIE)!,
    };
  }

  const callback = (state: string, stateCookie?: string, code = 'the-code'): Promise<Reply> =>
    get(`auth/google/callback?code=${code}&state=${encodeURIComponent(state)}`, stateCookie);

  /** A whole sign-in; the session cookie it ends with. */
  async function signIn(returnTo?: string): Promise<{ reply: Reply; session: string }> {
    const { authorize, stateCookie } = await begin(returnTo);
    const reply = await callback(authorize.searchParams.get('state')!, stateCookie);
    return { reply, session: cookiePair(reply, SESSION_COOKIE)! };
  }

  const me = async (cookie?: string): Promise<unknown> => (await get('api/me', cookie)).json();
  const count = (table: string): number =>
    Number(app.storage!.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n);

  function expectFailure(reply: Reply, location = `${BASE}?masuk=gagal`): void {
    expect([reply.statusCode, reply.headers.location]).toEqual([302, location]);
    expect(cookiePair(reply, SESSION_COOKIE)).toBeNull();
    expect(count('auth_sessions')).toBe(0);
  }

  describe('when it is not set up', () => {
    it.each([
      ['no client id', { auth: { ...AUTH, googleClientId: null } }],
      ['no client secret', { auth: { ...AUTH, googleClientSecret: null } }],
      ['no public address', { auth: { ...AUTH, publicUrl: null } }],
      ['no storage', { databasePath: null }],
    ] as [string, Partial<ServerConfig>][])(
      'answers 404 on the auth routes and says sign-in is unavailable: %s',
      async (_what, overrides) => {
        await start(overrides);
        expect(await me()).toEqual({
          user: null,
          signInAvailable: false,
          themesAvailable: overrides.databasePath !== null,
        });
        expect((await get('auth/google')).statusCode).toBe(404);
        expect((await get('auth/google/callback?code=c&state=s')).statusCode).toBe(404);
        const logout = await app.fastify.inject({
          method: 'POST',
          url: `${BASE}auth/logout`,
          headers: { [LOGOUT_HEADER]: '1' },
        });
        expect(logout.statusCode).toBe(404);
        expect((await get('health')).json()).toEqual({ ok: true });
      },
    );

    it('starts and runs a game when the database path cannot be written, with one warning', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wiki-sprint-'));
      closers.push(() => rmSync(dir, { recursive: true, force: true }));
      writeFileSync(join(dir, 'file'), '');
      await start({ databasePath: join(dir, 'file', 'wiki-sprint.db') });
      expect(app.storage).toBeNull();
      expect(logLines.filter((line) => line.includes('storage.unavailable'))).toHaveLength(1);
      expect(await me()).toEqual({ user: null, signInAvailable: false, themesAvailable: false });
      expect((await get('api/history')).statusCode).toBe(503);

      await app.listen();
      const port = (app.fastify.server.address() as AddressInfo).port;
      const socket = io(`http://127.0.0.1:${port}`, { path: `${BASE}socket.io`, forceNew: true });
      closers.push(() => socket.disconnect());
      const created = await new Promise<JoinAck>((resolve) =>
        socket.emit('room:create', { name: 'Rani' }, resolve),
      );
      expect(created.ok).toBe(true);
      const started = await new Promise<{ ok: boolean }>((resolve) =>
        socket.emit('host:start', {}, resolve),
      );
      expect(started).toEqual({ ok: true });
    });

    it('says who is signed in to nobody when only the Google client is missing', async () => {
      await start();
      const { session } = await signIn();
      await app.close();
      await start({ auth: { ...AUTH, googleClientId: null } });
      expect(await me(session)).toEqual({
        user: null,
        signInAvailable: false,
        themesAvailable: true,
      });
    });
  });

  describe('the round trip', () => {
    it('sends the browser to Google with a state, a PKCE challenge and our redirect address', async () => {
      await start();
      const reply = await get('auth/google');
      const authorize = new URL(reply.headers.location as string);
      expect(authorize.origin + authorize.pathname).toBe(AUTHORIZE_URL);
      expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
        client_id: CLIENT_ID,
        redirect_uri: `http://games.test${BASE}auth/google/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        code_challenge_method: 'S256',
      });
      expect(authorize.searchParams.get('state')!.length).toBeGreaterThanOrEqual(32);
      expect(authorize.href).not.toContain(AUTH.googleClientSecret);
      const cookie = setCookieLine(reply, STATE_COOKIE);
      expect(cookie).toContain(`Path=${BASE}auth/`);
      expect(cookie).toContain(`Max-Age=${STATE_TTL_MS / 1000}`);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    });

    it('signs the user in: exchanges the code, stores the user and sets the session cookie', async () => {
      await start();
      const { authorize, stateCookie } = await begin();
      const reply = await callback(authorize.searchParams.get('state')!, stateCookie);

      expect([reply.statusCode, reply.headers.location]).toEqual([302, BASE]);
      const [sent] = tokenRequests;
      expect(tokenRequests).toHaveLength(1);
      expect(Object.fromEntries(sent!)).toMatchObject({
        grant_type: 'authorization_code',
        code: 'the-code',
        client_id: CLIENT_ID,
        client_secret: AUTH.googleClientSecret,
        redirect_uri: `http://games.test${BASE}auth/google/callback`,
      });
      const challenge = createHash('sha256')
        .update(sent!.get('code_verifier')!)
        .digest('base64url');
      expect(authorize.searchParams.get('code_challenge')).toBe(challenge);

      expect(app.storage!.prepare('SELECT * FROM users').all()).toMatchObject([
        {
          google_sub: 'google-sub-1',
          email: 'rani@example.com',
          name: 'Rani Wijaya',
          given_name: 'Rani',
          picture_url: 'https://lh3.googleusercontent.com/a/rani',
          created_at: T0,
        },
      ]);
      expect(setCookieLine(reply, STATE_COOKIE)).toContain('Max-Age=0');
      const session = cookiePair(reply, SESSION_COOKIE)!;
      expect(await me(session)).toEqual({
        user: {
          id: expect.any(String),
          name: 'Rani Wijaya',
          givenName: 'Rani',
          picture: 'https://lh3.googleusercontent.com/a/rani',
        },
        signInAvailable: true,
        themesAvailable: true,
      });
      expect(logLines.join('')).not.toMatch(/rani@example\.com|Rani|the-code/);
    });

    it('sets an opaque session cookie with the right flags and keeps only its hash', async () => {
      await start();
      const { reply, session } = await signIn();
      expect(setCookieLine(reply, SESSION_COOKIE)).toBe(
        `${session}; Path=${BASE}; Max-Age=${SESSION_TTL_MS / 1000}; HttpOnly; SameSite=Lax`,
      );
      const token = session.slice(SESSION_COOKIE.length + 1);
      expect(token).toMatch(/^[\w-]{43}$/);
      const stored = app.storage!.prepare('SELECT * FROM auth_sessions').all();
      expect(stored).toMatchObject([
        {
          id_hash: createHash('sha256').update(token).digest('hex'),
          expires_at: T0 + SESSION_TTL_MS,
        },
      ]);
      expect(JSON.stringify(stored)).not.toContain(token);
    });

    it('marks both cookies Secure when the public address is https', async () => {
      await start({ auth: { ...AUTH, publicUrl: new URL(`https://games.test${BASE}`) } });
      const first = await get('auth/google');
      expect(setCookieLine(first, STATE_COOKIE)).toMatch(/; Secure$/);
      const state = new URL(first.headers.location as string).searchParams.get('state')!;
      const reply = await callback(state, cookiePair(first, STATE_COOKIE)!);
      expect(setCookieLine(reply, SESSION_COOKIE)).toMatch(/; HttpOnly; SameSite=Lax; Secure$/);
    });

    it('brings the user back to the invite they came from', async () => {
      await start();
      const { reply } = await signIn(`${BASE}?room=ABCD`);
      expect(reply.headers.location).toBe(`${BASE}?room=ABCD`);
    });

    it.each([
      'https://evil.example/',
      '//evil.example/play/sprint-wiki/',
      '/\\evil.example',
      `${BASE}../../elsewhere`,
      '/elsewhere',
    ])('never redirects off the app after sign-in: return=%j goes home', async (returnTo) => {
      await start();
      const { reply, session } = await signIn(returnTo);
      expect(session).not.toBeNull();
      expect(reply.headers.location).toBe(BASE);
    });

    it('keeps one user for a Google account across sign-ins and takes its new name', async () => {
      await start();
      const first = (await me((await signIn()).session)) as { user: { id: string } };
      answerWith(claimsFor({ name: 'Rani W.', given_name: undefined, picture: undefined }));
      clock.now += 1_000;
      const second = await me((await signIn()).session);
      expect(second).toEqual({
        user: { id: first.user.id, name: 'Rani W.', givenName: null, picture: null },
        signInAvailable: true,
        themesAvailable: true,
      });
      expect([count('users'), count('auth_sessions')]).toEqual([1, 2]);
    });
  });

  describe('what it refuses', () => {
    it('refuses a callback whose state is not the one in the cookie', async () => {
      await start();
      const { stateCookie } = await begin();
      expectFailure(await callback('some-other-state', stateCookie));
      expect(tokenRequests).toEqual([]);
    });

    it('refuses a callback without the cookie, or with one signed by someone else', async () => {
      await start();
      const { authorize, stateCookie } = await begin();
      const state = authorize.searchParams.get('state')!;
      expectFailure(await callback(state));
      const [name, value] = stateCookie.split('=') as [string, string];
      const [payload] = value.split('.') as [string];
      expectFailure(await callback(state, `${name}=${payload}.${'A'.repeat(43)}`));
      expect(tokenRequests).toEqual([]);
    });

    it('refuses a state used a second time', async () => {
      await start();
      const { authorize, stateCookie } = await begin();
      const state = authorize.searchParams.get('state')!;
      expect(cookiePair(await callback(state, stateCookie), SESSION_COOKIE)).not.toBeNull();
      const again = await callback(state, stateCookie);
      expect([again.statusCode, again.headers.location]).toEqual([302, `${BASE}?masuk=gagal`]);
      expect(cookiePair(again, SESSION_COOKIE)).toBeNull();
      expect(tokenRequests).toHaveLength(1);
      expect(count('auth_sessions')).toBe(1);
    });

    it('refuses a state after ten minutes', async () => {
      await start();
      const { authorize, stateCookie } = await begin();
      clock.now += STATE_TTL_MS;
      expectFailure(await callback(authorize.searchParams.get('state')!, stateCookie));
    });

    it.each([
      ['another audience', { aud: 'someone-else.apps.example' }],
      ['another issuer', { iss: 'https://accounts.example.com' }],
      ['an expired token', { exp: Math.floor(T0 / 1000) - 1 }],
      ['an unverified email', { email_verified: false }],
      ['no word on the email', { email_verified: undefined }],
      ['no subject', { sub: '' }],
    ] as [string, Claims][])('refuses an ID token with %s', async (_what, overrides) => {
      await start();
      answerWith(claimsFor(overrides));
      const { authorize, stateCookie } = await begin();
      expectFailure(await callback(authorize.searchParams.get('state')!, stateCookie));
      expect(count('users')).toBe(0);
    });

    it.each([
      ['an error status', () => Response.json({ error: 'invalid_grant' }, { status: 400 })],
      ['no ID token', () => Response.json({ access_token: 'only' })],
      ['a token that is not a JWT', () => Response.json({ id_token: 'garbage' })],
      ['a body that is not JSON', () => new Response('<html>', { status: 200 })],
      ['a network failure', () => Promise.reject(new Error('connect ECONNREFUSED'))],
    ] as [string, () => Response | Promise<Response>][])(
      'fails the sign-in, not the server, when the token endpoint answers with %s',
      async (_what, answer) => {
        await start();
        tokenAnswer = answer;
        const { authorize, stateCookie } = await begin(`${BASE}?room=ABCD`);
        expectFailure(
          await callback(authorize.searchParams.get('state')!, stateCookie),
          `${BASE}?room=ABCD&masuk=gagal`,
        );
        expect((await get('health')).statusCode).toBe(200);
      },
    );

    it('fails the sign-in when the user says no at Google, and when the query is malformed', async () => {
      await start();
      const first = await begin();
      expectFailure(await get('auth/google/callback?error=access_denied', first.stateCookie));
      const second = await begin();
      const long = 'x'.repeat(5_000);
      expectFailure(
        await callback(second.authorize.searchParams.get('state')!, second.stateCookie, long),
      );
      expect(tokenRequests).toEqual([]);
    });

    it(`limits an address to ${AUTH_RATE_LIMIT} auth requests a minute`, async () => {
      await start();
      for (let i = 0; i < AUTH_RATE_LIMIT; i++)
        expect((await get('auth/google')).statusCode).toBe(302);
      const refused = await get('auth/google');
      expect([refused.statusCode, refused.headers['retry-after']]).toEqual([429, '60']);
      expect((await get('auth/google/callback?code=c&state=s')).statusCode).toBe(429);
      expect((await get('api/me')).statusCode).toBe(200);
      clock.now += AUTH_RATE_WINDOW_MS;
      expect((await get('auth/google')).statusCode).toBe(302);
    });
  });

  describe('sessions', () => {
    it('keeps a session to the last millisecond of its 30 days', async () => {
      await start();
      const { session } = await signIn();
      clock.now += SESSION_TTL_MS - 1;
      expect(await me(session)).toMatchObject({ user: { name: 'Rani Wijaya' } });
    });

    it('treats a session left unused for 30 days as signed out', async () => {
      await start();
      const { session } = await signIn();
      clock.now += SESSION_TTL_MS;
      expect(await me(session)).toEqual({
        user: null,
        signInAvailable: true,
        themesAvailable: true,
      });
      expect(count('auth_sessions')).toBe(0);
    });

    it('rolls the 30 days forward, cookie included, when the session is used a day later', async () => {
      await start();
      const { session } = await signIn();
      const sameDay = await get('api/me', session);
      expect(sameDay.headers['set-cookie']).toBeUndefined();
      clock.now += SESSION_REFRESH_MS;
      const nextDay = await get('api/me', session);
      expect(setCookieLine(nextDay, SESSION_COOKIE)).toBe(
        `${session}; Path=${BASE}; Max-Age=${SESSION_TTL_MS / 1000}; HttpOnly; SameSite=Lax`,
      );
      clock.now = T0 + SESSION_TTL_MS + DAY_MS - 1;
      expect(await me(session)).toMatchObject({ user: { name: 'Rani Wijaya' } });
    });

    it('answers a cookie that is no session as nobody', async () => {
      await start();
      expect(await me(`${SESSION_COOKIE}=made-up`)).toEqual({
        user: null,
        signInAvailable: true,
        themesAvailable: true,
      });
      expect((await get('api/me')).headers['cache-control']).toBe('no-store');
    });

    const logout = (session: string, headers: Record<string, string>): Promise<Reply> =>
      app.fastify.inject({
        method: 'POST',
        url: `${BASE}auth/logout`,
        headers: { cookie: session, ...headers },
      });

    it('signs out: deletes the session and clears the cookie', async () => {
      await start();
      const { session } = await signIn();
      const reply = await logout(session, { [LOGOUT_HEADER]: '1', origin: 'http://games.test' });
      expect(reply.statusCode).toBe(204);
      expect(setCookieLine(reply, SESSION_COOKIE)).toBe(
        `${SESSION_COOKIE}=; Path=${BASE}; Max-Age=0; HttpOnly; SameSite=Lax`,
      );
      expect(count('auth_sessions')).toBe(0);
      expect(await me(session)).toEqual({
        user: null,
        signInAvailable: true,
        themesAvailable: true,
      });
    });

    it('refuses a sign-out without our header or from another origin, and keeps the session', async () => {
      await start();
      const { session } = await signIn();
      expect((await logout(session, {})).statusCode).toBe(403);
      const foreign = { [LOGOUT_HEADER]: '1', origin: 'https://evil.example' };
      expect((await logout(session, foreign)).statusCode).toBe(403);
      expect((await get('auth/logout', session)).statusCode).toBe(404);
      expect(await me(session)).toMatchObject({ user: { name: 'Rani Wijaya' } });
    });

    it('lets a connection that carries the session cookie host a room as that user', async () => {
      await start();
      const { session } = await signIn();
      const { user } = (await me(session)) as { user: { id: string } };
      await app.listen();
      const port = (app.fastify.server.address() as AddressInfo).port;
      const connect = (cookie?: string) => {
        const socket = io(`http://127.0.0.1:${port}`, {
          path: `${BASE}socket.io`,
          forceNew: true,
          extraHeaders: cookie === undefined ? {} : { cookie },
        });
        closers.push(() => socket.disconnect());
        return socket;
      };
      const created = await new Promise<JoinAck & { ok: true }>((resolve) =>
        connect(session).emit('room:create', { name: 'Rani' }, resolve),
      );
      const joined = await new Promise<JoinAck & { ok: true }>((resolve) =>
        connect().emit('room:join', { code: created.code, name: 'Bimo' }, resolve),
      );
      expect(app.rooms.userOf(created.code, created.playerId)).toBe(user.id);
      expect(app.rooms.userOf(created.code, joined.playerId)).toBeNull();
    });
  });

  describe('GET api/history', () => {
    function hosted(id: string, hostUserId: string | null, startedAt: number): void {
      app
        .storage!.prepare(
          `INSERT INTO game_sessions (id, room_code, started_at, ended_at, mode, team_play, hints, round_count, host_user_id, final_result)
           VALUES (?, 'ABCD', ?, ?, 'balapan', 'serentak', 1, 3, ?, '{"secret":"result"}')`,
        )
        .run(id, startedAt, startedAt + 60_000, hostUserId);
      app
        .storage!.prepare(
          `INSERT INTO game_rounds (session_id, round_index, start_title, target_title, difficulty, timer_sec, ended_at, outcome)
           VALUES (?, 0, 'Alfa', 'Delta', 'medium', 120, ?, '{}')`,
        )
        .run(id, startedAt);
      app
        .storage!.prepare(
          "INSERT INTO game_players (session_id, player_id, display_name) VALUES (?, 'p1', 'Rani'), (?, 'p2', 'Bimo')",
        )
        .run(id, id);
    }

    it('is for signed-in users only', async () => {
      await start();
      const reply = await get('api/history');
      expect([reply.statusCode, reply.json()]).toEqual([401, { error: 'unauthenticated' }]);
    });

    it("lists the caller's hosted sessions as summaries and never anyone else's", async () => {
      await start();
      const rani = await signIn();
      answerWith(claimsFor({ sub: 'google-sub-2', email: 'bimo@example.com', name: 'Bimo' }));
      const bimo = await signIn();
      const idOf = async (session: string): Promise<string> =>
        ((await me(session)) as { user: { id: string } }).user.id;
      hosted('mine', await idOf(rani.session), T0);
      hosted('theirs', await idOf(bimo.session), T0 + 1);
      hosted('nobody', null, T0 + 2);

      const reply = await get('api/history', rani.session);
      expect(reply.headers['cache-control']).toBe('no-store');
      expect(reply.json()).toEqual({
        sessions: [
          {
            id: 'mine',
            roomCode: 'ABCD',
            startedAt: T0,
            endedAt: T0 + 60_000,
            mode: 'balapan',
            teamPlay: 'serentak',
            themeId: null,
            roundCount: 3,
            roundsPlayed: 1,
            players: 2,
          },
        ],
      });
      expect((await get('api/history', bimo.session)).json().sessions).toMatchObject([
        { id: 'theirs' },
      ]);
    });

    it('lists the newest 20 first', async () => {
      await start();
      const { session } = await signIn();
      const { user } = (await me(session)) as { user: { id: string } };
      for (let i = 0; i < 25; i++) hosted(`s${i}`, user.id, T0 + i);
      const ids = ((await get('api/history', session)).json().sessions as { id: string }[]).map(
        (s) => s.id,
      );
      expect(ids).toEqual(Array.from({ length: 20 }, (_, i) => `s${24 - i}`));
    });
  });
});
