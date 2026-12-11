import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INTRO_MS,
  addPlayer,
  applyMove,
  selectView,
  setConnected,
  setWatching,
  startRound,
  tick,
} from '@wiki-sprint/shared';
import type { SessionState } from '@wiki-sprint/shared';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng } from '@wiki-sprint/shared/testkit';
import { ArticleError } from '../article/api';
import type { Article } from '../article/api';
import { showView, useSession } from '../state/store';
import { t } from '../text/id';
import { NO_SIGHTINGS } from '../watch/target';
import { Playing } from './Playing';
import { CLICK_SHOW_MS } from './Watching';

const LINKS: Record<string, string[]> = {
  Alfa: ['Beta', 'Gama'],
  Beta: ['Delta', 'Alfa'],
  Gama: ['Delta'],
  Delta: ['Beta'],
};
const missing = new Set<string>();

function page(title: string): Article {
  const links = (LINKS[title] ?? []).map((to) => `<a href="/wiki/${to}" title="${to}">${to}</a>`);
  const text = ['satu', 'dua', 'tiga'].map((word) => `<p>Paragraf ${word}.</p>`).join('');
  const html = `<div class="mw-parser-output"><p>Ke ${links.join(' dan ')}.</p>${text}</div>`;
  return { title, displayTitle: title, html };
}

vi.mock('../article/api', async (original) => ({
  ...(await original<typeof import('../article/api')>()),
  fetchArticle: (title: string) =>
    missing.has(title) ? Promise.reject(new ArticleError('missing')) : Promise.resolve(page(title)),
}));

let container: HTMLElement;
let root: Root;
const scrolled = vi.fn();

/** Takes the view as the socket would, then draws the playing screen for it. */
async function show(state: SessionState, viewer = 'ana'): Promise<void> {
  const view = selectView(state, viewer, NOW);
  await act(async () => {
    showView(view);
    root.render(<Playing view={view} round={view.round!} />);
  });
}

const find = (testId: string): HTMLElement | null =>
  container.querySelector(`[data-testid="${testId}"]`);
const text = (testId: string): string | null => find(testId)?.textContent ?? null;
const switchButton = (): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === t.watch.switch);
const marked = (): string[] =>
  [...container.querySelectorAll('[data-watch-click]')].map((link) => link.textContent ?? '');

/** Ana has arrived; Budi and Citra are still on Alfa. */
function race(): SessionState {
  return link(playing(['Ana', 'Budi', 'Citra']), 'ana', 'Epsilon');
}

/** Every paragraph of the article is 100 high, one after the other; the pane starts at 0. */
function layOutParagraphs(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = this.tagName === 'P' ? [...this.parentElement!.children].indexOf(this) : -1;
    return index === -1 ? new DOMRect(0, 0, 0, 0) : new DOMRect(0, index * 100, 300, 100);
  });
}

describe('live watching', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    };
    Element.prototype.scrollTo = scrolled as unknown as Element['scrollTo'];
  });

  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useSession.setState({ view: null, reading: {}, seen: NO_SIGHTINGS });
    missing.clear();
    scrolled.mockClear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens the article of a player still racing as soon as the viewer has arrived', async () => {
    await show(link(race(), 'budi', 'Beta'));
    expect(text('watch-name')).toBe('Budi');
    expect(find('watch-who')!.textContent).toContain(t.watch.nowWatching);
    expect(text('watch-steps')).toBe('1');
    expect(text('article-title')).toBe('Beta');
    expect(text('watch-route')).toBe('AlfaBeta');
    expect(text('target')).toBe('Epsilon');
    expect(find('board')).not.toBeNull();
    expect(find('arrived')).not.toBeNull();
  });

  it('picks the player at random', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    await show(link(race(), 'budi', 'Beta'));
    expect(text('watch-name')).toBe('Citra');
    expect(text('article-title')).toBe('Alfa');
  });

  it('shows the article read-only: a click on a link sends nothing and opens nothing', async () => {
    const send = vi.spyOn(useSession.getState(), 'send');
    await show(race());
    const beta = [...find('article')!.querySelectorAll('[data-wiki-title]')][0] as HTMLElement;
    await act(async () => beta.click());
    expect(send).not.toHaveBeenCalled();
    expect(text('article-title')).toBe('Alfa');
    expect(container.textContent).not.toContain(t.play.back);
  });

  it('moves to another player with "Ganti pemain", which is hidden when there is one', async () => {
    await show(link(race(), 'citra', 'Gama'));
    expect(text('watch-name')).toBe('Budi');
    await act(async () => switchButton()!.click());
    expect(text('watch-name')).toBe('Citra');
    expect(text('article-title')).toBe('Gama');
    await act(async () => switchButton()!.click());
    expect(text('watch-name')).toBe('Budi');
    await show(setConnected(link(race(), 'citra', 'Gama'), 'citra', false, NOW));
    expect(switchButton()).toBeUndefined();
  });

  it('moves on when the watched player arrives, and back to the board when nobody is left', async () => {
    const s = link(race(), 'citra', 'Gama');
    await show(s);
    expect(text('watch-name')).toBe('Budi');
    const budiArrived = link(s, 'budi', 'Epsilon');
    await show(budiArrived);
    expect(text('watch-name')).toBe('Citra');
    expect(text('article-title')).toBe('Gama');
    await show(setConnected(budiArrived, 'citra', false, NOW));
    expect(find('watch-pane')).toBeNull();
    expect(find('article')).toBeNull();
    expect(text('arrived')).toContain(t.play.watchOthersHint);
    expect(find('board')).not.toBeNull();
  });

  it('marks the link the watched player clicked, then opens the article it leads to', async () => {
    vi.useFakeTimers();
    const s = race();
    await show(s);
    expect(text('article-title')).toBe('Alfa');
    await show(link(s, 'budi', 'Beta'));
    expect(marked()).toEqual(['Beta']);
    expect(text('article-title')).toBe('Alfa');
    expect(text('watch-steps')).toBe('1');
    await act(async () => vi.advanceTimersByTime(CLICK_SHOW_MS - 1));
    expect(text('article-title')).toBe('Alfa');
    await act(async () => vi.advanceTimersByTime(1));
    expect(text('article-title')).toBe('Beta');
    expect(marked()).toEqual([]);
  });

  it('just opens the article after Back, and after a link the article does not show', async () => {
    vi.useFakeTimers();
    const beta = link(race(), 'budi', 'Beta');
    await show(beta);
    const back = ok(applyMove(beta, 'budi', { via: 'back' }, NOW)).state;
    await show(back);
    expect(marked()).toEqual([]);
    expect(text('article-title')).toBe('Alfa');
    await show(link(back, 'budi', 'Delta'));
    expect(marked()).toEqual([]);
    expect(text('article-title')).toBe('Delta');
  });

  it('scrolls to the anchor the watched player reports for the step they are on', async () => {
    layOutParagraphs();
    await show(link(race(), 'budi', 'Beta'));
    scrolled.mockClear();
    const report = (step: number, block: number, offset: number) =>
      act(async () => useSession.setState({ reading: { budi: { step, block, offset } } }));
    await report(1, 2, 0.5);
    expect(scrolled.mock.calls).toEqual([[{ top: 250, behavior: 'smooth' }]]);
    await report(0, 3, 0);
    await report(2, 3, 0);
    expect(scrolled).toHaveBeenCalledTimes(1);
    await act(async () =>
      useSession.setState({ reading: { citra: { step: 0, block: 3, offset: 0 } } }),
    );
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('jumps instead of scrolling smoothly when the viewer asks for less motion', async () => {
    layOutParagraphs();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    await show(race());
    scrolled.mockClear();
    await act(async () =>
      useSession.setState({ reading: { budi: { step: 0, block: 1, offset: 0 } } }),
    );
    expect(scrolled.mock.calls).toEqual([[{ top: 100, behavior: 'auto' }]]);
    vi.unstubAllGlobals();
  });

  it('says so when the article cannot be loaded, and keeps the board', async () => {
    missing.add('Zeta');
    await show(link(race(), 'budi', 'Zeta'));
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(t.watch.loadFailed);
    expect(alert?.textContent).toContain(t.article.retry);
    expect(find('article')).toBeNull();
    expect(find('board')!.textContent).toContain('Budi');
  });

  it('opens the first racing player for a member marked as watching, from the start of the round', async () => {
    const room = ok(setWatching(lobby(['Ana', 'Budi', 'Wati']), 'ana', 'wati', true)).state;
    const started = tick(ok(startRound(room, 'ana', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    await show(started, 'wati');
    expect(text('watch-name')).toBe('Ana');
    expect(text('article-title')).toBe('Alfa');
    expect(switchButton()).toBeDefined();
    expect(find('arrived')).toBeNull();
    expect(container.textContent).toContain(t.play.watchingByChoice);
    await show(link(started, 'ana', 'Beta'), 'wati');
    expect(marked()).toEqual(['Beta']);
    expect(text('watch-route')).toBe('AlfaBeta');
  });

  it('shows a member who joined after the round started the board and no article', async () => {
    const state = ok(
      addPlayer(
        link(playing(['Ana', 'Budi']), 'ana', 'Beta'),
        { id: 'lia', name: 'Lia' },
        NOW,
        seqRng(),
      ),
    ).state;
    await show(state, 'lia');
    expect(find('watch-pane')).toBeNull();
    expect(find('article')).toBeNull();
    expect(find('board')!.textContent).not.toContain('Beta');
    expect(container.textContent).toContain(t.play.watchingBody);
  });

  it('a player still racing is shown no article but their own', async () => {
    await show(link(race(), 'budi', 'Delta'), 'citra');
    expect(find('watch-pane')).toBeNull();
    expect(text('article-title')).toBe('Alfa');
    expect(container.textContent).not.toContain('Delta');
  });
});
