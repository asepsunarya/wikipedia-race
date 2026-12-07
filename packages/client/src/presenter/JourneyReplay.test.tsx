import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Journey, PlayerView, RoundOutcome } from '@wiki-sprint/shared';
import { ArticleError } from '../article/api';
import type { Article } from '../article/api';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { CLICK_SHOW_MS } from '../watch/WatchPane';
import { RouteReplay } from './RouteReplay';
import { ARTICLE_MIN_MS, journeySchedule } from './journey';
import type { JourneyEvent } from './journey';

const LINKS: Record<string, string[]> = {
  Alfa: ['Beta', 'Gama'],
  Beta: ['Delta', 'Alfa'],
  Gama: ['Zeta'],
};
const missing = new Set<string>();
/** Articles that load only when the test lets them. */
const held = new Map<string, () => void>();
const fetched: string[] = [];

function page(title: string): Article {
  const links = (LINKS[title] ?? []).map((to) => `<a href="/wiki/${to}" title="${to}">${to}</a>`);
  const text = ['satu', 'dua', 'tiga'].map((word) => `<p>Paragraf ${word}.</p>`).join('');
  const html = `<div class="mw-parser-output"><p>Ke ${links.join(' dan ')}.</p>${text}</div>`;
  return { title, displayTitle: title, html };
}

vi.mock('../article/api', async (original) => ({
  ...(await original<typeof import('../article/api')>()),
  fetchArticle: (title: string) => {
    fetched.push(title);
    if (missing.has(title)) return Promise.reject(new ArticleError('missing'));
    if (!held.has(title)) return Promise.resolve(page(title));
    return new Promise<Article>((resolve) => held.set(title, () => resolve(page(title))));
  },
}));

const PLAYERS: PlayerView[] = ['Rani', 'Bimo', 'Sari'].map((name) => ({
  id: name.toLowerCase(),
  name,
  role: 'player',
  isHost: false,
  connected: true,
  watching: false,
  team: null,
}));

/** Rani arrives in two steps; Bimo goes to Beta and back; Sari never leaves the start. */
const OUTCOME: RoundOutcome = {
  index: 0,
  mode: 'balapan',
  difficulty: 'easy',
  pair: { start: 'Alfa', target: 'Zeta' },
  backAllowed: true,
  banned: [],
  endedBy: 'timeout',
  timeLeftMs: 0,
  participants: ['rani', 'bimo', 'sari'],
  arrivals: ['rani'],
  routes: {
    rani: { route: ['Alfa', 'Gama', 'Zeta'], steps: 2, arrived: true },
    bimo: { route: ['Alfa', 'Beta', 'Alfa'], steps: 2, arrived: false },
    sari: { route: ['Alfa'], steps: 0, arrived: false },
  },
  relayRoute: null,
  teamRoutes: null,
  points: {},
  scores: {},
  multiplier: 1,
  hinted: [],
  success: null,
  winner: null,
  teams: null,
};

const RANI: Journey = {
  steps: [
    { title: 'Alfa', atMs: 0 },
    { title: 'Gama', atMs: 3_000 },
    { title: 'Zeta', atMs: 5_000 },
  ],
  positions: [
    { step: 0, atMs: 200, block: 0, offset: 0 },
    { step: 0, atMs: 1_000, block: 2, offset: 0.5 },
    { step: 1, atMs: 3_200, block: 1, offset: 0 },
  ],
};

const BIMO: Journey = {
  steps: [
    { title: 'Alfa', atMs: 0 },
    { title: 'Beta', atMs: 2_000 },
    { title: 'Alfa', atMs: 4_000, back: true },
  ],
  positions: [],
};

/** When the replay of a journey does something of this kind, in order. */
function times(journey: Journey, kind: JourneyEvent['kind']): number[] {
  return journeySchedule(journey)
    .events.filter((event) => event.kind === kind)
    .map((event) => event.atMs);
}

const FRAME_MS = 10;

let container: HTMLElement;
let root: Root;
const scrolled = vi.fn();
const journeyOf = vi.fn<(playerId: string) => Promise<Journey | null>>();

const find = (testId: string): HTMLElement | null =>
  container.querySelector(`[data-testid="${testId}"]`);
const text = (testId: string): string | null => find(testId)?.textContent ?? null;
const button = (name: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === name);
const journeyButtons = (): string[] =>
  [...container.querySelectorAll('[data-journey-of]')].map(
    (b) => b.getAttribute('aria-label') ?? '',
  );
const marked = (): string[] =>
  [...container.querySelectorAll('[data-watch-click]')].map((link) => link.textContent ?? '');
const stops = (): string[] =>
  [...container.querySelectorAll('[data-testid="journey-stop"]')].map((el) => el.textContent ?? '');

async function render(outcome: RoundOutcome = OUTCOME): Promise<void> {
  await act(async () => root.render(<RouteReplay outcome={outcome} players={PLAYERS} />));
}

/**
 * Lets time pass a little at a time, drawing in between as a browser would, so a timer set by
 * what was just drawn starts when it would on a real page.
 */
async function advance(ms: number): Promise<void> {
  for (let left = ms; left >= 0; left -= FRAME_MS) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(left, FRAME_MS));
    });
    if (left === 0) break;
  }
}

/** Presses "Tonton perjalanan" on a player's lane and lets the journey and its first article load. */
async function open(name: string): Promise<void> {
  const lane = [...container.querySelectorAll('[data-testid="replay-lane"]')].find((el) =>
    el.textContent?.includes(name),
  );
  await act(async () => lane!.querySelector<HTMLButtonElement>('[data-journey-of]')!.click());
  await advance(0);
}

/** Every paragraph of the article is 100 high, one after the other; the pane starts at 0. */
function layOutParagraphs(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = this.tagName === 'P' ? [...this.parentElement!.children].indexOf(this) : -1;
    return index === -1 ? new DOMRect(0, 0, 0, 0) : new DOMRect(0, index * 100, 300, 100);
  });
}

function setReducedMotion(reduce: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

describe('journey replay', () => {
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
    vi.useFakeTimers();
    setReducedMotion(false);
    journeyOf.mockImplementation((playerId) =>
      Promise.resolve(playerId === 'rani' ? RANI : playerId === 'bimo' ? BIMO : null),
    );
    useSession.setState({ journeyOf });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    missing.clear();
    held.clear();
    fetched.length = 0;
    scrolled.mockClear();
    journeyOf.mockReset();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('offers a journey on every lane of a player who moved, and on no other', async () => {
    await render();
    expect(journeyButtons()).toEqual([t.journey.watchOf('Rani'), t.journey.watchOf('Bimo')]);
    expect(button(t.journey.watch)).toBeDefined();
    expect(journeyOf).not.toHaveBeenCalled();
  });

  it('offers no journey in the relay or the team relay, where no player has an article of their own', async () => {
    const shared = { route: ['Alfa', 'Beta', 'Zeta'], steps: 2, arrived: true };
    await render({ ...OUTCOME, mode: 'estafet', routes: {}, relayRoute: shared });
    expect(find('replay-lane')).not.toBeNull();
    expect(journeyButtons()).toEqual([]);
    await render({
      ...OUTCOME,
      mode: 'tim-lawan-tim',
      routes: {},
      teamRoutes: { a: shared, b: { ...shared, arrived: false } },
      teams: { rani: 'a', bimo: 'b', sari: 'a' },
    });
    expect(container.querySelectorAll('[data-testid="replay-lane"]')).toHaveLength(2);
    expect(journeyButtons()).toEqual([]);
  });

  it('offers a journey in the team modes where each player races alone', async () => {
    await render({ ...OUTCOME, mode: 'tim-lawan-waktu', success: false });
    expect(journeyButtons()).toHaveLength(2);
    await render({
      ...OUTCOME,
      mode: 'tim-lawan-tim',
      teams: { rani: 'a', bimo: 'b', sari: 'a' },
      winner: 'draw',
    });
    expect(journeyButtons()).toHaveLength(2);
  });

  it('opens the journey of the player in place of the route replay, on their start article', async () => {
    await render();
    await open('Rani');
    expect(journeyOf.mock.calls).toEqual([['rani']]);
    expect(find('replay')).toBeNull();
    expect(container.querySelector('#journey-heading')?.textContent).toBe(t.journey.heading);
    expect(text('journey-name')).toBe('Rani');
    expect(find('journey')!.querySelector('.avatar')?.getAttribute('data-initial')).toBe('R');
    expect(text('journey-progress')).toBe(t.replay.progress(0, 2));
    expect(text('article-title')).toBe('Alfa');
    expect(find('watch-pane')!.getAttribute('aria-label')).toBe(t.journey.pane('Rani'));
    expect(stops()).toEqual(['Alfa']);
    expect(document.activeElement).toBe(find('journey'));
  });

  it('scrolls each article the way it was scrolled, marks the link taken, then opens the next', async () => {
    layOutParagraphs();
    await render();
    await open('Rani');
    scrolled.mockClear();
    const [firstClick, secondClick] = times(RANI, 'click');
    const [, secondOpen, thirdOpen] = times(RANI, 'open');
    const [, secondScroll] = times(RANI, 'scroll');
    await advance(secondScroll! - 1);
    expect(scrolled).not.toHaveBeenCalledWith({ top: 250, behavior: 'smooth' });
    await advance(1);
    expect(scrolled).toHaveBeenLastCalledWith({ top: 250, behavior: 'smooth' });
    await advance(firstClick! - secondScroll! - 1);
    expect(marked()).toEqual([]);
    await advance(1);
    expect(marked()).toEqual(['Gama']);
    expect(text('article-title')).toBe('Alfa');
    await advance(CLICK_SHOW_MS - 1);
    expect(text('article-title')).toBe('Alfa');
    await advance(1);
    expect(firstClick! + CLICK_SHOW_MS).toBe(secondOpen);
    expect(text('article-title')).toBe('Gama');
    expect(marked()).toEqual([]);
    expect(text('journey-progress')).toBe(t.replay.progress(1, 2));
    expect(stops()).toEqual(['Alfa', 'Gama']);
    await advance(secondClick! - secondOpen!);
    expect(marked()).toEqual(['Zeta']);
    await advance(thirdOpen! - secondClick!);
    expect(text('article-title')).toBe('Zeta');
    expect(text('journey-progress')).toBe(t.replay.progress(2, 2));
    expect(stops()).toEqual(['Alfa', 'Gama', 'Zeta']);
    expect(find('journey')!.querySelector('[role="status"]')?.textContent).toBe('');
    await advance(ARTICLE_MIN_MS);
    expect(find('journey')!.querySelector('[role="status"]')?.textContent).toBe(t.journey.done);
    expect(vi.getTimerCount()).toBe(0);
    expect(text('article-title')).toBe('Zeta');
  });

  it('opens the earlier article of a Back step without marking a link', async () => {
    await render();
    await open('Bimo');
    const [, secondOpen, thirdOpen] = times(BIMO, 'open');
    await advance(secondOpen!);
    expect(text('article-title')).toBe('Beta');
    // Beta links to Alfa, but the player went back; no link is marked on the way.
    for (let passed = secondOpen!; passed < thirdOpen!; passed += 100) {
      await advance(100);
      expect(marked()).toEqual([]);
    }
    expect(text('article-title')).toBe('Alfa');
    expect(stops()).toEqual(['Alfa', 'Beta', 'Alfa']);
  });

  it('starts over with "Putar ulang", from the top of the start article', async () => {
    await render();
    await open('Rani');
    await advance(times(RANI, 'open')[1]!);
    expect(text('article-title')).toBe('Gama');
    await act(async () => button(t.replay.restart)!.click());
    await advance(0);
    expect(text('article-title')).toBe('Alfa');
    expect(text('journey-progress')).toBe(t.replay.progress(0, 2));
    expect(stops()).toEqual(['Alfa']);
    expect(marked()).toEqual([]);
    await advance(times(RANI, 'click')[0]!);
    expect(marked()).toEqual(['Gama']);
    await advance(CLICK_SHOW_MS);
    expect(text('article-title')).toBe('Gama');
    expect(journeyOf).toHaveBeenCalledTimes(1);
  });

  it('goes back to the route replay with "Tutup", leaving no timer of its own', async () => {
    await render();
    await advance(10_000);
    expect(vi.getTimerCount()).toBe(0);
    await open('Rani');
    await advance(times(RANI, 'click')[0]!);
    expect(marked()).toEqual(['Gama']);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    await act(async () => button(t.journey.close)!.click());
    // The focus that goes back to the lane's button is a task of its own in the test's document.
    await advance(0);
    expect(find('journey')).toBeNull();
    expect(find('watch-pane')).toBeNull();
    expect(find('replay')).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.activeElement?.getAttribute('aria-label')).toBe(t.journey.watchOf('Rani'));
    await open('Bimo');
    expect(text('journey-name')).toBe('Bimo');
    expect(text('article-title')).toBe('Alfa');
  });

  it('keeps the route replay where it was while a journey is open', async () => {
    await render();
    const chips = () => container.querySelectorAll('[data-testid="replay-chip"]').length;
    const before = chips();
    await open('Rani');
    await advance(5_000);
    await act(async () => button(t.journey.close)!.click());
    expect(chips()).toBe(before);
  });

  it('says so when the journey cannot be had, and "Tutup" returns to the route replay', async () => {
    journeyOf.mockResolvedValue(null);
    await render();
    await open('Rani');
    expect(text('journey-problem')).toBe(t.journey.failed);
    expect(find('watch-pane')).toBeNull();
    expect(button(t.replay.restart)).toBeUndefined();
    await act(async () => button(t.journey.close)!.click());
    expect(find('journey')).toBeNull();
    expect(journeyButtons()).toHaveLength(2);
    await advance(0);
    // Only the route replay's own tick is left.
    expect(vi.getTimerCount()).toBe(1);
  });

  it('shows that it is loading until the journey arrives, and can be closed meanwhile', async () => {
    let arrive: (journey: Journey) => void = () => {};
    journeyOf.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    await render();
    await open('Rani');
    expect(find('journey')!.textContent).toContain(t.journey.loading);
    await act(async () => button(t.journey.close)!.click());
    await act(async () => arrive(RANI));
    expect(find('journey')).toBeNull();
    expect(find('replay')).not.toBeNull();
  });

  it('stops with a message when an article of the journey cannot be loaded', async () => {
    missing.add('Hilang');
    journeyOf.mockResolvedValue({
      steps: [
        { title: 'Alfa', atMs: 0 },
        { title: 'Hilang', atMs: 1_000 },
      ],
      positions: [],
    });
    await render();
    await open('Rani');
    // The article ahead failing is no problem yet: the one on screen plays on.
    expect(find('journey-problem')).toBeNull();
    expect(text('article-title')).toBe('Alfa');
    await advance(ARTICLE_MIN_MS);
    expect(text('journey-problem')).toBe(t.journey.articleFailed);
    expect(find('watch-pane')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => button(t.journey.close)!.click());
    expect(find('replay')).not.toBeNull();
  });

  it('fetches the next article while the current one shows, and waits for one that is slow', async () => {
    held.set('Lambat', () => {});
    journeyOf.mockResolvedValue({
      steps: [
        { title: 'Awal', atMs: 0 },
        { title: 'Lambat', atMs: 1_000 },
        { title: 'Akhir', atMs: 2_000 },
      ],
      positions: [],
    });
    await render();
    await open('Rani');
    expect(fetched).toEqual(['Awal', 'Lambat']);
    await advance(ARTICLE_MIN_MS + 5_000);
    // The clock stands still on the article that has not loaded; nothing after it has begun.
    expect(text('journey-progress')).toBe(t.replay.progress(1, 2));
    expect(fetched).toEqual(['Awal', 'Lambat', 'Akhir']);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => held.get('Lambat')!());
    await advance(0);
    expect(text('article-title')).toBe('Lambat');
    await advance(ARTICLE_MIN_MS - 1);
    expect(text('journey-progress')).toBe(t.replay.progress(1, 2));
    await advance(1);
    expect(text('journey-progress')).toBe(t.replay.progress(2, 2));
    expect(text('article-title')).toBe('Akhir');
  });

  it('jumps instead of gliding when motion is reduced', async () => {
    setReducedMotion(true);
    layOutParagraphs();
    await render();
    await open('Rani');
    scrolled.mockClear();
    await advance(times(RANI, 'scroll')[1]!);
    expect(scrolled).toHaveBeenLastCalledWith({ top: 250, behavior: 'auto' });
  });

  it('clears its timers when the round result is left', async () => {
    await render();
    await open('Rani');
    await advance(100);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    act(() => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    root = createRoot(container);
  });
});
