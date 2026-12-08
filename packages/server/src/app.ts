import fastifyStatic from '@fastify/static';
import Fastify, { LogController } from 'fastify';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import type { Rng } from '@wiki-sprint/shared';
import type { ServerConfig } from './config.js';
import type { Pools } from './pools/pools.js';
import { combinedThemes } from './themes/themes.js';
import type { ThemeSource } from './themes/themes.js';
import { registerThemeRoutes } from './themes/routes.js';
import { UserThemes } from './themes/user-themes.js';
import { registerAccountRoutes } from './auth/routes.js';
import type { GoogleEndpoints } from './auth/google.js';
import { HistoryRecorder } from './history/recorder.js';
import { RoomStore } from './rooms/room-store.js';
import { openDatabase } from './storage/database.js';
import type { Database } from './storage/database.js';
import { attachTransport } from './transport/socket.js';

export type AppDeps = {
  config: ServerConfig;
  pools: Pools;
  /** The themes that ship with the game; themes people made join them when there is storage. */
  themes: ThemeSource;
  now?: () => number;
  rng?: Rng;
  logger?: FastifyServerOptions['logger'];
  /** Stands in for Google's addresses and the request to them, for tests. */
  google?: Partial<GoogleEndpoints> & { fetch?: typeof fetch };
};

export type App = {
  fastify: FastifyInstance;
  rooms: RoomStore;
  /** The open database, or null when the server runs without storage. */
  storage: Database | null;
  tick(): void;
  sweep(): void;
  listen(): Promise<string>;
  close(): Promise<void>;
};

/**
 * What the page may load: its own scripts, styles and fonts; article images from the Wikimedia
 * hosts the sanitiser allows (and the stylesheet's own data images); connections to this server
 * and to the Wikipedia API. A slip in the article sanitiser then cannot run or send anything.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: https://wikimedia.org https://*.wikimedia.org",
  "connect-src 'self' https://id.wikipedia.org",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/**
 * The database, or null with one warning when there is none to open: no path, a path that
 * cannot be written, or a Node without SQLite. The game runs the same either way.
 */
function openStorage(path: string | null, log: FastifyInstance['log']): Database | null {
  if (path === null) return null;
  try {
    return openDatabase(path);
  } catch (error) {
    log.warn(
      { err: error, path },
      'storage.unavailable: accounts and history are off, games run as usual',
    );
    return null;
  }
}

export async function buildApp(deps: AppDeps): Promise<App> {
  const { config, pools } = deps;
  const now = deps.now ?? Date.now;
  const rng = deps.rng ?? Math.random;
  const fastify = Fastify({
    logger: deps.logger ?? false,
    // The game logs its own events; the framework's request lines would carry addresses and codes.
    logController: new LogController({ disableRequestLogging: true }),
    forceCloseConnections: true,
  });
  const rooms = new RoomStore({ now, rng, newId: randomUUID });

  fastify.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    if (String(reply.getHeader('content-type') ?? '').startsWith('text/html'))
      reply.header('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    return payload;
  });
  fastify.get(`${config.basePath}health`, () => ({ ok: true }));
  const storage = openStorage(config.databasePath, fastify.log);
  const accounts = registerAccountRoutes(fastify, {
    basePath: config.basePath,
    auth: config.auth,
    db: storage,
    now,
    newId: randomUUID,
    google: deps.google,
  });
  const userThemes = storage === null ? null : new UserThemes(storage, randomUUID);
  registerThemeRoutes(fastify, {
    basePath: config.basePath,
    themes: userThemes,
    accounts,
    publicUrl: config.auth.publicUrl,
    adminEmails: config.adminEmails,
    now,
  });
  const themes =
    userThemes === null ? deps.themes : combinedThemes(deps.themes, userThemes.source());
  if (config.basePath !== '/') {
    // People type and paste the address without its slash; send them to the page, query and all.
    fastify.get(config.basePath.slice(0, -1), (request, reply) => {
      const query = request.url.indexOf('?');
      return reply.redirect(config.basePath + (query === -1 ? '' : request.url.slice(query)), 301);
    });
  }
  if (config.clientDir !== null) {
    await fastify.register(fastifyStatic, {
      root: config.clientDir,
      prefix: config.basePath,
      redirect: true,
    });
  }

  const io = new Server(fastify.server, {
    path: `${config.basePath}socket.io`,
    serveClient: false,
  });
  const transport = attachTransport(io, {
    rooms,
    pools,
    themes,
    apiContact: config.apiContact,
    now,
    rng,
    log: fastify.log,
    userIdOf: storage === null ? undefined : accounts.userIdOf,
    history:
      storage === null
        ? undefined
        : new HistoryRecorder(storage, { now, newId: randomUUID, log: fastify.log }),
  });

  return {
    fastify,
    rooms,
    storage,
    tick: () => {
      const failed = (code: string, error: unknown): void =>
        fastify.log.error({ err: error, code }, 'tick.failed');
      const ticked = rooms.tickAll(failed);
      // A round that ended in this tick starts its countdown; one that has run out moves on.
      transport.flush([...ticked, ...transport.advance(failed)], failed);
    },
    sweep: () => {
      for (const code of rooms.sweep()) transport.closeRoom(code);
    },
    listen: () => fastify.listen({ port: config.port, host: config.host }),
    close: async () => {
      await io.close();
      await fastify.close();
      storage?.close();
    },
  };
}
