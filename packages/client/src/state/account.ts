import { create } from 'zustand';

export type AccountUser = { id: string; name: string; givenName: string | null };

export type AccountStore = {
  /** The signed-in user, or null: signed out, or the server has not answered yet. */
  user: AccountUser | null;
  /** The server can sign people in; false until it says so, so nothing is offered that fails. */
  signInAvailable: boolean;
  /** The server keeps themes made by people; false until it says so, like sign-in. */
  themesAvailable: boolean;
  /** Asks the server who is signed in. A failure leaves the page as for a signed-out visitor. */
  load(): Promise<void>;
  /** Signs out on the server; true once it is done. */
  signOut(): Promise<boolean>;
};

/** The query a failed sign-in comes back with. */
const FAILED_PARAM = 'masuk';
const NAME_MAX_CHARS = 16;

function readAccount(
  body: unknown,
): Pick<AccountStore, 'user' | 'signInAvailable' | 'themesAvailable'> | null {
  if (typeof body !== 'object' || body === null) return null;
  const { user, signInAvailable, themesAvailable: themes } = body as Record<string, unknown>;
  if (typeof signInAvailable !== 'boolean') return null;
  const themesAvailable = themes === true;
  if (typeof user !== 'object' || user === null)
    return { user: null, signInAvailable, themesAvailable };
  const { id, name, givenName } = user as Record<string, unknown>;
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  return {
    user: { id, name, givenName: typeof givenName === 'string' ? givenName : null },
    signInAvailable,
    themesAvailable,
  };
}

export const useAccount = create<AccountStore>()((set) => ({
  user: null,
  signInAvailable: false,
  themesAvailable: false,
  async load() {
    try {
      const response = await fetch(new URL('api/me', document.baseURI), {
        credentials: 'same-origin',
      });
      const account = response.ok ? readAccount(await response.json()) : null;
      if (account !== null) set(account);
    } catch {
      // No answer: the page stays as it is for a visitor who cannot sign in.
    }
  },
  async signOut() {
    try {
      const response = await fetch(new URL('auth/logout', document.baseURI), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Wiki-Sprint': '1' },
      });
      if (!response.ok) return false;
      set({ user: null });
      return true;
    } catch {
      return false;
    }
  },
}));

/**
 * The address that starts a sign-in and comes back to the page as it is now, invite included.
 * A plain link: the browser goes there itself, no script of Google's runs here.
 */
export function signInUrl(baseUri: string, page: { pathname: string; search: string }): string {
  const here = new URLSearchParams(page.search);
  here.delete(FAILED_PARAM);
  const query = here.size === 0 ? '' : `?${here.toString()}`;
  const url = new URL('auth/google', baseUri);
  url.searchParams.set('return', page.pathname + query);
  return url.pathname + url.search;
}

/** Whether the page was opened by a sign-in that failed. */
export function signInFailed(search: string): boolean {
  return new URLSearchParams(search).get(FAILED_PARAM) === 'gagal';
}

/** The address of the page without the mark of a failed sign-in. */
export function withoutSignInMark(page: { pathname: string; search: string }): string {
  const query = new URLSearchParams(page.search);
  query.delete(FAILED_PARAM);
  return page.pathname + (query.size === 0 ? '' : `?${query.toString()}`);
}

/** A nickname to offer a signed-in user: their given name, cut to what a nickname may hold. */
export function suggestedName(user: AccountUser): string {
  const source = (user.givenName ?? user.name.trim().split(/\s+/)[0] ?? '').trim();
  return [...source].slice(0, NAME_MAX_CHARS).join('').trim();
}
