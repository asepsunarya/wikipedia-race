const NAME_KEY = 'wiki-sprint:name';
const ROOM_KEY_PREFIX = 'wiki-sprint:room:';

/** Credentials older than this are of a room the server no longer keeps. */
export const CREDENTIALS_MAX_AGE_MS = 12 * 60 * 60_000;

export type Credentials = { code: string; playerId: string; secret: string };

type Stored = { playerId: string; secret: string; savedAt: number };

function isStored(value: unknown): value is Stored {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.playerId === 'string' &&
    typeof record.secret === 'string' &&
    typeof record.savedAt === 'number'
  );
}

function read(key: string): Stored | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isStored(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Removes every room entry that cannot belong to a live room: unreadable, too old, or saved
 * "in the future", which only a clock set back or a planted value can produce.
 */
function dropExpired(now: number): void {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  for (const key of keys) {
    if (key === null || !key.startsWith(ROOM_KEY_PREFIX)) continue;
    const stored = read(key);
    const age = stored === null ? null : now - stored.savedAt;
    if (age === null || age < 0 || age >= CREDENTIALS_MAX_AGE_MS) localStorage.removeItem(key);
  }
}

export function loadName(): string {
  return localStorage.getItem(NAME_KEY) ?? '';
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name);
}

/**
 * The seat this device holds in room `code`, kept on the device so that closing the tab
 * does not lose it. A second tab of the same browser is the same player.
 */
export function loadCredentials(code: string): Credentials | null {
  dropExpired(Date.now());
  const stored = read(ROOM_KEY_PREFIX + code);
  return stored === null ? null : { code, playerId: stored.playerId, secret: stored.secret };
}

export function saveCredentials(credentials: Credentials): void {
  const stored: Stored = {
    playerId: credentials.playerId,
    secret: credentials.secret,
    savedAt: Date.now(),
  };
  localStorage.setItem(ROOM_KEY_PREFIX + credentials.code, JSON.stringify(stored));
}

export function clearCredentials(code: string): void {
  localStorage.removeItem(ROOM_KEY_PREFIX + code);
}
