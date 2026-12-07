import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_ICONS } from '@wiki-sprint/shared';
import type { ThemeIcon, UserThemeDetail } from '@wiki-sprint/shared';
import { t } from '../../text/id';
import { MyThemes } from './MyThemes';

const BASE = 'https://games.test/play/sprint-wiki/';
const EIGHT = ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Teta'];
/** What the stub Wikipedia holds: titles, and what a title typed another way leads to. */
const WIKI: Record<string, string> = {
  ...Object.fromEntries([...EIGHT, 'Iota'].map((title) => [title.toLowerCase(), title])),
  'beta lama': 'Beta',
  'kategori:huruf': 'Kategori:Huruf',
};

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown };

const cleanups: (() => void)[] = [];
let stored: UserThemeDetail[] = [];
let calls: Call[] = [];
let refuseWrites: number | null = null;
let wikipediaDown = false;
/** While set, article lookups wait here until the test lets them through. */
let heldLookups: (() => void)[] | null = null;

function detail(
  name: string,
  articles = EIGHT,
  description = '',
  icon: ThemeIcon = 'buku',
): UserThemeDetail {
  return {
    id: `u:00000000-0000-4000-8000-${String(stored.length).padStart(12, '0')}`,
    name,
    description,
    articleCount: articles.length,
    owner: 'Rani Wijaya',
    icon,
    mine: true,
    articles,
  };
}

async function server(input: URL | string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  if (url.hostname === 'id.wikipedia.org') {
    if (wikipediaDown) return new Response('', { status: 500 });
    const page = url.searchParams.get('page');
    if (page === null) return Response.json({ query: { prefixsearch: [] } });
    const waiting = heldLookups;
    if (waiting !== null) await new Promise<void>((resolve) => waiting.push(resolve));
    const title = WIKI[page.toLowerCase()];
    return Response.json(
      title === undefined
        ? { error: { code: 'missingtitle' } }
        : { parse: { title, displaytitle: title, text: '<p></p>' } },
    );
  }
  const method = init.method ?? 'GET';
  const path = url.pathname.replace('/play/sprint-wiki/', '') + url.search;
  const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
  calls.push({ method, path, headers: (init.headers ?? {}) as Record<string, string>, body });
  if (method !== 'GET' && refuseWrites !== null)
    return new Response('{}', { status: refuseWrites });
  const id = decodeURIComponent(path.split('/')[2] ?? '').split('?')[0]!;
  const found = stored.find((theme) => theme.id === id);
  if (method === 'GET' && id === '')
    return Response.json({
      themes: stored.map(({ articles: _articles, ...summary }) => summary),
      nextCursor: null,
    });
  if (method === 'GET') return found ? Response.json(found) : new Response('{}', { status: 404 });
  if (method === 'DELETE') {
    stored = stored.filter((theme) => theme.id !== id);
    return new Response(null, { status: 204 });
  }
  const input_ = body as {
    name: string;
    description: string;
    articles: string[];
    icon: ThemeIcon;
  };
  const saved = {
    ...(found ?? detail(input_.name)),
    ...input_,
    articleCount: input_.articles.length,
  };
  stored = found ? stored.map((theme) => (theme.id === id ? saved : theme)) : [...stored, saved];
  return Response.json(saved, { status: found ? 200 : 201 });
}

async function open() {
  const onBack = vi.fn();
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;
  await act(async () => {
    root = createRoot(container);
    root.render(<MyThemes onBack={onBack} />);
  });
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const button = (label: string): HTMLButtonElement =>
    [...container.querySelectorAll('button')].find(
      (b) => b.textContent === label || b.getAttribute('aria-label') === label,
    )!;
  const field = (label: string): HTMLInputElement => {
    const name = [...container.querySelectorAll('label')].find((l) => l.textContent === label)!;
    return container.querySelector<HTMLInputElement>(`#${CSS.escape(name.htmlFor)}`)!;
  };
  const click = (label: string) => act(async () => button(label).click());
  const type = (label: string, text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        field(label),
        text,
      );
      field(label).dispatchEvent(new Event('input', { bubbles: true }));
    });
  return {
    container,
    onBack,
    button,
    field,
    click,
    type,
    add: async (title: string) => {
      await type(t.themes.addLabel, title);
      await click(t.themes.add);
    },
    rows: () =>
      [...container.querySelectorAll('[data-testid="my-theme"] .theme-row-name')].map(
        (row) => row.textContent,
      ),
    articles: () =>
      [...container.querySelectorAll('[data-testid="article-list"] li > span')].map(
        (item) => item.textContent,
      ),
    counter: () => container.querySelector('[data-testid="article-counter"]')!.textContent,
    alerts: () =>
      [...container.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent),
    editor: () => container.querySelector('[data-testid="theme-editor"]'),
    icons: () => [
      ...container.querySelectorAll<HTMLInputElement>('[data-testid="icon-picker"] input'),
    ],
    pickIcon: (label: string) =>
      act(async () =>
        container
          .querySelector<HTMLInputElement>(
            `[data-testid="icon-picker"] input[aria-label="${label}"]`,
          )!
          .click(),
      ),
    rowIcons: () =>
      [...container.querySelectorAll<HTMLElement>('[data-testid="my-theme"] .theme-tile')].map(
        (tile) => tile.dataset.icon,
      ),
  };
}

const writes = (): Call[] => calls.filter((call) => call.method !== 'GET');

describe('Tema saya', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    stored = [];
    calls = [];
    refuseWrites = null;
    wikipediaDown = false;
    heldLookups = null;
    vi.spyOn(document, 'baseURI', 'get').mockReturnValue(BASE);
    vi.stubGlobal('fetch', server);
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lists the themes of the signed-in user, or says there are none yet', async () => {
    const empty = await open();
    expect(calls.map((call) => call.path)).toEqual(['api/themes?mine=1']);
    expect(empty.container.textContent).toContain(t.themes.empty);
    expect(empty.button('Buat tema')).toBeDefined();
    await empty.click(t.themes.back);
    expect(empty.onBack).toHaveBeenCalledOnce();

    stored = [detail('Huruf Yunani', EIGHT, 'Delapan huruf.')];
    stored.push(detail('Gunung Api'));
    const page = await open();
    expect(page.rows()).toEqual(['Huruf Yunani', 'Gunung Api']);
    expect(page.container.textContent).toContain('Delapan huruf.');
    expect(page.container.textContent).toContain('8 artikel');
    expect(page.container.textContent).not.toContain(t.themes.empty);
  });

  it('deletes a theme only after the question is answered yes', async () => {
    stored = [detail('Huruf Yunani')];
    stored.push(detail('Gunung Api'));
    const [kept, doomed] = stored as [UserThemeDetail, UserThemeDetail];
    const page = await open();
    await page.click(t.themes.removeLabel('Gunung Api'));
    expect(page.container.textContent).toContain('Hapus tema Gunung Api?');
    expect(writes()).toEqual([]);
    await page.click(t.themes.removeCancel);
    expect(page.rows()).toEqual(['Huruf Yunani', 'Gunung Api']);
    expect(writes()).toEqual([]);

    await page.click(t.themes.removeLabel('Gunung Api'));
    await page.click('Ya, hapus');
    expect(writes()).toEqual([
      {
        method: 'DELETE',
        path: `api/themes/${encodeURIComponent(doomed.id)}`,
        headers: { 'X-Wiki-Sprint': '1' },
        body: undefined,
      },
    ]);
    expect(page.rows()).toEqual(['Huruf Yunani']);
    expect(stored).toEqual([kept]);
  });

  it('keeps the theme in the list and says so when deleting fails', async () => {
    stored = [detail('Huruf Yunani')];
    refuseWrites = 500;
    const page = await open();
    await page.click(t.themes.removeLabel('Huruf Yunani'));
    await page.click(t.themes.removeConfirm);
    expect(page.alerts()).toEqual([t.themes.removeFailed]);
    expect(page.rows()).toEqual(['Huruf Yunani']);
  });

  it('adds articles one at a time under the name Wikipedia gives them', async () => {
    const page = await open();
    await page.click('Buat tema');
    expect(page.counter()).toBe('0 dari 8–60');
    expect(page.container.textContent).toContain(t.themes.noArticles);
    expect(page.button(t.themes.add).disabled).toBe(true);

    await page.add('alfa');
    await page.add('  Beta lama ');
    expect(page.articles()).toEqual(['Alfa', 'Beta']);
    expect(page.counter()).toBe('2 dari 8–60');
    expect(page.field(t.themes.addLabel).value).toBe('');
    expect(page.alerts()).toEqual([]);

    await page.click(t.themes.removeArticleLabel('Alfa'));
    expect(page.articles()).toEqual(['Beta']);
    expect(page.counter()).toBe('1 dari 8–60');
  });

  it('refuses a duplicate, an article that does not exist and a page that is not an article', async () => {
    const page = await open();
    await page.click(t.themes.create);
    await page.add('Beta');

    await page.add('beta');
    expect(page.alerts()).toEqual(['Artikel itu sudah ada di daftar.']);
    // A redirect to an article already in the list is the same article.
    await page.add('Beta lama');
    expect(page.alerts()).toEqual([t.themes.addDuplicate]);
    await page.add('Xyzzy');
    expect(page.alerts()).toEqual(['Artikel tidak ditemukan di Wikipedia. Periksa judulnya.']);
    await page.add('Kategori:Huruf');
    expect(page.alerts()).toEqual([t.themes.addNotArticle]);
    wikipediaDown = true;
    await page.add('Gama');
    expect(page.alerts()).toEqual([t.themes.addUnreachable]);
    expect(page.articles()).toEqual(['Beta']);
    expect(page.field(t.themes.addLabel).value).toBe('Gama');

    await page.type(t.themes.addLabel, 'Gam');
    expect(page.alerts()).toEqual([]);
  });

  it('keeps an article removed while another was being looked up removed', async () => {
    const page = await open();
    await page.click(t.themes.create);
    await page.add('Alfa');
    await page.add('Beta');
    heldLookups = [];
    await page.add('Gama');
    expect(page.button(t.settings.checking).disabled).toBe(true);
    await page.click(t.themes.removeArticleLabel('Alfa'));
    expect(page.articles()).toEqual(['Beta']);
    await act(async () => heldLookups!.splice(0).forEach((release) => release()));
    expect(page.articles()).toEqual(['Beta', 'Gama']);
    expect(page.counter()).toBe('2 dari 8–60');
  });

  it('adds an article again once it was removed while its redirect was being looked up', async () => {
    const page = await open();
    await page.click(t.themes.create);
    await page.add('Beta');
    heldLookups = [];
    await page.add('Beta lama');
    await page.click(t.themes.removeArticleLabel('Beta'));
    await act(async () => heldLookups!.splice(0).forEach((release) => release()));
    expect(page.articles()).toEqual(['Beta']);
    expect(page.alerts()).toEqual([]);
  });

  it('opens one theme at a time, however often its button is pressed', async () => {
    stored = [detail('Huruf Yunani')];
    const page = await open();
    await act(async () => {
      page.button(t.themes.editLabel('Huruf Yunani')).click();
      page.button(t.themes.editLabel('Huruf Yunani')).click();
    });
    expect(calls.filter((call) => call.path.startsWith('api/themes/'))).toHaveLength(1);
    expect(page.editor()).not.toBeNull();
  });

  it('does not let a theme that was still loading replace the editor of a new one', async () => {
    stored = [detail('Huruf Yunani')];
    const page = await open();
    const fetchNow = globalThis.fetch;
    let release = (): void => {};
    vi.stubGlobal('fetch', async (input: URL | string, init?: RequestInit) => {
      if (String(input).includes('api/themes/'))
        await new Promise<void>((resolve) => (release = resolve));
      return fetchNow(input, init);
    });
    await page.click(t.themes.editLabel('Huruf Yunani'));
    await page.click(t.themes.create);
    await act(async () => release());
    expect(page.container.textContent).toContain(t.themes.newHeading);
    expect(page.field(t.themes.name).value).toBe('');
  });

  it('says what is wrong before saving, and sends nothing until it is right', async () => {
    const page = await open();
    await page.click(t.themes.create);
    await page.click('Simpan');
    expect(page.alerts()).toEqual(['Nama tema harus 3–40 karakter.']);
    await page.type(t.themes.name, 'ab');
    expect(page.alerts()).toEqual([]);
    await page.click(t.themes.save);
    expect(page.alerts()).toEqual([t.themes.problems['name-length']]);
    await page.type(t.themes.name, ' Huruf   Yunani ');
    await page.type(t.themes.description, 'd'.repeat(121));
    await page.click(t.themes.save);
    expect(page.alerts()).toEqual(['Keterangan paling banyak 120 karakter.']);
    await page.type(t.themes.description, 'Delapan huruf.');
    for (const title of EIGHT.slice(0, 7)) await page.add(title);
    await page.click(t.themes.save);
    expect(page.alerts()).toEqual(['Tema perlu 8 sampai 60 artikel.']);
    expect(writes()).toEqual([]);

    await page.add('Teta');
    expect(page.alerts()).toEqual([]);
    await page.click(t.themes.save);
    expect(writes()).toEqual([
      {
        method: 'POST',
        path: 'api/themes',
        headers: { 'X-Wiki-Sprint': '1', 'Content-Type': 'application/json' },
        body: {
          name: 'Huruf Yunani',
          description: 'Delapan huruf.',
          articles: EIGHT,
          icon: 'buku',
        },
      },
    ]);
    expect(page.editor()).toBeNull();
    expect(page.rows()).toEqual(['Huruf Yunani']);
  });

  it('opens a theme with what it holds, and saves the change to that theme', async () => {
    stored = [detail('Huruf Yunani', EIGHT, 'Delapan huruf.')];
    const id = stored[0]!.id;
    const page = await open();
    await page.click(t.themes.editLabel('Huruf Yunani'));
    expect(page.container.textContent).toContain(t.themes.editHeading);
    expect(page.field(t.themes.name).value).toBe('Huruf Yunani');
    expect(page.field(t.themes.description).value).toBe('Delapan huruf.');
    expect(page.articles()).toEqual(EIGHT);
    expect(page.counter()).toBe('8 dari 8–60');

    await page.type(t.themes.name, 'Huruf');
    await page.add('Iota');
    await page.click(t.themes.save);
    expect(writes()).toMatchObject([
      {
        method: 'PUT',
        path: `api/themes/${encodeURIComponent(id)}`,
        body: { name: 'Huruf', articles: [...EIGHT, 'Iota'] },
      },
    ]);
    expect(page.rows()).toEqual(['Huruf']);
  });

  it('offers every icon by name with the book chosen, and saves the one picked', async () => {
    const page = await open();
    await page.click(t.themes.create);
    const picker = page.container.querySelector('[data-testid="icon-picker"]')!;
    expect(picker.querySelector('legend')!.textContent).toBe('Ikon');
    expect(page.icons().map((input) => input.value)).toEqual([...THEME_ICONS]);
    expect(page.icons().map((input) => input.getAttribute('aria-label'))).toEqual(
      THEME_ICONS.map((icon) => t.themes.icons[icon]),
    );
    expect(new Set(Object.values(t.themes.icons)).size).toBe(THEME_ICONS.length);
    expect(new Set(page.icons().map((input) => input.name)).size).toBe(1);
    expect(page.icons().filter((input) => input.checked)).toEqual([
      page.icons().find((input) => input.value === 'buku'),
    ]);

    await page.type(t.themes.name, 'Huruf Yunani');
    for (const title of EIGHT) await page.add(title);
    await page.pickIcon('Roket');
    expect(
      page
        .icons()
        .filter((input) => input.checked)
        .map((input) => input.value),
    ).toEqual(['roket']);
    await page.click(t.themes.save);
    expect(writes()).toMatchObject([{ method: 'POST', body: { icon: 'roket' } }]);
    expect(page.rowIcons()).toEqual(['roket']);
  });

  it('opens a theme with its icon chosen, and keeps it when something else is changed', async () => {
    stored = [detail('Huruf Yunani', EIGHT, '', 'bintang')];
    const page = await open();
    expect(page.rowIcons()).toEqual(['bintang']);
    await page.click(t.themes.editLabel('Huruf Yunani'));
    expect(
      page
        .icons()
        .filter((input) => input.checked)
        .map((input) => input.value),
    ).toEqual(['bintang']);
    await page.type(t.themes.name, 'Huruf');
    await page.click(t.themes.save);
    expect(writes()).toMatchObject([{ method: 'PUT', body: { name: 'Huruf', icon: 'bintang' } }]);
  });

  it.each([
    [409, t.themes.failures.limit],
    [401, t.themes.failures.unauthenticated],
    [429, t.themes.failures['rate-limited']],
    [400, t.themes.failures.invalid],
    [503, t.themes.failures.unavailable],
  ])(
    'keeps the editor open and explains a save the server refused with %i',
    async (status, text) => {
      stored = [detail('Huruf Yunani')];
      refuseWrites = status;
      const page = await open();
      await page.click(t.themes.editLabel('Huruf Yunani'));
      await page.click(t.themes.save);
      expect(page.alerts()).toEqual([text]);
      expect(page.editor()).not.toBeNull();
      await page.click(t.themes.cancel);
      expect(page.editor()).toBeNull();
      expect(page.rows()).toEqual(['Huruf Yunani']);
    },
  );
});
