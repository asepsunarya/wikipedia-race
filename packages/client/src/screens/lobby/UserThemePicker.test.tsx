import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectView } from '@wiki-sprint/shared';
import type { ClientView, SessionSettings, UserThemeSummary } from '@wiki-sprint/shared';
import { T0, lobby } from '@wiki-sprint/shared/testkit';
import { useAccount } from '../../state/account';
import type { ClientAck } from '../../state/connection';
import { useSession } from '../../state/store';
import { settingsNoticeText, t } from '../../text/id';
import { SettingsPanel } from './SettingsPanel';

const BASE = 'https://games.test/play/sprint-wiki/';
const KULINER: UserThemeSummary = {
  id: 'u:3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b',
  name: 'Kuliner Nusantara',
  description: 'Makanan dari berbagai daerah.',
  articleCount: 12,
  owner: 'Sari Dewi',
  mine: false,
};
const GUNUNG: UserThemeSummary = {
  id: 'u:7a1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
  name: 'Gunung Api',
  description: '',
  articleCount: 8,
  owner: 'Bimo',
  mine: true,
};
const RANI = { id: 'u1', name: 'Rani Wijaya', givenName: 'Rani' };

const cleanups: (() => void)[] = [];
let requests: string[] = [];
let sent: SessionSettings[] = [];
let answers: ((ack: ClientAck) => void)[] = [];

const viewWith = (settings: Partial<SessionSettings> = {}, themeName: string | null = null) =>
  selectView({ ...lobby(['Rani', 'Bimo'], settings), themeName }, 'rani', T0);

/** The theme list of a server: `mine=1` gives the asker's own, `q` filters by name. */
function serveThemes(me: { user: typeof RANI | null; themesAvailable: boolean }, fail = false) {
  vi.stubGlobal('fetch', async (input: URL | string) => {
    const url = new URL(String(input));
    requests.push(url.pathname.replace('/play/sprint-wiki/', '') + url.search);
    if (url.pathname.endsWith('api/me')) return Response.json({ ...me, signInAvailable: false });
    if (fail) return new Response('{}', { status: 500 });
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const themes = [KULINER, GUNUNG]
      .filter((theme) => theme.name.toLowerCase().includes(q))
      .filter((theme) => url.searchParams.get('mine') !== '1' || theme.mine);
    return Response.json({ themes, nextCursor: null });
  });
}

async function mount(view: ClientView) {
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;
  await act(async () => {
    root = createRoot(container);
    root.render(<SettingsPanel view={view} />);
  });
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const chooser = () => container.querySelector<HTMLSelectElement>('[data-testid="theme"] select')!;
  const setValue = (input: HTMLElement, proto: object, value: string, event: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event(event, { bubbles: true }));
    });
  return {
    container,
    chooser,
    options: () => [...chooser().options].map((option) => option.textContent),
    choose: (label: string) =>
      setValue(
        chooser(),
        HTMLSelectElement.prototype,
        [...chooser().options].find((option) => option.textContent === label)!.value,
        'change',
      ),
    picker: () => container.querySelector<HTMLElement>('[data-testid="theme-picker"]'),
    rows: () =>
      [...container.querySelectorAll('[data-testid="theme-row"]')].map((row) => row.textContent),
    search: (text: string) =>
      setValue(
        container.querySelector<HTMLInputElement>('input[type="search"]')!,
        HTMLInputElement.prototype,
        text,
        'input',
      ),
    click: (element: Element) => act(async () => (element as HTMLElement).click()),
    use: (name: string) =>
      container.querySelector(`[aria-label="${t.settings.themeUseLabel(name)}"]`)!,
    hint: () => container.querySelector('[data-testid="theme-hint"]')!.textContent,
    show: (next: ClientView) => act(async () => root.render(<SettingsPanel view={next} />)),
  };
}

/** Lets a list request, and the pause before a search, run their course. */
const settle = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const themeRequests = () => requests.filter((url) => url.startsWith('api/themes'));

describe('the lobby chooser for themes made by people', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    requests = [];
    sent = [];
    answers = [];
    vi.spyOn(document, 'baseURI', 'get').mockReturnValue(BASE);
    useAccount.setState({ user: null, signInAvailable: false, themesAvailable: false });
    const original = useSession.getState().send;
    useSession.setState({
      themes: [],
      send: (async (_name: string, payload: { settings: SessionSettings }) => {
        sent.push(payload.settings);
        return new Promise<ClientAck>((resolve) => answers.push(resolve));
      }) as typeof original,
    });
    cleanups.push(() => useSession.setState({ send: original }));
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('offers nothing of the kind when the server keeps no such themes', async () => {
    serveThemes({ user: null, themesAvailable: false });
    const panel = await mount(viewWith());
    await settle();
    expect(panel.options()).toEqual([t.settings.themeMixed]);
    expect(panel.container.textContent).not.toContain('Tema buatan pengguna');
    expect(themeRequests()).toEqual([]);
  });

  it('offers nothing of the kind when the server does not say', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const panel = await mount(viewWith());
    await settle();
    expect(panel.options()).toEqual([t.settings.themeMixed]);
  });

  it('puts the entry last and opens a list a signed-out host can search and choose from', async () => {
    serveThemes({ user: null, themesAvailable: true });
    const panel = await mount(viewWith());
    await settle();
    expect(panel.options()).toEqual([t.settings.themeMixed, 'Tema buatan pengguna…']);
    expect(panel.picker()).toBeNull();

    await panel.choose('Tema buatan pengguna…');
    await settle();
    expect(panel.chooser().value).toBe('');
    expect(sent).toEqual([]);
    expect(themeRequests()).toEqual(['api/themes']);
    expect(panel.rows()).toEqual([
      `Kuliner NusantaraMakanan dari berbagai daerah.12 artikel · oleh Sari Dewi${t.settings.themeUse}`,
      `Gunung Api8 artikel · oleh Bimo${t.settings.themeUse}`,
    ]);
    expect(panel.picker()!.querySelector('input[type="checkbox"]')).toBeNull();

    await panel.search('gun');
    await panel.search('gunu');
    await settle(100);
    expect(themeRequests()).toEqual(['api/themes']);
    await settle(300);
    expect(themeRequests()).toEqual(['api/themes', 'api/themes?q=gunu']);
    expect(panel.rows()).toHaveLength(1);

    await panel.click(panel.use('Gunung Api'));
    expect(sent.map((settings) => settings.theme)).toEqual([GUNUNG.id]);
    expect(panel.picker()).toBeNull();
    // Shown by name before the server confirms it, and after.
    expect(panel.chooser().selectedOptions[0]!.textContent).toBe('Gunung Api');
    await act(async () => answers.shift()!({ ok: true }));
    await panel.show(viewWith({ theme: GUNUNG.id }, 'Gunung Api'));
    expect(panel.chooser().selectedOptions[0]!.textContent).toBe('Gunung Api');
    expect(panel.hint()).toBe(
      'Tema buatan pengguna: tingkat kesulitan hanya mengatur waktu dan aturan ronde.',
    );
    expect(panel.options()).toEqual([t.settings.themeMixed, 'Gunung Api', 'Tema buatan pengguna…']);
  });

  it('lets a signed-in host narrow the list to their own themes', async () => {
    serveThemes({ user: RANI, themesAvailable: true });
    const panel = await mount(viewWith());
    await settle();
    await panel.choose('Tema buatan pengguna…');
    await settle();
    const mine = panel.picker()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(mine.closest('label')!.textContent).toBe('Tema saya');
    await panel.click(mine);
    await settle();
    expect(themeRequests()).toEqual(['api/themes', 'api/themes?mine=1']);
    expect(panel.rows()).toHaveLength(1);
  });

  it('never asks for the next page of one search with the words of another', async () => {
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const url = new URL(String(input));
      requests.push(url.pathname.replace('/play/sprint-wiki/', '') + url.search);
      if (url.pathname.endsWith('api/me'))
        return Response.json({ user: null, signInAvailable: false, themesAvailable: true });
      const page = url.searchParams.get('cursor') === null ? KULINER : GUNUNG;
      return Response.json({
        themes: [page],
        nextCursor:
          url.searchParams.get('cursor') === null ? '5_7a1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e' : null,
      });
    });
    const panel = await mount(viewWith());
    await settle();
    await panel.choose('Tema buatan pengguna…');
    await settle();
    const more = () =>
      [...panel.picker()!.querySelectorAll('button')].find(
        (button) => button.textContent === t.settings.themeMore,
      );
    expect(more()).toBeDefined();

    // Typing starts a new search; until its list is there, there is no next page to ask for.
    await panel.search('gunung');
    expect(more()).toBeUndefined();
    await settle(350);
    expect(themeRequests()).toEqual(['api/themes', 'api/themes?q=gunung']);
    await panel.click(more()!);
    await settle();
    expect(themeRequests().at(-1)).toBe(
      'api/themes?q=gunung&cursor=5_7a1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
    );
    expect(panel.rows()).toHaveLength(2);
    expect(more()).toBeUndefined();
  });

  it('says so when no theme matches or the list cannot be loaded, and closes without a change', async () => {
    serveThemes({ user: null, themesAvailable: true });
    const panel = await mount(viewWith());
    await settle();
    await panel.choose('Tema buatan pengguna…');
    await panel.search('tidak ada');
    await settle(350);
    expect(panel.picker()!.textContent).toContain(t.settings.themeNoResults);

    serveThemes({ user: null, themesAvailable: true }, true);
    await panel.search('gunung');
    await settle(350);
    expect(panel.picker()!.querySelector('[role="alert"]')!.textContent).toBe(
      t.settings.themeSearchFailed,
    );
    const close = [...panel.picker()!.querySelectorAll('button')].find(
      (button) => button.textContent === t.settings.themePickerClose,
    )!;
    await panel.click(close);
    expect(panel.picker()).toBeNull();
    expect(sent).toEqual([]);
  });

  it('tells the host to choose another theme when the one in the room is gone', () => {
    expect(settingsNoticeText('theme-unavailable')).toBe(
      'Tema ini sudah tidak tersedia. Pilih tema lain.',
    );
  });
});
