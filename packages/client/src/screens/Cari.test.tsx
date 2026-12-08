import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  INTRO_MS,
  defaultRoundConfig,
  endRoundNow,
  selectView,
  setPresenter,
  startRound,
  tick,
} from '@wiki-sprint/shared';
import type { ClientView, FindRule, SessionState } from '@wiki-sprint/shared';
import { NOW, PAIR, T0, lobby, ok, seqRng } from '@wiki-sprint/shared/testkit';
import { App } from '../App';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { SettingsPanel } from './lobby/SettingsPanel';

const cleanups: (() => void)[] = [];

function mount(node: ReactNode): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

const settingsWith = (find: FindRule) => ({
  roundCount: 2,
  rounds: [
    { ...defaultRoundConfig(), find },
    { ...defaultRoundConfig(), find },
  ],
});

/** Rani hosts, Bimo plays; `screen` makes the host's device the presenter screen. */
function room(find: FindRule, screen = false): SessionState {
  const base = lobby(['Rani', 'Bimo'], settingsWith(find));
  return screen ? ok(setPresenter(base, 'rani', true, seqRng())).state : base;
}

const intro = (state: SessionState) => ok(startRound(state, 'rani', PAIR, T0, seqRng())).state;
const inPlay = (state: SessionState) => tick(intro(state), T0 + INTRO_MS);
const atResult = (state: SessionState) => ok(endRoundNow(inPlay(state), 'rani', NOW)).state;

/** The whole app showing this state to `viewer`, as after a view from the socket. */
function show(state: SessionState, viewer: string): HTMLElement {
  const view: ClientView = selectView(state, viewer, NOW);
  useSession.setState({ status: 'in-room', view, online: true, notice: null });
  return mount(<App />);
}

/** Presses Ctrl+F on the page; true when the page stopped the browser's find. */
function pressFind(page: HTMLElement): boolean {
  const event = new KeyboardEvent('keydown', {
    key: 'f',
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  act(() => void page.dispatchEvent(event));
  return event.defaultPrevented;
}

const text = (page: HTMLElement, testId: string): string | undefined =>
  page.querySelector(`[data-testid="${testId}"]`)?.textContent ?? undefined;

describe('a round that forbids finding in the page', () => {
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
    useSession.setState({ status: 'home', view: null, notice: null });
    vi.unstubAllGlobals();
  });

  /** Articles never arrive: the screens under test do not need their text. */
  const noWiki = () => vi.stubGlobal('fetch', () => new Promise<Response>(() => {}));

  it('says so on the intro, on the phone and on the big screen', () => {
    const phone = show(intro(room('tidak')), 'bimo');
    expect(text(phone, 'intro-find')).toBe('Cari di halaman dilarang');
    const screen = show(intro(room('tidak', true)), 'rani');
    expect(text(screen, 'presenter-find')).toBe('Cari di halaman dilarang');
  });

  it('says nothing about finding in a round that allows it', () => {
    noWiki();
    const pages = [
      show(intro(room('boleh')), 'bimo'),
      show(intro(room('boleh', true)), 'rani'),
      show(inPlay(room('boleh')), 'bimo'),
      show(inPlay(room('boleh', true)), 'rani'),
    ];
    for (const page of pages) expect(page.textContent).not.toContain(t.play.findForbidden);
  });

  it('says so under the target while the round is played, on the phone and on the big screen', () => {
    noWiki();
    const phone = show(inPlay(room('tidak')), 'bimo');
    expect(text(phone, 'find-rule')).toBe('Cari di halaman dilarang');
    const screen = show(inPlay(room('tidak', true)), 'rani');
    expect(text(screen, 'find-rule')).toBe('Cari di halaman dilarang');
  });

  it('stops Ctrl+F on the player’s article screen and shows the notice there', () => {
    noWiki();
    const page = show(inPlay(room('tidak')), 'bimo');
    expect(pressFind(page)).toBe(true);
    expect(page.querySelector('[role="alert"]')?.textContent).toBe(
      'Mencari di halaman dilarang di ronde ini.',
    );
  });

  it('stops it on the screen of someone watching the round, and on the big screen', () => {
    noWiki();
    const watching = inPlay({
      ...room('tidak'),
      players: room('tidak').players.map((p) => (p.id === 'rani' ? { ...p, watching: true } : p)),
    });
    expect(pressFind(show(watching, 'rani'))).toBe(true);
    const screen = show(inPlay(room('tidak', true)), 'rani');
    expect(pressFind(screen)).toBe(true);
    expect(screen.querySelector('[role="alert"]')?.textContent).toBe(t.play.findBlocked);
  });

  it('does not stop it in a round that allows finding', () => {
    noWiki();
    const page = show(inPlay(room('boleh')), 'bimo');
    expect(pressFind(page)).toBe(false);
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it('does not stop it outside the round: lobby, intro, result and home', () => {
    expect(pressFind(show(room('tidak'), 'rani'))).toBe(false);
    expect(pressFind(show(intro(room('tidak')), 'bimo'))).toBe(false);
    expect(pressFind(show(atResult(room('tidak')), 'bimo'))).toBe(false);
    useSession.setState({ status: 'home', view: null });
    expect(pressFind(mount(<App />))).toBe(false);
    expect(useSession.getState().notice).toBeNull();
  });

  it('lets go of the keys the moment the round is over', () => {
    noWiki();
    const state = room('tidak');
    const page = show(inPlay(state), 'bimo');
    expect(pressFind(page)).toBe(true);
    act(() => useSession.setState({ view: selectView(atResult(state), 'bimo', NOW) }));
    expect(pressFind(page)).toBe(false);
  });
});

describe('the find rule in the settings', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  it('a guest reads it in the summary of the rounds that forbid it', () => {
    const rounds = [
      defaultRoundConfig(),
      { ...defaultRoundConfig(), find: 'tidak' as const },
      { ...defaultRoundConfig(), find: 'tidak' as const, back: 'tidak' as const },
    ];
    const view = selectView(lobby(['Rani', 'Bimo'], { perRound: true, rounds }), 'bimo', T0);
    const page = mount(<SettingsPanel view={view} />);
    expect(text(page, 'round-1')).not.toContain('Cari');
    expect(text(page, 'round-2')).toContain(' · Cari: tidak');
    expect(text(page, 'round-3')).toContain(' · Kembali: tidak · Cari: tidak');
  });

  it('a guest reads it for every round when the rounds share one configuration', () => {
    const rounds = [0, 1, 2].map(() => ({ ...defaultRoundConfig(), find: 'tidak' as const }));
    const view = selectView(lobby(['Rani', 'Bimo'], { rounds }), 'bimo', T0);
    const page = mount(<SettingsPanel view={view} />);
    expect(text(page, 'round-1')).toContain(' · Cari: tidak');
  });
});
