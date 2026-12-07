import { codeSchema } from '@wiki-sprint/shared';

export function inviteUrl(code: string, baseUri: string): string {
  return new URL('?room=' + code, baseUri).href;
}

export function socketPath(baseUri: string): string {
  return new URL('socket.io', baseUri).pathname;
}

export function normaliseCode(raw: string): string | null {
  const parsed = codeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function roomFromLocation(search: string): string | null {
  const room = new URLSearchParams(search).get('room');
  return room === null ? null : normaliseCode(room);
}
