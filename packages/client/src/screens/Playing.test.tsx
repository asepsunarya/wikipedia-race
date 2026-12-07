import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  INTRO_MS,
  defaultSettings,
  selectView,
  setTeam,
  setWatching,
  startRound,
  tick,
} from '@wiki-sprint/shared';
import type { SessionState } from '@wiki-sprint/shared';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng } from '@wiki-sprint/shared/testkit';
import { t } from '../text/id';
import { Playing } from './Playing';

const mounted: (() => void)[] = [];

function render(node: ReactNode): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

function roundWatchedByChoice() {
  const room = ok(setWatching(lobby(['Ana', 'Budi']), 'budi', 'budi', true)).state;
  const started = ok(startRound(room, 'ana', PAIR, T0, seqRng())).state;
  const view = selectView(tick(started, T0 + INTRO_MS), 'budi', NOW);
  if (view.round === null) throw new Error('expected a round');
  return { view, round: view.round };
}

const LONG_TITLE =
  'Daftar tokoh yang pernah menjabat sebagai gubernur di seluruh provinsi Indonesia';

/** Ana has arrived; Budi is on a long title, Citra on Gama, Dodi arrived too. */
function balapanRace(): SessionState {
  let s = playing(['Ana', 'Budi', 'Citra', 'Dodi']);
  s = link(link(s, 'budi', 'Beta'), 'budi', LONG_TITLE);
  s = link(link(s, 'citra', 'Gama'), 'dodi', 'Epsilon');
  return link(s, 'ana', 'Epsilon');
}

function viewOf(state: SessionState, viewer: string) {
  const view = selectView(state, viewer, NOW);
  if (view.round === null) throw new Error('expected a round');
  return { view, round: view.round };
}

describe('Playing', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    };
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  it('tells a player who chose to watch how to play again, not that they will', () => {
    const { view, round } = roundWatchedByChoice();
    const page = render(<Playing view={view} round={round} />);
    const status = page.querySelector('[role="status"]');
    expect(status?.textContent).toContain(t.play.watchingByChoice);
    expect(status?.textContent).not.toContain(t.play.watchingBody);
  });

  describe('a Balapan player who has arrived', () => {
    it('shows where each player still racing is, with the hint', () => {
      const { view, round } = viewOf(balapanRace(), 'ana');
      const page = render(<Playing view={view} round={round} />);
      expect(page.querySelector('[data-testid="arrived"]')?.textContent).toContain(
        t.play.watchOthersHint,
      );
      const board = page.querySelector('[data-testid="board"]')!;
      const articles = [...board.querySelectorAll('[data-testid="board-article"]')];
      expect(articles.map((a) => a.textContent)).toEqual([
        `${t.board.currentlyAt} ${LONG_TITLE}`,
        `${t.board.currentlyAt} Gama`,
      ]);
      expect(articles[0]!.getAttribute('title')).toBe(LONG_TITLE);
      expect(articles[0]!.className).toContain('board-article');
    });

    it('marks the players who arrived with the arrival mark instead of an article', () => {
      const { view, round } = viewOf(balapanRace(), 'ana');
      const page = render(<Playing view={view} round={round} />);
      const rows = [...page.querySelectorAll('[data-testid="board"] tbody tr')];
      const dodi = rows.find((r) => r.textContent?.includes('Dodi'))!;
      expect(dodi.textContent).toContain(t.board.arrived);
      expect(dodi.querySelector('[data-testid="board-article"]')).toBeNull();
      const ana = rows.find((r) => r.textContent?.includes('Ana'))!;
      expect(ana.querySelector('[data-testid="board-article"]')).toBeNull();
    });
  });

  it('a player still racing in Balapan sees no article of anyone else', () => {
    const { view, round } = viewOf(balapanRace(), 'citra');
    const page = render(<Playing view={view} round={round} />);
    expect(page.querySelector('[data-testid="board-article"]')).toBeNull();
    expect(page.textContent).not.toContain(LONG_TITLE);
  });

  it('a member watching Balapan by choice gets no article and no hint', () => {
    let s = ok(setWatching(lobby(['Ana', 'Budi', 'Wati']), 'ana', 'wati', true)).state;
    s = tick(ok(startRound(s, 'ana', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = link(link(s, 'budi', 'Beta'), 'ana', 'Epsilon');
    const { view, round } = viewOf(s, 'wati');
    const page = render(<Playing view={view} round={round} />);
    expect(page.querySelector('[data-testid="board-article"]')).toBeNull();
    expect(page.textContent).not.toContain(t.play.watchOthersHint);
    expect(page.textContent).not.toContain(t.board.currentlyAt);
  });

  it('an arrived player in Tim Lawan Tim gets no hint and no label', () => {
    let s = lobby(['Ana', 'Budi', 'Citra']);
    s = { ...s, settings: { ...defaultSettings(), mode: 'tim-lawan-tim' } };
    for (const [id, team] of [
      ['ana', 'a'],
      ['budi', 'a'],
      ['citra', 'b'],
    ] as const)
      s = ok(setTeam(s, 'ana', id, team)).state;
    s = tick(ok(startRound(s, 'ana', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = link(link(s, 'budi', 'Beta'), 'ana', 'Epsilon');
    const { view, round } = viewOf(s, 'ana');
    const page = render(<Playing view={view} round={round} />);
    expect(page.textContent).not.toContain(t.play.watchOthersHint);
    expect(page.textContent).not.toContain(t.board.currentlyAt);
    expect(page.textContent).toContain('Beta');
  });
});
