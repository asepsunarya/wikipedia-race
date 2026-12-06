import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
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

export async function buildApp(deps: AppDeps): Promise<App> {
  const { config, pools } = deps;
  const now = deps.now ?? Date.now;
  const rng = deps.rng ?? Math.random;
  const fastify = Fastify({ logger: deps.logger ?? false, forceCloseConnections: true });
  const rooms = new RoomStore({ now, rng, newId: randomUUID });

  fastify.get(`${config.basePath}health`, () => ({ ok: true }));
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
      for (const code of rooms.tickAll()) transport.broadcast(code);
    },
    sweep: () => {
      for (const code of rooms.sweep()) transport.closeRoom(code);
    },
    listen: () => fastify.listen({ port: config.port, host: '0.0.0.0' }),
    close: async () => {
      await io.close();
      await fastify.close();
    },
  };
}
