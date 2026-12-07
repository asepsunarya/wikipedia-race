import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  USER_THEME_SEARCH_MAX_CHARS,
  tidyText,
  userThemeInputSchema,
  userThemeProblem,
} from '@wiki-sprint/shared';
import type { AccountRoutes } from '../auth/routes.js';
import { LOGOUT_HEADER } from '../auth/routes.js';
import type { User } from '../auth/accounts.js';
import { RateLimiter } from '../auth/rate-limit.js';
import type { UserThemes } from './user-themes.js';

export const THEME_READ_RATE_LIMIT = 240;
export const THEME_WRITE_RATE_LIMIT = 20;
export const THEME_RATE_WINDOW_MS = 60_000;
/** Sixty titles of the longest kind, in JSON, fit several times over. */
const THEME_BODY_LIMIT_BYTES = 128 * 1024;

export type ThemeRoutesDeps = {
  basePath: string;
  /** The themes people made; null when the server runs without storage. */
  themes: UserThemes | null;
  accounts: Pick<AccountRoutes, 'userOf' | 'hasEmailIn'>;
  /** The address people open; a write from a page of another origin is refused. */
  publicUrl: URL | null;
  adminEmails: readonly string[];
  now: () => number;
};

const listQuerySchema = z.object({
  q: z.string().max(200).optional(),
  mine: z.literal('1').optional(),
  cursor: z
    .string()
    .regex(/^\d{1,16}_[0-9a-f-]{36}$/)
    .optional(),
});

type Handler = (request: FastifyRequest, reply: FastifyReply, themes: UserThemes) => unknown;

/**
 * Themes made by signed-in people: anyone may read them, their maker may change them. The
 * server keeps the titles it is given; whether an article exists is checked in the browser,
 * because the server never talks to Wikipedia.
 */
export function registerThemeRoutes(fastify: FastifyInstance, deps: ThemeRoutesDeps): void {
  const { accounts, publicUrl, adminEmails, now } = deps;
  const root = `${deps.basePath}api/themes`;
  const reads = new RateLimiter(THEME_READ_RATE_LIMIT, THEME_RATE_WINDOW_MS);
  const writes = new RateLimiter(THEME_WRITE_RATE_LIMIT, THEME_RATE_WINDOW_MS);

  const tooMany = (reply: FastifyReply): FastifyReply =>
    reply
      .code(429)
      .header('Retry-After', String(THEME_RATE_WINDOW_MS / 1000))
      .send({ error: 'rate-limited' });

  /** Every answer is for this visitor now; a store unavailable or a fault says so plainly. */
  const guarded =
    (handle: Handler) =>
    (request: FastifyRequest, reply: FastifyReply): unknown => {
      reply.header('Cache-Control', 'no-store');
      if (deps.themes === null) return reply.code(503).send({ error: 'unavailable' });
      if (!reads.allow(request.ip, now())) return tooMany(reply);
      try {
        return handle(request, reply, deps.themes);
      } catch (error) {
        fastify.log.error({ err: error }, 'themes.failed');
        return reply.code(500).send({ error: 'server-error' });
      }
    };

  /**
   * A write must come from this app's own page: it carries the header no other site can add
   * without consent, and an Origin, when the browser sends one, that is this server's.
   */
  function fromOwnPage(request: FastifyRequest): boolean {
    if (request.headers[LOGOUT_HEADER] !== '1') return false;
    const origin = request.headers.origin;
    if (origin === undefined) return true;
    if (publicUrl !== null) return origin === publicUrl.origin;
    return URL.canParse(origin) && new URL(origin).host === request.headers.host;
  }

  /** The signed-in user behind a write that may go ahead; otherwise the refusal is sent. */
  function writer(request: FastifyRequest, reply: FastifyReply): User | null {
    if (!fromOwnPage(request)) {
      void reply.code(403).send({ error: 'forbidden' });
      return null;
    }
    const user = accounts.userOf(request, reply);
    if (user === null) {
      void reply.code(401).send({ error: 'unauthenticated' });
      return null;
    }
    if (!writes.allow(user.id, now())) {
      void tooMany(reply);
      return null;
    }
    return user;
  }

  const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;
  const notFound = (reply: FastifyReply): FastifyReply =>
    reply.code(404).send({ error: 'not-found' });

  function parsedTheme(request: FastifyRequest, reply: FastifyReply) {
    const parsed = userThemeInputSchema.safeParse(request.body);
    if (parsed.success) return parsed.data;
    void reply.code(400).send({ error: 'invalid', problem: userThemeProblem(parsed.error.issues) });
    return null;
  }

  fastify.get(
    root,
    guarded((request, reply, themes) => {
      const query = listQuerySchema.safeParse(request.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid' });
      const user = accounts.userOf(request, reply);
      if (query.data.mine !== undefined && user === null)
        return reply.code(401).send({ error: 'unauthenticated' });
      return themes.list({
        search: [...tidyText(query.data.q ?? '')].slice(0, USER_THEME_SEARCH_MAX_CHARS).join(''),
        ownerId: query.data.mine === undefined ? null : (user?.id ?? null),
        viewerId: user?.id ?? null,
        cursor: query.data.cursor ?? null,
      });
    }),
  );

  fastify.get(
    `${root}/:id`,
    guarded((request, reply, themes) => {
      const theme = themes.find(idOf(request), accounts.userOf(request, reply)?.id ?? null);
      return theme ?? notFound(reply);
    }),
  );

  fastify.post(
    root,
    { bodyLimit: THEME_BODY_LIMIT_BYTES },
    guarded((request, reply, themes) => {
      const user = writer(request, reply);
      if (user === null) return reply;
      const input = parsedTheme(request, reply);
      if (input === null) return reply;
      const id = themes.create(user.id, input, now());
      if (id === null) return reply.code(409).send({ error: 'theme-limit' });
      fastify.log.info({ theme: id }, 'theme.created');
      return reply.code(201).send(themes.find(id, user.id));
    }),
  );

  fastify.put(
    `${root}/:id`,
    { bodyLimit: THEME_BODY_LIMIT_BYTES },
    guarded((request, reply, themes) => {
      const user = writer(request, reply);
      if (user === null) return reply;
      const id = idOf(request);
      const owner = themes.ownerOf(id);
      if (owner === null) return notFound(reply);
      if (owner !== user.id) return reply.code(403).send({ error: 'forbidden' });
      const input = parsedTheme(request, reply);
      if (input === null) return reply;
      themes.update(id, input, now());
      fastify.log.info({ theme: id }, 'theme.updated');
      return themes.find(id, user.id);
    }),
  );

  fastify.delete(
    `${root}/:id`,
    guarded((request, reply, themes) => {
      const user = writer(request, reply);
      if (user === null) return reply;
      const id = idOf(request);
      const owner = themes.ownerOf(id);
      if (owner === null) return notFound(reply);
      const asAdmin = owner !== user.id;
      if (asAdmin && !accounts.hasEmailIn(user.id, adminEmails))
        return reply.code(403).send({ error: 'forbidden' });
      themes.remove(id, now());
      fastify.log.info({ theme: id, asAdmin }, 'theme.deleted');
      return reply.code(204).send();
    }),
  );
}
