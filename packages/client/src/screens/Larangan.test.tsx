import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  INTRO_MS,
  defaultRoundConfig,
  endRoundNow,
  selectView,
  startRound,
  tick,
} from '@wiki-sprint/shared';
import type { ArticlePair, RoundConfig, SessionState } from '@wiki-sprint/shared';
import { NOW, T0, link, lobby, ok, playing, seqRng } from '@wiki-sprint/shared/testkit';
import { ArticleColumn } from '../components/reader';
import { PresenterScreen } from '../presenter/PresenterScreen';
import type { ClientAck } from '../state/connection';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { Intro } from './Intro';
import { Playing } from './Playing';

const cleanups: (() => void)[] = [];

const wiki = (title: string): string => `<a href="/wiki/${title}" title="${title}">${title}</a>`;

/** A wiki for one test: what each article links to, and which titles redirect where. */
function fakeWiki(links: Record<string, string[]>, redirects: Record<string, string> = {}) {
  const loaded: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const params = new URL(url).searchParams;
    const asked = params.get('page');
    if (asked === null) {
      const target = params.get('pltitles')!;
      const pages = (params.get('titles') ?? '').split('|').map((title) => ({
        title,
        ...((links[title] ?? []).includes(target) ? { links: [{ ns: 0, title: target }] } : {}),
      }));
      return new Response(JSON.stringify({ query: { pages } }));
    }
    loaded.push(asked);
    const page = redirects[asked] ?? asked;
    const text = `<p>${(links[page] ?? []).map(wiki).join(' dan ')}</p>`;
    return new Response(JSON.stringify({ parse: { title: page, displaytitle: page, text } }));
  });
  cleanups.push(() => vi.unstubAllGlobals());
  return { loaded };
}

/** Records what the screen sends to the game server; `answer` decides each acknowledgement. */
function fakeServer(answer: (name: string, payload: unknown) => ClientAck = () => ({ ok: true })) {
  const sent: { name: string; payload: unknown }[] = [];
  const original = useSession.getState().send;
  useSession.setState({
    send: (async (name: string, payload: unknown) => {
      sent.push({ name, payload });
      return answer(name, payload);
    }) as typeof original,
  });
  cleanups.push(() => useSession.setState({ send: original, view: null, notice: null }));
  return { sent };
}

async function until(check: () => void): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    try {
      check();
      return;
    } catch (error) {
      if (attempt >= 200) throw error;
    }
  }
}

function mount(render: () => ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(render()));
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const find = <E extends HTMLElement = HTMLElement>(testId: string) =>
    container.querySelector<E>(`[data-testid="${testId}"]`);
  return {
    container,
    find,
    link: (text: string) =>
      [...container.querySelectorAll<HTMLElement>('[data-testid="article"] a')].find(
        (a) => a.textContent === text,
      ),
    button: (label: string) =>
      [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === label),
    click: (element: HTMLElement | null | undefined) => act(async () => element!.click()),
    opened: (title: string) => until(() => expect(find('article-title')?.textContent).toBe(title)),
  };
}

function race(pair: ArticlePair, round: Partial<RoundConfig>, names = ['Ana', 'Budi']) {
  const settings = { roundCount: 1, rounds: [{ ...defaultRoundConfig(), ...round }] };
  return playing(names, { pair, settings });
}

/** The play screen of `viewer`, with the view in the store as the socket would put it. */
function play(state: SessionState, viewer = 'ana') {
  const view = selectView(state, viewer, NOW);
  useSession.setState({ view });
  return mount(() => <Playing view={view} round={view.round!} />);
}

describe('a round with banned articles', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    };
    window.scrollTo = () => {};
    Element.prototype.scrollTo ??= () => {};
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  it('names the banned articles on one line under the target while playing', async () => {
    fakeWiki({ La1: ['Lb1', 'Lc1'] });
    fakeServer();
    const screen = play(race({ start: 'La1', target: 'Lz1' }, { banned: ['Lb1', 'Lx1'] }));
    await screen.opened('La1');
    expect(screen.find('banned')?.textContent).toBe('Dilarang: Lb1, Lx1');
    expect(screen.find('banned')?.textContent).toBe(t.play.banned(['Lb1', 'Lx1']));
  });

  it('shows no such line in a round that bans nothing', async () => {
    fakeWiki({ La2: ['Lb2'] });
    fakeServer();
    const screen = play(race({ start: 'La2', target: 'Lz2' }, {}));
    await screen.opened('La2');
    expect(screen.find('banned')).toBeNull();
    expect(screen.container.querySelector('[data-wiki-banned]')).toBeNull();
  });

  it('renders a banned link as struck-out text that a click does not follow', async () => {
    const wikipedia = fakeWiki({ La3: ['Lb3', 'Lc3'] });
    const server = fakeServer();
    const screen = play(race({ start: 'La3', target: 'Lz3' }, { banned: ['Lb3'] }));
    await screen.opened('La3');
    const banned = screen.link('Lb3')!;
    expect(banned.hasAttribute('data-wiki-banned')).toBe(true);
    expect(banned.getAttribute('aria-disabled')).toBe('true');
    expect(banned.getAttribute('title')).toBe('Artikel terlarang di ronde ini');
    expect(banned.hasAttribute('data-wiki-title')).toBe(false);
    expect(screen.link('Lc3')!.getAttribute('data-wiki-title')).toBe('Lc3');

    await screen.click(banned);
    banned.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(wikipedia.loaded).toEqual(['La3']);
    expect(server.sent).toEqual([]);
    expect(screen.find('article-title')?.textContent).toBe('La3');
    expect(screen.find('steps')?.textContent).toBe('0');
  });

  it('sends the canonical title of a redirect, and says so when the server refuses it', async () => {
    fakeWiki({ La4: ['Pintas4', 'Lc4'] }, { Pintas4: 'Lb4' });
    const server = fakeServer((name, payload) =>
      name === 'move' && (payload as { toTitle?: string }).toTitle === 'Lb4'
        ? { ok: false, reason: 'banned-article' }
        : { ok: true },
    );
    const screen = play(race({ start: 'La4', target: 'Lz4' }, { banned: ['Lb4'] }));
    await screen.opened('La4');
    // The link names the redirect, so the reader cannot know it leads to a banned article.
    expect(screen.link('Pintas4')!.getAttribute('data-wiki-title')).toBe('Pintas4');
    await screen.click(screen.link('Pintas4'));
    await until(() =>
      expect(screen.container.querySelector('[role="alert"]')?.textContent).toBe(
        'Artikel itu dilarang di ronde ini.',
      ),
    );
    expect(server.sent).toEqual([
      { name: 'move', payload: { via: 'link', toTitle: 'Lb4', round: 0, step: 0 } },
    ]);
    expect(screen.find('article-title')?.textContent).toBe('La4');
    expect(screen.find('steps')?.textContent).toBe('0');

    await screen.click(screen.link('Lc4'));
    await until(() => expect(server.sent).toHaveLength(2));
    expect(screen.container.querySelector('[role="alert"]')).toBeNull();
  });

  it('never points the hint at a banned link', async () => {
    fakeWiki({ La5: ['Lb5', 'Lc5'], Lb5: ['Lz5'], Lc5: ['Lz5'] });
    fakeServer();
    const screen = play(race({ start: 'La5', target: 'Lz5' }, { banned: ['Lb5'] }));
    await screen.opened('La5');
    await until(() => expect(screen.find<HTMLButtonElement>('hint-button')?.disabled).toBe(false));
    await screen.click(screen.find('hint-button'));
    await screen.click(screen.button(t.hint.yes));
    await until(() => expect(screen.find('hint-line')?.textContent).toContain(t.hint.found('Lc5')));
    expect(screen.link('Lc5')!.hasAttribute('data-hint')).toBe(true);
    expect(screen.link('Lb5')!.hasAttribute('data-hint')).toBe(false);
  });

  it('hides Back when the round turns it off, whatever the difficulty', async () => {
    fakeWiki({ La6: ['Lb6'], Lb6: ['La6'] });
    fakeServer();
    const off = link(race({ start: 'La6', target: 'Lz6' }, { back: 'tidak' }), 'ana', 'Lb6');
    const without = play(off);
    await without.opened('Lb6');
    expect(without.button(t.play.back)).toBeUndefined();
    const on = link(
      race({ start: 'La6', target: 'Lz6' }, { difficulty: 'professional', back: 'boleh' }),
      'ana',
      'Lb6',
    );
    const withBack = play(on);
    await withBack.opened('Lb6');
    expect(withBack.button(t.play.back)).toBeDefined();
  });

  it('strikes the banned link out in the pane of a watcher too', async () => {
    fakeWiki({ La7: ['Lb7', 'Lc7'] });
    fakeServer();
    const state = link(
      race({ start: 'La7', target: 'Lz7' }, { banned: ['Lb7'] }, ['Ana', 'Budi', 'Citra']),
      'ana',
      'Lz7',
    );
    vi.spyOn(Math, 'random').mockReturnValue(0);
    cleanups.push(() => vi.restoreAllMocks());
    const screen = play(state);
    await screen.opened('La7');
    expect(screen.find('watch-name')).not.toBeNull();
    expect(screen.link('Lb7')!.hasAttribute('data-wiki-banned')).toBe(true);
    expect(screen.link('Lb7')!.getAttribute('aria-disabled')).toBe('true');
    expect(screen.find('banned')?.textContent).toBe('Dilarang: Lb7');
  });

  it('keeps the bans of the round just played for an article shown on its result', () => {
    const ended = ok(
      endRoundNow(race({ start: 'La8', target: 'Lz8' }, { banned: ['Lb8'] }), 'ana', NOW),
    );
    useSession.setState({ view: selectView(ended.state, 'budi', NOW) });
    cleanups.push(() => useSession.setState({ view: null }));
    const article = {
      title: 'La8',
      displayTitle: 'La8',
      html: `<p>${wiki('Lb8')} ${wiki('Lc8')}</p>`,
    };
    const screen = mount(() => (
      <ArticleColumn nav={{ article, pending: null, error: null }} ownsPage={false} />
    ));
    expect(screen.link('Lb8')!.hasAttribute('data-wiki-banned')).toBe(true);
    expect(screen.link('Lc8')!.hasAttribute('data-wiki-banned')).toBe(false);
  });

  describe('the intro', () => {
    function intro(banned: string[], presenter = false) {
      const room = lobby(['Ana', 'Budi'], {
        roundCount: 1,
        rounds: [{ ...defaultRoundConfig(), banned }],
      });
      const seated: SessionState = presenter
        ? {
            ...room,
            players: room.players.map((p) => (p.id === 'ana' ? { ...p, role: 'presenter' } : p)),
          }
        : room;
      const pair = { start: 'Alfa', target: 'Zeta' };
      return ok(startRound(seated, 'ana', pair, T0, seqRng())).state;
    }

    it('names the banned articles on the phone', () => {
      const view = selectView(intro(['Indonesia', 'Jakarta']), 'budi', T0);
      const screen = mount(() => <Intro view={view} round={view.round!} />);
      expect(screen.find('intro-banned')?.textContent).toBe('Indonesia, Jakarta');
    });

    it('names them on the presenter screen, in the intro and while playing', () => {
      fakeServer();
      const state = intro(['Indonesia', 'Jakarta'], true);
      const view = selectView(state, 'ana', T0);
      const screen = mount(() => <PresenterScreen view={view} />);
      expect(screen.find('presenter-banned')?.textContent).toBe('Indonesia, Jakarta');
      const live = selectView(tick(state, T0 + INTRO_MS), 'ana', NOW);
      const stage = mount(() => <PresenterScreen view={live} />);
      expect(stage.find('banned')?.textContent).toBe('Dilarang: Indonesia, Jakarta');
    });

    it('says nothing about bans when the round has none', () => {
      const view = selectView(intro([]), 'budi', T0);
      const screen = mount(() => <Intro view={view} round={view.round!} />);
      expect(screen.find('intro-banned')).toBeNull();
    });
  });
});
