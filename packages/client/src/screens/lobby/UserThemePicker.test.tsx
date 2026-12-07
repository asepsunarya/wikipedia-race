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
  icon: 'makanan',
  mine: false,
};
const GUNUNG: UserThemeSummary = {
  id: 'u:7a1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
  name: 'Gunung Api',
  description: '',
  articleCount: 8,
  owner: 'Bimo',
  icon: 'roket',
  mine: true,
};
const RANI = { id: 'u1', name: 'Rani Wijaya', givenName: 'Rani' };

const cleanups: (() => void)[] = [];
let requests: string[] = [];
let sent: SessionSettings[] = [];
let answers: ((ack: ClientAck) => void)[] = [];

const viewWith = (settings: Partial<SessionSettings> = {}, themeName: string | null = null) =>
  selectView({ ...lobby(['Rani', 'Bimo'], settings), themeName }, 'rani', T0);

type Me = { user: typeof RANI | null; themesAvailable: boolean };
const VISITOR: Me = { user: null, themesAvailable: true };

function record(input: URL | string): URL {
  const url = new URL(String(input));
  requests.push(url.pathname.replace('/play/sprint-wiki/', '') + url.search);
  return url;
}

/** The theme list of a server: `mine=1` gives the asker's own, `q` filters by name. */
function serveThemes(me: Me, fail = false) {
  vi.stubGlobal('fetch', async (input: URL | string) => {
    const url = record(input);
    if (url.pathname.endsWith('api/me')) return Response.json({ ...me, signInAvailable: false });
    if (fail) return new Response('{}', { status: 500 });
    const one = [KULINER, GUNUNG].find((theme) =>
      decodeURIComponent(url.pathname).endsWith(`/${theme.id}`),
    );
    if (one !== undefined) return Response.json({ ...one, articles: [] });
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const themes = [KULINER, GUNUNG]
      .filter((theme) => theme.name.toLowerCase().includes(q))
      .filter((theme) => url.searchParams.get('mine') !== '1' || theme.mine);
    return Response.json({ themes, nextCursor: null });
  });
}

const numbered = (from: number, count: number): UserThemeSummary[] =>
  Array.from({ length: count }, (_, index) => ({
    ...KULINER,
    id: `u:00000000-0000-4000-8000-${String(from + index).padStart(12, '0')}`,
    name: `Tema ${from + index}`,
  }));

/**
 * A server with three pages of themes, two to a page. Each page after the first waits until the
 * test lets it through, as an answer or as a failure.
 */
function servePages() {
  const pages = [numbered(1, 2), numbered(3, 2), numbered(5, 2)];
  const held: ((response: Response) => void)[] = [];
  vi.stubGlobal('fetch', async (input: URL | string) => {
    const url = record(input);
    if (url.pathname.endsWith('api/me'))
      return Response.json({ ...VISITOR, signInAvailable: false });
    const index = Number(url.searchParams.get('cursor')?.split('_')[0] ?? 0);
    const page = Response.json({
      themes: pages[index],
      nextCursor: index + 1 < pages.length ? `${index + 1}_${KULINER.id.slice(2)}` : null,
    });
    if (index === 0) return page;
    return new Promise<Response>((resolve) =>
      held.push((response) => resolve(response.ok ? page : response)),
    );
  });
  const answer = (response: Response) => act(async () => held.shift()!(response));
  return {
    held,
    arrive: () => answer(new Response('{}')),
    fail: () => answer(new Response('{}', { status: 500 })),
  };
}

/** Stands in for the browser's observer: the test says when the end of the list is in view. */
function fakeObserver() {
  type Watch = { callback: IntersectionObserverCallback; root: unknown; target: Element | null };
  const live = new Set<Watch>();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly watch: Watch;
      constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
        this.watch = { callback, root: options.root, target: null };
      }
      observe(target: Element): void {
        this.watch.target = target;
        live.add(this.watch);
      }
      disconnect(): void {
        live.delete(this.watch);
      }
    },
  );
  return {
    live,
    /** The end of the list scrolls into view, for every observer still watching it. */
    reachEnd: () =>
      act(async () => {
        for (const watch of [...live])
          watch.callback(
            [{ isIntersecting: true, target: watch.target } as IntersectionObserverEntry],
            {} as IntersectionObserver,
          );
      }),
  };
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
  const click = (element: Element) => act(async () => (element as HTMLElement).click());
  const button = (within: ParentNode, label: string) =>
    [...within.querySelectorAll('button')].find((each) => each.textContent === label);
  const dialog = () => container.querySelector('dialog');
  const part = (name: string) =>
    container.querySelector(`[data-testid="theme-current-${name}"]`)!.textContent;
  const cards = () => [
    ...container.querySelectorAll<HTMLButtonElement>('dialog [data-testid="theme-card"]'),
  ];
  return {
    container,
    click,
    dialog,
    trigger: () => button(container, t.settings.themeChange)!,
    open: () => click(button(container, t.settings.themeChange)!),
    tabs: () =>
      [...container.querySelectorAll('dialog [role="tab"]')].map((tab) => tab.textContent),
    /** Opens the dialog on the tab of the themes people made. */
    openUserThemes: async () => {
      await click(button(container, t.settings.themeChange)!);
      await click(button(dialog()!, 'Buatan pengguna')!);
    },
    picker: () => container.querySelector<HTMLElement>('[data-testid="theme-picker"]'),
    cards,
    names: () => cards().map((card) => card.querySelector('.theme-card-name')!.textContent),
    card: (name: string) =>
      cards().find((card) => card.querySelector('.theme-card-name')!.textContent === name)!,
    listEnd: () => container.querySelector<HTMLElement>('[data-testid="theme-list-end"]')!,
    inDialog: (label: string) => button(dialog()!, label),
    search: (text: string) =>
      act(async () => {
        const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          text,
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }),
    name: () => part('name'),
    line: () => part('line'),
    icon: () =>
      container.querySelector<HTMLElement>('[data-testid="theme-current"] .theme-tile')!.dataset
        .icon,
    hint: () => container.querySelector('[data-testid="theme-hint"]')!.textContent,
    show: (next: ClientView) => act(async () => root.render(<SettingsPanel view={next} />)),
  };
}

/** Lets a list request, and the pause before a search, run their course. */
const settle = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const themeRequests = () => requests.filter((url) => url.startsWith('api/themes'));
const CURSOR = (page: number) => `api/themes?cursor=${page}_${KULINER.id.slice(2)}`;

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
    await panel.open();
    await settle();
    expect(panel.tabs()).toEqual([]);
    expect(panel.names()).toEqual([t.settings.themeMixed]);
    expect(panel.container.textContent).not.toContain('Buatan pengguna');
    expect(panel.picker()).toBeNull();
    expect(themeRequests()).toEqual([]);
  });

  it('offers nothing of the kind when the server does not say', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const panel = await mount(viewWith());
    await settle();
    await panel.open();
    expect(panel.tabs()).toEqual([]);
    expect(panel.names()).toEqual([t.settings.themeMixed]);
  });

  it('has a second tab with a list a signed-out host can search and choose from', async () => {
    serveThemes(VISITOR);
    const panel = await mount(viewWith());
    await settle();
    expect(panel.dialog()).toBeNull();
    await panel.open();
    expect(panel.tabs()).toEqual(['Tema bawaan', 'Buatan pengguna']);
    expect(panel.picker()).toBeNull();
    expect(themeRequests()).toEqual([]);

    await panel.click(panel.inDialog('Buatan pengguna')!);
    await settle();
    expect(panel.name()).toBe(t.settings.themeMixed);
    expect(sent).toEqual([]);
    expect(themeRequests()).toEqual(['api/themes']);
    expect(panel.cards().map((card) => card.textContent)).toEqual([
      'Kuliner NusantaraMakanan dari berbagai daerah.12 artikel · oleh Sari Dewi',
      'Gunung Api8 artikel · oleh Bimo',
    ]);
    expect(
      panel.cards().map((card) => card.querySelector<HTMLElement>('.theme-tile')!.dataset.icon),
    ).toEqual(['makanan', 'roket']);
    expect(panel.picker()!.querySelector('input[type="checkbox"]')).toBeNull();
    expect(panel.listEnd().textContent).toBe('Sudah semua.');

    await panel.search('gun');
    await panel.search('gunu');
    await settle(100);
    expect(themeRequests()).toEqual(['api/themes']);
    await settle(300);
    expect(themeRequests()).toEqual(['api/themes', 'api/themes?q=gunu']);
    expect(panel.names()).toEqual(['Gunung Api']);

    await panel.click(panel.card('Gunung Api'));
    expect(sent.map((settings) => settings.theme)).toEqual([GUNUNG.id]);
    expect(panel.dialog()).toBeNull();
    expect(document.activeElement).toBe(panel.trigger());
    // Shown by name and icon before the server confirms it, and after.
    expect([panel.name(), panel.icon()]).toEqual(['Gunung Api', 'roket']);
    await act(async () => answers.shift()!({ ok: true }));
    await panel.show(viewWith({ theme: GUNUNG.id }, 'Gunung Api'));
    await settle();
    expect([panel.name(), panel.icon()]).toEqual(['Gunung Api', 'roket']);
    expect(panel.line()).toBe('8 artikel · oleh Bimo');
    expect(panel.hint()).toBe(
      'Tema buatan pengguna: tingkat kesulitan hanya mengatur waktu dan aturan ronde.',
    );
    // The theme was seen in the list, so nothing more is asked about it.
    expect(themeRequests()).toEqual(['api/themes', 'api/themes?q=gunu']);

    // The dialog opens where the chosen theme is, and marks it there.
    await panel.open();
    await settle();
    expect(panel.inDialog('Buatan pengguna')!.getAttribute('aria-selected')).toBe('true');
    expect(panel.card('Gunung Api').getAttribute('aria-pressed')).toBe('true');
    expect(panel.card('Kuliner Nusantara').getAttribute('aria-pressed')).toBe('false');
  });

  it('moves between the tabs with the arrow keys, the focus going along', async () => {
    serveThemes(VISITOR);
    const panel = await mount(viewWith());
    await settle();
    await panel.open();
    const tab = (label: string) => panel.inDialog(label)!;
    expect(tab('Tema bawaan').tabIndex).toBe(0);
    expect(tab('Buatan pengguna').tabIndex).toBe(-1);
    await act(async () =>
      tab('Tema bawaan').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      ),
    );
    expect(tab('Buatan pengguna').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab('Buatan pengguna'));
    expect(panel.picker()).not.toBeNull();
    await act(async () =>
      tab('Buatan pengguna').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      ),
    );
    expect(document.activeElement).toBe(tab('Tema bawaan'));
    expect(panel.picker()).toBeNull();
  });

  it('lets a signed-in host narrow the list to their own themes', async () => {
    serveThemes({ user: RANI, themesAvailable: true });
    const panel = await mount(viewWith());
    await settle();
    await panel.openUserThemes();
    await settle();
    const mine = panel.picker()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(mine.closest('label')!.textContent).toBe('Tema saya');
    await panel.click(mine);
    await settle();
    expect(themeRequests()).toEqual(['api/themes', 'api/themes?mine=1']);
    expect(panel.names()).toEqual(['Gunung Api']);
  });

  it('never asks for the next page of one search with the words of another', async () => {
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const url = record(input);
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
    await panel.openUserThemes();
    await settle();
    const more = () => panel.inDialog(t.settings.themeMore);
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
    expect(panel.names()).toHaveLength(2);
    expect(more()).toBeUndefined();
  });

  it('says so when no theme matches or the list cannot be loaded, and closes without a change', async () => {
    serveThemes(VISITOR);
    const panel = await mount(viewWith());
    await settle();
    await panel.openUserThemes();
    await panel.search('tidak ada');
    await settle(350);
    expect(panel.picker()!.textContent).toContain(t.settings.themeNoResults);
    expect(panel.listEnd().textContent).toBe('');

    serveThemes(VISITOR, true);
    await panel.search('gunung');
    await settle(350);
    expect(panel.picker()!.querySelector('[role="alert"]')!.textContent).toBe(
      t.settings.themeSearchFailed,
    );
    const asked = themeRequests().length;
    await settle(350);
    expect(themeRequests()).toHaveLength(asked);
    serveThemes(VISITOR);
    await panel.click(panel.inDialog(t.themes.retry)!);
    await settle();
    expect(panel.names()).toEqual(['Gunung Api']);
    expect(document.activeElement).toBe(panel.card('Gunung Api'));

    await panel.click(panel.inDialog('Tutup')!);
    expect(panel.dialog()).toBeNull();
    expect(sent).toEqual([]);
  });

  describe('reaching the end of the list', () => {
    it('asks for the next page once when the end scrolls into view, and for none while one is on its way', async () => {
      const observer = fakeObserver();
      const server = servePages();
      const panel = await mount(viewWith());
      await settle();
      await panel.openUserThemes();
      await settle();
      expect(panel.names()).toEqual(['Tema 1', 'Tema 2']);
      expect(themeRequests()).toEqual(['api/themes']);
      // One observer watches the end of the list inside the part of the dialog that scrolls.
      expect([...observer.live].map((watch) => [watch.root, watch.target])).toEqual([
        [panel.container.querySelector('[data-testid="theme-dialog-body"]'), panel.listEnd()],
      ]);
      expect(panel.inDialog(t.settings.themeMore)).toBeDefined();

      await observer.reachEnd();
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1)]);
      expect(panel.listEnd().textContent).toBe('Memuat…');
      expect(panel.inDialog('Memuat…')!.getAttribute('aria-disabled')).toBe('true');
      // Nothing watches while the page is on its way, and a press on the button asks for none.
      expect(observer.live.size).toBe(0);
      await observer.reachEnd();
      await panel.click(panel.inDialog('Memuat…')!);
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1)]);

      const focused = panel.card('Tema 2');
      focused.focus();
      await server.arrive();
      expect(panel.names()).toEqual(['Tema 1', 'Tema 2', 'Tema 3', 'Tema 4']);
      // The cards that were there are the same elements: the focus stays where it was.
      expect(panel.card('Tema 2')).toBe(focused);
      expect(document.activeElement).toBe(focused);
      expect(observer.live.size).toBe(1);

      await observer.reachEnd();
      await observer.reachEnd();
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1), CURSOR(2)]);
      await server.arrive();
      expect(panel.names()).toHaveLength(6);
      expect(new Set(panel.names()).size).toBe(6);
      expect(panel.listEnd().textContent).toBe('Sudah semua.');
      expect(panel.listEnd().querySelector('button')).toBeNull();
      expect(observer.live.size).toBe(0);
      await observer.reachEnd();
      expect(themeRequests()).toHaveLength(3);
    });

    it('says so when a page cannot be loaded and tries again only when asked', async () => {
      const observer = fakeObserver();
      const server = servePages();
      const panel = await mount(viewWith());
      await settle();
      await panel.openUserThemes();
      await settle();
      await observer.reachEnd();
      await server.fail();
      expect(panel.names()).toEqual(['Tema 1', 'Tema 2']);
      expect(panel.listEnd().querySelector('[role="alert"]')!.textContent).toBe(
        t.settings.themeSearchFailed,
      );
      expect(panel.inDialog('Coba lagi')).toBeDefined();
      // The end of the list is still in view, and nothing is asked for.
      expect(observer.live.size).toBe(0);
      await observer.reachEnd();
      await settle(50);
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1)]);

      await panel.click(panel.inDialog('Coba lagi')!);
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1), CURSOR(1)]);
      await server.arrive();
      expect(panel.names()).toEqual(['Tema 1', 'Tema 2', 'Tema 3', 'Tema 4']);
      expect(panel.listEnd().querySelector('[role="alert"]')).toBeNull();
      expect(observer.live.size).toBe(1);
    });

    it('drops the page of a list that a new search replaced', async () => {
      const observer = fakeObserver();
      const server = servePages();
      const panel = await mount(viewWith());
      await settle();
      await panel.openUserThemes();
      await settle();
      await observer.reachEnd();
      await panel.search('tema');
      await server.arrive();
      expect(panel.names()).toEqual(['Tema 1', 'Tema 2']);
      await observer.reachEnd();
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1)]);
      await settle(350);
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1), 'api/themes?q=tema']);
    });

    it('has a button at the end for a browser without the observer, and moves the focus to the new cards', async () => {
      expect(typeof IntersectionObserver).toBe('undefined');
      const server = servePages();
      const panel = await mount(viewWith());
      await settle();
      await panel.openUserThemes();
      await settle();
      const more = panel.inDialog(t.settings.themeMore)!;
      expect(more.textContent).toBe('Muat lagi');
      more.focus();
      await panel.click(more);
      await panel.click(more);
      expect(themeRequests()).toEqual(['api/themes', CURSOR(1)]);
      // The button stays where it is while the page is on its way, so the focus is not dropped.
      expect(document.activeElement).toBe(more);
      expect(more.textContent).toBe('Memuat…');
      await server.arrive();
      expect(panel.names()).toEqual(['Tema 1', 'Tema 2', 'Tema 3', 'Tema 4']);
      expect(document.activeElement).toBe(panel.card('Tema 3'));

      await panel.click(panel.inDialog(t.settings.themeMore)!);
      await server.arrive();
      // The button is gone with the last page; the focus is on the first card it brought.
      expect(panel.inDialog(t.settings.themeMore)).toBeUndefined();
      expect(document.activeElement).toBe(panel.card('Tema 5'));
      expect(panel.listEnd().textContent).toBe('Sudah semua.');
    });
  });

  describe('a room that already plays a theme someone made', () => {
    it('asks for the theme once and shows its icon and what it holds', async () => {
      serveThemes(VISITOR);
      const panel = await mount(viewWith({ theme: KULINER.id }, 'Kuliner Nusantara'));
      await settle();
      expect(themeRequests()).toEqual([`api/themes/${encodeURIComponent(KULINER.id)}`]);
      expect([panel.name(), panel.icon(), panel.line()]).toEqual([
        'Kuliner Nusantara',
        'makanan',
        'Makanan dari berbagai daerah.',
      ]);
      await panel.show(viewWith({ theme: KULINER.id, roundCount: 4 }, 'Kuliner Nusantara'));
      await settle();
      expect(themeRequests()).toHaveLength(1);
    });

    it('shows the default icon when the theme cannot be read', async () => {
      serveThemes(VISITOR, true);
      const panel = await mount(viewWith({ theme: KULINER.id }, 'Kuliner Nusantara'));
      await settle();
      expect([panel.name(), panel.icon(), panel.line()]).toEqual([
        'Kuliner Nusantara',
        'buku',
        'Tema buatan pengguna',
      ]);
      expect(panel.hint()).toBe(t.settings.themeUserHint);
    });
  });

  it('tells the host to choose another theme when the one in the room is gone', () => {
    expect(settingsNoticeText('theme-unavailable')).toBe(
      'Tema ini sudah tidak tersedia. Pilih tema lain.',
    );
  });
});
