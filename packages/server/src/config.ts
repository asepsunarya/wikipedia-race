import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type ServerConfig = {
  host: string;
  port: number;
  basePath: string;
  apiContact: string;
  poolsFile: string;
  themesFile: string;
  clientDir: string | null;
};

const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PORT = 3001;
const DEFAULT_API_CONTACT = 'https://booster.id';
const DEFAULT_POOLS_FILE = fileURLToPath(new URL('../data/pools.json', import.meta.url));
const DEFAULT_THEMES_FILE = fileURLToPath(new URL('../data/themes.json', import.meta.url));
const DEFAULT_CLIENT_DIR = fileURLToPath(new URL('../../client/dist', import.meta.url));

function normaliseBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').replace(/^\/+|\/+$/g, '');
  return trimmed === '' ? '/' : `/${trimmed}/`;
}

const PORT_MAX = 65_535;

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > PORT_MAX)
    throw new Error(`PORT must be an integer between 1 and ${PORT_MAX}, got "${raw}"`);
  return port;
}

function parseHost(raw: string | undefined): string {
  if (raw === undefined) return DEFAULT_HOST;
  if (raw.trim() === '') throw new Error('HOST must name an address to listen on, got ""');
  return raw.trim();
}

/** Printable Latin-1: every browser can send it in a header; anything else makes fetch throw. */
const HEADER_SAFE = /^[\x20-\x7E\xA0-\xFF]+$/;

function parseApiContact(raw: string | undefined): string {
  if (raw === undefined) return DEFAULT_API_CONTACT;
  const contact = raw.trim();
  if (contact === '' || !HEADER_SAFE.test(contact))
    throw new Error(
      `API_CONTACT must be a non-empty contact in Latin-1 characters only, got "${raw}"`,
    );
  return contact;
}

export function loadConfig(
  env: NodeJS.ProcessEnv,
  clientDir: string = DEFAULT_CLIENT_DIR,
): ServerConfig {
  return {
    host: parseHost(env.HOST),
    port: parsePort(env.PORT),
    basePath: normaliseBasePath(env.BASE_PATH),
    apiContact: parseApiContact(env.API_CONTACT),
    poolsFile: env.POOLS_FILE ?? DEFAULT_POOLS_FILE,
    themesFile: env.THEMES_FILE ?? DEFAULT_THEMES_FILE,
    clientDir: existsSync(clientDir) ? clientDir : null,
  };
}
