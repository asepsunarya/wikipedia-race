import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccount } from '../state/account';
import { saveName } from '../state/identity';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { Home } from './Home';

const BASE = '/play/sprint-wiki/';
const RANI = { id: 'u1', name: 'Rani Wijaya', givenName: 'Rani', picture: 'https://lh3.test/a' };

type Me = { user: typeof RANI | null; signInAvailable: boolean; themesAvailable?: boolean };

const mounted: (() => void)[] = [];
let requests: { url: string; init: RequestInit | undefined }[] = [];
let reload: ReturnType<typeof vi.fn>;

/** The page at `search`, with a server that answers `api/me` with `me`. */
async function open(me: Me | 'unreachable', search = ''): Promise<HTMLElement> {
  reload = vi.fn();
  vi.stubGlobal('location', { pathname: BASE, search, reload });
  vi.spyOn(document, 'baseURI', 'get').mockReturnValue(`https://games.test${BASE}`);
  vi.stubGlobal('fetch', async (input: URL | string, init?: RequestInit) => {
    requests.push({ url: String(input), init });
    if (me === 'unreachable') throw new TypeError('Failed to fetch');
    if (String(input).endsWith('api/me')) return Response.json(me);
    if (String(input).includes('api/themes'))
      return Response.json({ themes: [], nextCursor: null });
    return new Response(null, { status: 204 });
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Home />));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

const account = (page: HTMLElement): HTMLElement | null =>
  page.querySelector('[data-testid="account"]');
const nameField = (page: HTMLElement): HTMLInputElement =>
  page.querySelector<HTMLInputElement>('#player-name')!;

describe('Home', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    requests = [];
    localStorage.clear();
    useAccount.setState({ user: null, signInAvailable: false, themesAvailable: false });
    useSession.setState({ invite: null, notice: null, online: true });
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows no sign-in control when the server cannot sign anyone in', async () => {
    const page = await open({ user: null, signInAvailable: false });
    expect(account(page)).toBeNull();
    expect(page.textContent).not.toContain(t.account.signIn);
    expect(page.textContent).toContain(t.home.create);
    expect(requests.map((r) => r.url)).toEqual([`https://games.test${BASE}api/me`]);
  });

  it('shows no sign-in control when the server does not answer', async () => {
    const page = await open('unreachable');
    expect(account(page)).toBeNull();
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it('offers sign-in as a plain link that comes back to this page', async () => {
    const page = await open({ user: null, signInAvailable: true });
    const link = account(page)!.querySelector('a')!;
    expect(link.textContent).toBe('Masuk dengan Google');
    expect(link.getAttribute('href')).toBe(`${BASE}auth/google?return=${encodeURIComponent(BASE)}`);
    expect(account(page)!.textContent).toContain(t.account.signInHint);
    expect(page.querySelector('script, iframe')).toBeNull();
    expect(nameField(page).value).toBe('');
  });

  it('keeps the invite in the address sign-in comes back to', async () => {
    useSession.setState({ invite: 'ABCD' });
    const page = await open({ user: null, signInAvailable: true }, '?room=ABCD');
    expect(account(page)!.querySelector('a')!.getAttribute('href')).toBe(
      `${BASE}auth/google?return=${encodeURIComponent(`${BASE}?room=ABCD`)}`,
    );
    expect(page.textContent).toContain('ABCD');
  });

  it('shows who is signed in, with a way out and no remote picture', async () => {
    const page = await open({ user: RANI, signInAvailable: true });
    expect(account(page)!.textContent).toContain(`${t.account.signedInAs}Rani Wijaya`);
    expect(account(page)!.querySelector('button')!.textContent).toBe('Keluar');
    expect(account(page)!.querySelector('a')).toBeNull();
    expect(page.querySelector('img')).toBeNull();
    expect(account(page)!.querySelector('.avatar')!.getAttribute('data-initial')).toBe('R');
  });

  it('offers the given name as nickname, and lets the player change it', async () => {
    const page = await open({ user: RANI, signInAvailable: true });
    const field = nameField(page);
    expect(field.value).toBe('Rani');
    expect(field.readOnly || field.disabled).toBe(false);
  });

  it('cuts a long given name to what a nickname may hold', async () => {
    const long = { ...RANI, givenName: 'Maharani Kusumawardhani' };
    const page = await open({ user: long, signInAvailable: true });
    expect(nameField(page).value).toBe('Maharani Kusumaw');
  });

  it('keeps the nickname remembered on this device over the given name', async () => {
    saveName('Ran');
    const page = await open({ user: RANI, signInAvailable: true });
    expect(nameField(page).value).toBe('Ran');
  });

  it('signs out with the header the server asks for, then reloads the page', async () => {
    const page = await open({ user: RANI, signInAvailable: true });
    await act(async () => account(page)!.querySelector('button')!.click());
    const post = requests.find((r) => r.url.endsWith('auth/logout'))!;
    expect(post.url).toBe(`https://games.test${BASE}auth/logout`);
    expect(post.init).toMatchObject({ method: 'POST', headers: { 'X-Wiki-Sprint': '1' } });
    expect(reload).toHaveBeenCalledOnce();
    expect(useAccount.getState().user).toBeNull();
  });

  it('offers the signed-in user their themes only when the server keeps themes', async () => {
    const without = await open({ user: RANI, signInAvailable: true });
    expect(account(without)!.textContent).not.toContain('Tema saya');
    const signedOut = await open({ user: null, signInAvailable: true, themesAvailable: true });
    expect(account(signedOut)!.textContent).not.toContain('Tema saya');
    const page = await open({ user: RANI, signInAvailable: true, themesAvailable: true });
    const [themes, signOut] = [...account(page)!.querySelectorAll('button')];
    expect([themes!.textContent, signOut!.textContent]).toEqual(['Tema saya', 'Keluar']);
  });

  it('opens the list of own themes in place of the home screen, and comes back with the name kept', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    saveName('Ran');
    const page = await open({ user: RANI, signInAvailable: true, themesAvailable: true });
    await act(async () => account(page)!.querySelector('button')!.click());
    expect(page.querySelector('[data-testid="my-themes"]')).not.toBeNull();
    expect(page.querySelector('#player-name')).toBeNull();
    expect(requests.at(-1)!.url).toBe(`https://games.test${BASE}api/themes?mine=1`);
    const back = [...page.querySelectorAll('button')].find(
      (button) => button.textContent === t.themes.back,
    )!;
    await act(async () => back.click());
    expect(page.querySelector('[data-testid="my-themes"]')).toBeNull();
    expect(nameField(page).value).toBe('Ran');
  });

  it('says so when a sign-in failed, clears the mark from the address and still offers the game', async () => {
    const replaced = vi.spyOn(history, 'replaceState').mockImplementation(() => {});
    const page = await open({ user: null, signInAvailable: true }, '?room=ABCD&masuk=gagal');
    expect(page.querySelector('[role="alert"]')!.textContent).toBe(t.account.signInFailed);
    expect(replaced).toHaveBeenCalledWith(null, '', `${BASE}?room=ABCD`);
    expect(account(page)!.querySelector('a')!.getAttribute('href')).toBe(
      `${BASE}auth/google?return=${encodeURIComponent(`${BASE}?room=ABCD`)}`,
    );
  });
});
