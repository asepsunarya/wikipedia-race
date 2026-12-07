import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HINT_PENALTY, selectView, takeHint } from '@wiki-sprint/shared';
import type { ArticlePair, SessionSettings, SessionState } from '@wiki-sprint/shared';
import { NOW, link, ok, playing } from '@wiki-sprint/shared/testkit';
import type { ClientAck } from '../state/connection';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { Playing } from './Playing';

const cleanups: (() => void)[] = [];

const wiki = (title: string): string => `<a href="/wiki/${title}" title="${title}">${title}</a>`;

/** Something a test holds back until it calls `open`. */
function gate() {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/**
 * A wiki for one test: `links` is what each article links to. `linksQuery` answers the question
 * "which of these link to the target" with an HTTP status in place of the graph; `linksGate`
 * holds that answer back; the articles in `stuck` never finish loading.
 */
function fakeWiki(
  links: Record<string, string[]>,
  {
    linksQuery,
    linksGate,
    stuck = [],
  }: {
    linksQuery?: number;
    linksGate?: Promise<void>;
    stuck?: string[];
  } = {},
) {
  const queries: URLSearchParams[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const params = new URL(url).searchParams;
    const page = params.get('page');
    if (page !== null) {
      if (stuck.includes(page)) await new Promise(() => {});
      const text = `<p>${(links[page] ?? []).map(wiki).join(' dan ')}</p>`;
      return new Response(JSON.stringify({ parse: { title: page, displaytitle: page, text } }));
    }
    queries.push(params);
    await linksGate;
    if (linksQuery !== undefined) return new Response('', { status: linksQuery });
    const target = params.get('pltitles')!;
    const pages = (params.get('titles') ?? '').split('|').map((title) => ({
      title,
      ...((links[title] ?? []).includes(target) ? { links: [{ ns: 0, title: target }] } : {}),
    }));
    return new Response(JSON.stringify({ query: { pages } }));
  });
  cleanups.push(() => vi.unstubAllGlobals());
  return { queries };
}

/** Records what the screen sends to the game server and answers each with `ack`, after `held`. */
function fakeServer(ack: ClientAck = { ok: true }, held?: Promise<void>) {
  const sent: { name: string; payload: unknown }[] = [];
  const original = useSession.getState().send;
  useSession.setState({
    send: (async (name: string, payload: unknown) => {
      sent.push({ name, payload });
      await held;
      return ack;
    }) as typeof original,
  });
  cleanups.push(() => useSession.setState({ send: original, view: null }));
  return { sent };
}

const TRIES = 200;

/** Lets pending loads and renders finish, a few milliseconds at a time, until `check` passes. */
async function until(check: () => void): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    try {
      check();
      return;
    } catch (error) {
      if (attempt >= TRIES) throw error;
    }
  }
}

function mount(state: SessionState, viewer = 'ana') {
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;
  const show = (next: SessionState) => {
    const view = selectView(next, viewer, NOW);
    // The navigator reads the player's position from the store, as it does in the app.
    useSession.setState({ view });
    root.render(<Playing view={view} round={view.round!} />);
  };
  act(() => {
    root = createRoot(container);
    show(state);
  });
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const find = <E extends HTMLElement = HTMLElement>(testId: string) =>
    container.querySelector<E>(`[data-testid="${testId}"]`);
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === label);
  return {
    container,
    find,
    button,
    show: (next: SessionState) => act(async () => show(next)),
    click: (element: HTMLElement | null | undefined) => act(async () => element!.click()),
    /** Waits until the open article is `title` and the hint button can be used. */
    opened: (title: string) =>
      until(() => {
        expect(find('article-title')?.textContent).toBe(title);
        expect(find<HTMLButtonElement>('hint-button')?.disabled).toBe(false);
      }),
    settled: until,
  };
}

/** Ana and Budi race from `pair.start`; each test has its own pair, so no lookup is remembered. */
function race(pair: ArticlePair, settings: Partial<SessionSettings> = {}): SessionState {
  return playing(['Ana', 'Budi'], { pair, settings });
}

describe('the hint on the play screen', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    };
    window.scrollTo = () => {};
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  it('a Balapan player has a Petunjuk button; it asks with the cost before anything happens', async () => {
    fakeWiki({ A1: ['B1', 'C1'], C1: ['Z1'] });
    const server = fakeServer();
    const screen = mount(race({ start: 'A1', target: 'Z1' }));
    await screen.opened('A1');
    expect(screen.find('hint-button')?.textContent).toBe(t.hint.button);
    expect(screen.find('hint-confirm')).toBeNull();

    await screen.click(screen.find('hint-button'));
    const confirm = screen.find('hint-confirm')!;
    expect(confirm.textContent).toContain(t.hint.confirm(HINT_PENALTY));
    expect(confirm.textContent).toContain('150');
    expect([...confirm.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      t.hint.yes,
      t.hint.cancel,
    ]);
    expect(screen.find<HTMLButtonElement>('hint-button')?.disabled).toBe(true);

    await screen.click(screen.button(t.hint.cancel));
    expect(screen.find('hint-confirm')).toBeNull();
    expect(screen.find<HTMLButtonElement>('hint-button')?.disabled).toBe(false);
    expect(server.sent).toEqual([]);
    expect(screen.container.querySelector('[data-hint]')).toBeNull();
  });

  it('Ya finds a link, tells the server, marks the link and names it', async () => {
    const wikipedia = fakeWiki({ A2: ['B2', 'C2'], C2: ['Z2'] });
    const server = fakeServer();
    const state = race({ start: 'A2', target: 'Z2' });
    const screen = mount(state);
    await screen.opened('A2');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() =>
      expect(screen.find('hint-line')?.textContent).toBe(t.hint.found('C2')),
    );
    expect(server.sent).toEqual([{ name: 'hint:request', payload: { round: 0, step: 0 } }]);
    expect(wikipedia.queries).toHaveLength(1);
    expect(wikipedia.queries[0]!.get('titles')).toBe('B2|C2');
    const marked = [...screen.container.querySelectorAll('[data-hint]')];
    expect(marked.map((linkEl) => linkEl.getAttribute('data-wiki-title'))).toEqual(['C2']);

    // The server's view now says the hint is used: the button says so for the rest of the round.
    const used = ok(takeHint(state, 'ana', NOW)).state;
    await screen.show(used);
    const button = screen.find<HTMLButtonElement>('hint-button')!;
    expect([button.textContent, button.disabled]).toEqual([t.hint.used, true]);
    expect(screen.container.querySelector('[data-hint]')).not.toBeNull();

    // The mark and the line belong to the article they were given on.
    await screen.show(link(used, 'ana', 'C2'));
    await screen.settled(() => expect(screen.find('article-title')?.textContent).toBe('C2'));
    expect(screen.container.querySelector('[data-hint]')).toBeNull();
    expect(screen.find('hint-line')).toBeNull();
    expect(screen.find<HTMLButtonElement>('hint-button')?.disabled).toBe(true);
    expect(screen.find('hint-button')?.textContent).toBe(t.hint.used);
  });

  it('gives the target itself when the open article links to it', async () => {
    const wikipedia = fakeWiki({ A3: ['B3', 'Z3'] });
    fakeServer();
    const screen = mount(race({ start: 'A3', target: 'Z3' }));
    await screen.opened('A3');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() =>
      expect(screen.find('hint-line')?.textContent).toBe(t.hint.found('Z3')),
    );
    expect(wikipedia.queries).toEqual([]);
  });

  it('no link leads on: says so, sends nothing and leaves the hint unused', async () => {
    fakeWiki({ A4: ['B4', 'C4'] });
    const server = fakeServer();
    const screen = mount(race({ start: 'A4', target: 'Z4' }));
    await screen.opened('A4');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => expect(screen.find('hint-line')?.textContent).toBe(t.hint.none));
    expect(server.sent).toEqual([]);
    expect(screen.container.querySelector('[data-hint]')).toBeNull();
    const button = screen.find<HTMLButtonElement>('hint-button')!;
    expect([button.textContent, button.disabled]).toEqual([t.hint.button, false]);
  });

  it('the lookup fails: a short message, nothing sent, the hint still unused', async () => {
    fakeWiki({ A5: ['B5'] }, { linksQuery: 500 });
    const server = fakeServer();
    const screen = mount(race({ start: 'A5', target: 'Z5' }));
    await screen.opened('A5');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => expect(screen.find('hint-line')?.textContent).toBe(t.hint.failed));
    expect(server.sent).toEqual([]);
    expect(screen.find<HTMLButtonElement>('hint-button')?.disabled).toBe(false);
  });

  it('the server refuses: the link is not shown', async () => {
    fakeWiki({ A6: ['B6'], B6: ['Z6'] });
    const server = fakeServer({ ok: false, reason: 'stale-move' });
    const screen = mount(race({ start: 'A6', target: 'Z6' }));
    await screen.opened('A6');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => expect(screen.find('hint-line')?.textContent).toBe(t.hint.failed));
    expect(server.sent).toHaveLength(1);
    expect(screen.container.querySelector('[data-hint]')).toBeNull();
    expect(screen.container.textContent).not.toContain(t.hint.found('B6'));
  });

  it('there is no button when the host turned hints off, or outside Balapan', async () => {
    fakeWiki({ A7: ['B7'] });
    fakeServer();
    for (const settings of [{ hints: false }, { mode: 'tim-lawan-waktu' as const }]) {
      const screen = mount(race({ start: 'A7', target: 'Z7' }, settings));
      await screen.settled(() => expect(screen.find('article-title')?.textContent).toBe('A7'));
      expect(screen.find('hint-button')).toBeNull();
      expect(screen.container.textContent).not.toContain(t.hint.button);
    }
  });

  it('the board tags whoever took the hint, for every viewer', async () => {
    fakeWiki({ A8: ['B8'] });
    fakeServer();
    const state = ok(takeHint(race({ start: 'A8', target: 'Z8' }), 'budi', NOW)).state;
    const screen = mount(state);
    await screen.opened('A8');
    const rows = [...screen.container.querySelectorAll('[data-testid="board"] tbody tr')];
    expect(rows.map((row) => row.querySelector('[data-testid="hint-tag"]')?.textContent)).toEqual([
      undefined,
      t.hint.tag,
    ]);
  });

  const wikiLink = (screen: ReturnType<typeof mount>, title: string) =>
    screen.container.querySelector<HTMLElement>(`[data-wiki-title="${title}"]`);

  it('while the hint is being found, links and Back do nothing', async () => {
    const lookup = gate();
    fakeWiki({ A9: ['B9'], B9: ['C9', 'D9'], C9: ['Z9'] }, { linksGate: lookup.opened });
    const server = fakeServer();
    const screen = mount(link(race({ start: 'A9', target: 'Z9' }), 'ana', 'B9'));
    await screen.opened('B9');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    expect(screen.find('hint-line')?.textContent).toBe(t.hint.looking);

    const back = [...screen.container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(t.play.back),
    )!;
    expect(back.disabled).toBe(true);
    await screen.click(wikiLink(screen, 'D9'));
    await screen.click(back);
    await screen.settled(() => {});
    expect(server.sent).toEqual([]);
    expect(screen.find('article-title')?.textContent).toBe('B9');

    lookup.open();
    await screen.settled(() =>
      expect(screen.find('hint-line')?.textContent).toBe(t.hint.found('C9')),
    );
    expect(server.sent).toEqual([{ name: 'hint:request', payload: { round: 0, step: 1 } }]);
    expect(back.disabled).toBe(false);
  });

  it('nor while the server is being told: the hint is never paid for without its link', async () => {
    const answer = gate();
    fakeWiki({ A10: ['B10', 'C10'], C10: ['Z10'] });
    const server = fakeServer({ ok: true }, answer.opened);
    const screen = mount(race({ start: 'A10', target: 'Z10' }));
    await screen.opened('A10');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => expect(server.sent).toHaveLength(1));
    await screen.click(wikiLink(screen, 'B10'));
    await screen.settled(() => {});
    expect(server.sent.map((message) => message.name)).toEqual(['hint:request']);

    answer.open();
    await screen.settled(() =>
      expect(screen.find('hint-line')?.textContent).toBe(t.hint.found('C10')),
    );
    expect(screen.find('article-title')?.textContent).toBe('A10');
    expect(wikiLink(screen, 'C10')?.hasAttribute('data-hint')).toBe(true);
  });

  it('the player is elsewhere by the time the link is found: the server is not told', async () => {
    const lookup = gate();
    fakeWiki({ A11: ['B11', 'C11'], C11: ['Z11'], B11: ['A11'] }, { linksGate: lookup.opened });
    const server = fakeServer();
    const state = race({ start: 'A11', target: 'Z11' });
    const screen = mount(state);
    await screen.opened('A11');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    // The server has the player one step on, as after a move made on another device.
    await screen.show(link(state, 'ana', 'B11'));
    lookup.open();
    await screen.opened('B11');
    await screen.settled(() => {});
    expect(server.sent).toEqual([]);
    expect(screen.find('hint-line')).toBeNull();
    expect(screen.container.querySelector('[data-hint]')).toBeNull();
    expect(screen.find('hint-button')?.textContent).toBe(t.hint.button);
  });

  it('the server says the hint was already taken: the link is shown all the same', async () => {
    fakeWiki({ A12: ['B12', 'C12'], C12: ['Z12'] });
    fakeServer({ ok: false, reason: 'hint-used' });
    const screen = mount(race({ start: 'A12', target: 'Z12' }));
    await screen.opened('A12');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() =>
      expect(screen.find('hint-line')?.textContent).toBe(t.hint.found('C12')),
    );
    expect(wikiLink(screen, 'C12')?.hasAttribute('data-hint')).toBe(true);
  });

  it('an answer that got lost: once the board has the hint as used, the link is shown', async () => {
    fakeWiki({ A13: ['B13', 'C13'], C13: ['Z13'] });
    fakeServer({ ok: false, reason: 'offline' });
    const state = race({ start: 'A13', target: 'Z13' });
    const screen = mount(state);
    await screen.opened('A13');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => expect(screen.find('hint-line')?.textContent).toBe(t.hint.failed));
    expect(screen.container.querySelector('[data-hint]')).toBeNull();

    await screen.show(ok(takeHint(state, 'ana', NOW)).state);
    expect(screen.find('hint-line')?.textContent).toBe(t.hint.found('C13'));
    expect(wikiLink(screen, 'C13')?.hasAttribute('data-hint')).toBe(true);
    expect(screen.find('hint-button')?.textContent).toBe(t.hint.used);
  });

  it('never says the hint is unused once the board has it as used', async () => {
    fakeWiki({ A14: ['B14'] });
    fakeServer();
    const state = race({ start: 'A14', target: 'Z14' });
    const screen = mount(state);
    await screen.opened('A14');
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => expect(screen.find('hint-line')?.textContent).toBe(t.hint.none));

    await screen.show(ok(takeHint(state, 'ana', NOW)).state);
    expect(screen.find('hint-line')).toBeNull();
    expect(screen.find('hint-button')?.textContent).toBe(t.hint.used);
  });

  it('Ya is switched off while another article is loading', async () => {
    fakeWiki({ A15: ['B15', 'C15'], C15: ['Z15'] }, { stuck: ['B15'] });
    const server = fakeServer();
    const screen = mount(race({ start: 'A15', target: 'Z15' }));
    await screen.opened('A15');
    await screen.click(screen.find('hint-button'));
    expect(screen.button(t.hint.yes)?.disabled).toBe(false);
    await screen.click(wikiLink(screen, 'B15'));
    expect(screen.button(t.hint.yes)?.disabled).toBe(true);
    await screen.click(screen.button(t.hint.yes));
    await screen.settled(() => {});
    expect(server.sent).toEqual([]);
    expect(screen.find('hint-confirm')).not.toBeNull();
  });
});
