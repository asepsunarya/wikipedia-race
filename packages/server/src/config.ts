import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type ServerConfig = {
  port: number;
  basePath: string;
  apiContact: string;
  poolsFile: string;
  clientDir: string | null;
};

const DEFAULT_PORT = 3001;
const DEFAULT_API_CONTACT = 'https://booster.id';
const DEFAULT_POOLS_FILE = fileURLToPath(new URL('../data/pools.json', import.meta.url));
const DEFAULT_CLIENT_DIR = fileURLToPath(new URL('../../client/dist', import.meta.url));

function normaliseBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').replace(/^\/+|\/+$/g, '');
  return trimmed === '' ? '/' : `/${trimmed}/`;
}

const PORT_MAX = 65_535;

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  const port = Number(raw);
  if (raw.trim() === '' || !Number.isInteger(port) || port < 1 || port > PORT_MAX)
    throw new Error(`PORT must be an integer between 1 and ${PORT_MAX}, got "${raw}"`);
  return port;
}

export function loadConfig(
  env: NodeJS.ProcessEnv,
  clientDir: string = DEFAULT_CLIENT_DIR,
): ServerConfig {
  return {
    port: parsePort(env.PORT),
    basePath: normaliseBasePath(env.BASE_PATH),
    apiContact: env.API_CONTACT ?? DEFAULT_API_CONTACT,
    poolsFile: env.POOLS_FILE ?? DEFAULT_POOLS_FILE,
    clientDir: existsSync(clientDir) ? clientDir : null,
  };
}
