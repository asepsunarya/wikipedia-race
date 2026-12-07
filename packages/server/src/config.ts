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
  /** Where the SQLite file lives; `:memory:` keeps it in the process, null runs without storage. */
  databasePath: string | null;
  auth: AuthConfig;
  /** Verified account emails, in lower case, that may delete any theme a person made. */
  adminEmails: readonly string[];
};

/** What sign-in with Google needs; any part left out turns sign-in off, never the game. */
export type AuthConfig = {
  googleClientId: string | null;
  googleClientSecret: string | null;
  /** The address people open, base path included; the redirect URI is built from it. */
  publicUrl: URL | null;
  /** Signs the short-lived sign-in cookie; null means one is made up at boot. */
  sessionSecret: string | null;
};

const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PORT = 3001;
const DEFAULT_API_CONTACT = 'https://booster.id';
const DEFAULT_POOLS_FILE = fileURLToPath(new URL('../data/pools.json', import.meta.url));
const DEFAULT_THEMES_FILE = fileURLToPath(new URL('../data/themes.json', import.meta.url));
const DEFAULT_DATABASE_PATH = './data/wiki-sprint.db';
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

function optional(raw: string | undefined): string | null {
  const value = (raw ?? '').trim();
  return value === '' ? null : value;
}

function parsePublicUrl(raw: string | undefined, basePath: string): URL | null {
  const value = optional(raw);
  if (value === null) return null;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url === null || !['http:', 'https:'].includes(url.protocol) || url.search || url.hash)
    throw new Error(
      `PUBLIC_URL must be an http(s) address without query or fragment, got "${raw}"`,
    );
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  if (url.pathname !== basePath)
    throw new Error(
      `PUBLIC_URL must end with the base path "${basePath}", got the path "${url.pathname}"`,
    );
  return url;
}

export const SESSION_SECRET_MIN_CHARS = 32;

function parseSessionSecret(raw: string | undefined): string | null {
  const value = optional(raw);
  if (value !== null && value.length < SESSION_SECRET_MIN_CHARS)
    throw new Error(`SESSION_SECRET must be at least ${SESSION_SECRET_MIN_CHARS} characters`);
  return value;
}

function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email !== '');
}

export const NO_AUTH: AuthConfig = {
  googleClientId: null,
  googleClientSecret: null,
  publicUrl: null,
  sessionSecret: null,
};

export function loadConfig(
  env: NodeJS.ProcessEnv,
  clientDir: string = DEFAULT_CLIENT_DIR,
): ServerConfig {
  const basePath = normaliseBasePath(env.BASE_PATH);
  return {
    host: parseHost(env.HOST),
    port: parsePort(env.PORT),
    basePath,
    apiContact: parseApiContact(env.API_CONTACT),
    poolsFile: env.POOLS_FILE ?? DEFAULT_POOLS_FILE,
    themesFile: env.THEMES_FILE ?? DEFAULT_THEMES_FILE,
    clientDir: existsSync(clientDir) ? clientDir : null,
    databasePath: optional(env.DATABASE_PATH) ?? DEFAULT_DATABASE_PATH,
    auth: {
      googleClientId: optional(env.GOOGLE_CLIENT_ID),
      googleClientSecret: optional(env.GOOGLE_CLIENT_SECRET),
      publicUrl: parsePublicUrl(env.PUBLIC_URL, basePath),
      sessionSecret: parseSessionSecret(env.SESSION_SECRET),
    },
    adminEmails: parseAdminEmails(env.ADMIN_EMAILS),
  };
}
