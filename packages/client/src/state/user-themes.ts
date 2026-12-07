import { userThemeDetailSchema, userThemePageSchema } from '@wiki-sprint/shared';
import type { UserThemeDetail, UserThemeInput, UserThemePage } from '@wiki-sprint/shared';

/** Why the server did not do what was asked, in the words the screens explain. */
export type ThemeFailure =
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'limit'
  | 'rate-limited'
  | 'invalid'
  | 'unavailable';

export type ThemeResult<T> = { ok: true; value: T } | { ok: false; reason: ThemeFailure };

const FAILURES: Record<number, ThemeFailure> = {
  400: 'invalid',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not-found',
  409: 'limit',
  413: 'invalid',
  429: 'rate-limited',
};

/** The header every write carries; the server refuses a write without it. */
const WRITE_HEADERS = { 'X-Wiki-Sprint': '1' };

type Reader<T> = { safeParse(body: unknown): { success: true; data: T } | { success: false } };

async function call<T>(
  path: string,
  init: RequestInit,
  reader: Reader<T> | null,
): Promise<ThemeResult<T>> {
  try {
    const response = await fetch(new URL(path, document.baseURI), {
      credentials: 'same-origin',
      ...init,
    });
    if (!response.ok) return { ok: false, reason: FAILURES[response.status] ?? 'unavailable' };
    if (reader === null) return { ok: true, value: undefined as T };
    const parsed = reader.safeParse(await response.json());
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

const pathOf = (id: string): string => `api/themes/${encodeURIComponent(id)}`;

function write(method: 'POST' | 'PUT', theme: UserThemeInput): RequestInit {
  return {
    method,
    headers: { ...WRITE_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify(theme),
  };
}

export type ThemeListQuery = { search: string; mine: boolean; cursor: string | null };

/** A page of the themes people made, newest first; anyone may ask, signed in or not. */
export function listUserThemes(query: ThemeListQuery): Promise<ThemeResult<UserThemePage>> {
  const params = new URLSearchParams();
  if (query.search.trim() !== '') params.set('q', query.search.trim());
  if (query.mine) params.set('mine', '1');
  if (query.cursor !== null) params.set('cursor', query.cursor);
  const search = params.size === 0 ? '' : `?${params.toString()}`;
  return call(`api/themes${search}`, {}, userThemePageSchema);
}

export function loadUserTheme(id: string): Promise<ThemeResult<UserThemeDetail>> {
  return call(pathOf(id), {}, userThemeDetailSchema);
}

export function createUserTheme(theme: UserThemeInput): Promise<ThemeResult<UserThemeDetail>> {
  return call('api/themes', write('POST', theme), userThemeDetailSchema);
}

export function updateUserTheme(
  id: string,
  theme: UserThemeInput,
): Promise<ThemeResult<UserThemeDetail>> {
  return call(pathOf(id), write('PUT', theme), userThemeDetailSchema);
}

export function deleteUserTheme(id: string): Promise<ThemeResult<void>> {
  return call<void>(pathOf(id), { method: 'DELETE', headers: WRITE_HEADERS }, null);
}
