const NAME_KEY = 'wiki-sprint:name';
const ROOM_KEY = 'wiki-sprint:room';

export type Credentials = { code: string; playerId: string; secret: string };

function isCredentials(value: unknown): value is Credentials {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return ['code', 'playerId', 'secret'].every((key) => typeof record[key] === 'string');
}

export function loadName(): string {
  return localStorage.getItem(NAME_KEY) ?? '';
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name);
}

export function loadCredentials(): Credentials | null {
  const raw = sessionStorage.getItem(ROOM_KEY);
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isCredentials(parsed)) return null;
    return { code: parsed.code, playerId: parsed.playerId, secret: parsed.secret };
  } catch {
    return null;
  }
}

export function saveCredentials(credentials: Credentials): void {
  sessionStorage.setItem(ROOM_KEY, JSON.stringify(credentials));
}

export function clearCredentials(): void {
  sessionStorage.removeItem(ROOM_KEY);
}
