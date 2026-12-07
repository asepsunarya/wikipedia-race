import fastifyStatic from '@fastify/static';
import Fastify, { LogController } from 'fastify';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import type { Rng } from '@wiki-sprint/shared';
import type { ServerConfig } from './config.js';
import type { Pools } from './pools/pools.js';
import { RoomStore } from './rooms/room-store.js';
import { attachTransport } from './transport/socket.js';

export type AppDeps = {
  config: ServerConfig;
  pools: Pools;
  now?: () => number;
  rng?: Rng;
  logger?: FastifyServerOptions['logger'];
};

export type App = {
  fastify: FastifyInstance;
  rooms: RoomStore;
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
    apiContact: config.apiContact,
    now,
    rng,
    log: fastify.log,
  });

  return {
    fastify,
    rooms,
    tick: () => {
      const failed = (code: string, error: unknown): void =>
        fastify.log.error({ err: error, code }, 'tick.failed');
      for (const code of rooms.tickAll(failed)) {
        try {
          transport.broadcast(code);
        } catch (error) {
          failed(code, error);
        }
      }
    },
    sweep: () => {
      for (const code of rooms.sweep()) transport.closeRoom(code);
    },
    listen: () => fastify.listen({ port: config.port, host: config.host }),
    close: async () => {
      await io.close();
      await fastify.close();
    },
  };
}
