import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthConfig } from '../config.js';
import { hostedSessions } from '../history/recorder.js';
import type { Database } from '../storage/database.js';
import { Accounts, SESSION_TTL_MS } from './accounts.js';
import type { User } from './accounts.js';
import { readCookie, serializeCookie, sign, unsign } from './cookies.js';
import { GOOGLE_ENDPOINTS, authorizeUrl, exchangeCode, randomToken } from './google.js';
import type { GoogleClient, GoogleEndpoints } from './google.js';
import { RateLimiter } from './rate-limit.js';

export const SESSION_COOKIE = 'wiki_sprint_session';
export const STATE_COOKIE = 'wiki_sprint_oauth';
/** The header a page must add to sign out; another site cannot add it without our consent. */
export const LOGOUT_HEADER = 'x-wiki-sprint';
/** How long someone may take on Google's pages before the attempt is void. */
export const STATE_TTL_MS = 10 * 60 * 1000;
export const AUTH_RATE_LIMIT = 30;
export const AUTH_RATE_WINDOW_MS = 60_000;
/** The query a failed sign-in comes back with, for the page to say so. */
export const SIGN_IN_FAILED_QUERY = ['masuk', 'gagal'] as const;

const RETURN_MAX_CHARS = 512;

export type AccountRoutesDeps = {
  basePath: string;
  auth: AuthConfig;
  db: Database | null;
  now: () => number;
  newId: () => string;
  google?: Partial<GoogleEndpoints> & { fetch?: typeof fetch };
};

export type AccountRoutes = {
  signInAvailable: boolean;
  /**
   * The signed-in user a request comes from, or null. Given the reply, a session due for it
   * gets its cookie pushed out again. Never throws.
   */
  userOf(request: FastifyRequest, reply?: FastifyReply): User | null;
  /** Whether a user's verified email is one of the given addresses, compared in lower case. */
  hasEmailIn(userId: string, emails: readonly string[]): boolean;
  /** The signed-in user a `Cookie` header stands for, or null. Never throws. */
  userIdOf(cookieHeader: string | undefined): string | null;
};

const startQuerySchema = z.object({ return: z.string().max(RETURN_MAX_CHARS).optional() });
const callbackQuerySchema = z.object({
  code: z.string().min(1).max(2048),
  state: z.string().min(1).max(128),
});
const stateCookieSchema = z.object({
  state: z.string().min(1),
  verifier: z.string().min(1),
  returnTo: z.string().min(1),
  expiresAt: z.number(),
});

/**
 * Where to go back to after signing in: only a path of this app, as a path. Anything that
 * names another origin, or leaves the base path, becomes the home page.
 */
export function safeReturnPath(raw: string | undefined, basePath: string): string {
  if (raw === undefined || !raw.startsWith(basePath) || /[\\\p{Cc}]/u.test(raw)) return basePath;
  const origin = 'http://app.invalid';
  if (!URL.canParse(raw, origin)) return basePath;
  const url = new URL(raw, origin);
  if (url.origin !== origin || !url.pathname.startsWith(basePath)) return basePath;
  // Dot segments can collapse into a leading "//", which a browser reads as another host.
  if (url.pathname.startsWith('//')) return basePath;
  return url.pathname + url.search;
}

function withFailure(path: string): string {
  const url = new URL(path, 'http://app.invalid');
  url.searchParams.set(...SIGN_IN_FAILED_QUERY);
  return url.pathname + url.search;
}

export function registerAccountRoutes(
  fastify: FastifyInstance,
  deps: AccountRoutesDeps,
): AccountRoutes {
  const { basePath, auth, db, now } = deps;
  const accounts = db === null ? null : new Accounts(db, deps.newId);
  const { googleClientId, googleClientSecret, publicUrl } = auth;
  const configured = googleClientId !== null && googleClientSecret !== null && publicUrl !== null;
  if (googleClientId !== null && googleClientSecret !== null && publicUrl === null)
    fastify.log.warn('auth.disabled: PUBLIC_URL is not set, so sign-in with Google stays off');
  const signInAvailable = configured && accounts !== null;
  const secure = publicUrl?.protocol === 'https:';

  function sessionUser(request: FastifyRequest, reply?: FastifyReply): User | null {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (accounts === null || token === null) return null;
    try {
      const found = accounts.findSession(token, now());
      if (found?.refreshed && reply !== undefined) setSessionCookie(reply, token);
      return found?.user ?? null;
    } catch (error) {
      fastify.log.error({ err: error }, 'auth.lookup-failed');
      return null;
    }
  }

  function setSessionCookie(reply: FastifyReply, token: string): void {
    reply.header(
      'Set-Cookie',
      serializeCookie(SESSION_COOKIE, token, {
        path: basePath,
        secure,
        maxAgeSec: token === '' ? 0 : SESSION_TTL_MS / 1000,
      }),
    );
  }

  fastify.get(`${basePath}api/me`, (request, reply) => {
    const user = sessionUser(request, reply);
    reply.header('Cache-Control', 'no-store');
    return {
      user:
        user === null
          ? null
          : { id: user.id, name: user.name, givenName: user.givenName, picture: user.picture },
      signInAvailable,
      themesAvailable: db !== null,
    };
  });

  fastify.get(`${basePath}api/history`, (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (db === null) return reply.code(503).send({ error: 'unavailable' });
    const user = sessionUser(request);
    if (user === null) return reply.code(401).send({ error: 'unauthenticated' });
    return { sessions: hostedSessions(db, user.id) };
  });

  if (signInAvailable) {
    const client: GoogleClient = {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      redirectUri: new URL('auth/google/callback', publicUrl).href,
      endpoints: {
        authorizeUrl: deps.google?.authorizeUrl ?? GOOGLE_ENDPOINTS.authorizeUrl,
        tokenUrl: deps.google?.tokenUrl ?? GOOGLE_ENDPOINTS.tokenUrl,
      },
      fetch: deps.google?.fetch ?? fetch,
    };
    let secret = auth.sessionSecret;
    if (secret === null) {
      secret = randomBytes(32).toString('hex');
      fastify.log.warn(
        'auth.session-secret: SESSION_SECRET is not set; one was made up for this run, so a sign-in under way when the server restarts has to start again',
      );
    }
    const stateSecret = secret;
    const limiter = new RateLimiter(AUTH_RATE_LIMIT, AUTH_RATE_WINDOW_MS);
    /** States already spent, until they would have run out anyway. */
    const spent = new Map<string, number>();
    const statePath = `${basePath}auth/`;

    const limited = (request: FastifyRequest, reply: FastifyReply): boolean => {
      if (limiter.allow(request.ip, now())) return false;
      void reply.code(429).header('Retry-After', String(AUTH_RATE_WINDOW_MS / 1000));
      void reply.send({ error: 'rate-limited' });
      return true;
    };

    const stateCookie = (value: string): string =>
      serializeCookie(STATE_COOKIE, value, {
        path: statePath,
        secure,
        maxAgeSec: value === '' ? 0 : STATE_TTL_MS / 1000,
      });

    fastify.get(`${basePath}auth/google`, (request, reply) => {
      if (limited(request, reply)) return reply;
      const query = startQuerySchema.safeParse(request.query);
      const returnTo = safeReturnPath(query.success ? query.data.return : undefined, basePath);
      const state = randomToken();
      const verifier = randomToken();
      const cookie = sign(
        { state, verifier, returnTo, expiresAt: now() + STATE_TTL_MS },
        stateSecret,
      );
      return reply
        .header('Set-Cookie', stateCookie(cookie))
        .header('Cache-Control', 'no-store')
        .redirect(authorizeUrl(client, state, verifier), 302);
    });

    fastify.get(`${basePath}auth/google/callback`, async (request, reply) => {
      if (limited(request, reply)) return reply;
      reply.header('Cache-Control', 'no-store');
      const at = now();
      for (const [state, expiresAt] of spent) if (expiresAt <= at) spent.delete(state);

      const raw = readCookie(request.headers.cookie, STATE_COOKIE);
      const pending = stateCookieSchema.safeParse(raw === null ? null : unsign(raw, stateSecret));
      const attempt = pending.success && pending.data.expiresAt > at ? pending.data : null;
      const fail = (reason: string): FastifyReply => {
        fastify.log.info({ reason }, 'auth.sign-in-failed');
        return reply
          .header('Set-Cookie', stateCookie(''))
          .redirect(withFailure(attempt?.returnTo ?? basePath), 302);
      };

      const query = callbackQuerySchema.safeParse(request.query);
      if (attempt === null) return fail('no-state');
      if (!query.success) return fail('refused');
      if (query.data.state !== attempt.state || spent.has(attempt.state)) return fail('bad-state');
      spent.set(attempt.state, attempt.expiresAt);

      const exchanged = await exchangeCode(client, query.data.code, attempt.verifier, at);
      if (!exchanged.ok) return fail(exchanged.reason);
      let token: string;
      try {
        token = accounts.createSession(accounts.upsertUser(exchanged.profile, at), at);
      } catch (error) {
        fastify.log.error({ err: error }, 'auth.store-failed');
        return fail('storage');
      }
      fastify.log.info('auth.signed-in');
      return reply
        .header('Set-Cookie', [
          stateCookie(''),
          serializeCookie(SESSION_COOKIE, token, {
            path: basePath,
            secure,
            maxAgeSec: SESSION_TTL_MS / 1000,
          }),
        ])
        .redirect(attempt.returnTo, 302);
    });

    fastify.post(`${basePath}auth/logout`, (request, reply) => {
      if (limited(request, reply)) return reply;
      const origin = request.headers.origin;
      if (
        request.headers[LOGOUT_HEADER] !== '1' ||
        (origin !== undefined && origin !== publicUrl.origin)
      )
        return reply.code(403).send({ error: 'forbidden' });
      const token = readCookie(request.headers.cookie, SESSION_COOKIE);
      if (token !== null) {
        try {
          accounts.deleteSession(token);
        } catch (error) {
          fastify.log.error({ err: error }, 'auth.logout-failed');
          return reply.code(500).send({ error: 'server-error' });
        }
      }
      setSessionCookie(reply, '');
      return reply.code(204).send();
    });
  }

  return {
    signInAvailable,
    userOf: sessionUser,
    hasEmailIn(userId, emails) {
      if (accounts === null || emails.length === 0) return false;
      try {
        const email = accounts.emailOf(userId)?.toLowerCase();
        return email !== undefined && emails.includes(email);
      } catch (error) {
        fastify.log.error({ err: error }, 'auth.lookup-failed');
        return false;
      }
    },
    userIdOf(cookieHeader) {
      const token = readCookie(cookieHeader, SESSION_COOKIE);
      if (accounts === null || token === null) return null;
      try {
        return accounts.findSession(token, now())?.user.id ?? null;
      } catch (error) {
        fastify.log.error({ err: error }, 'auth.lookup-failed');
        return null;
      }
    },
  };
}
