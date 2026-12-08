import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { endRoundNow, selectView } from '@wiki-sprint/shared';
import type { BoardRow, Capacity, ClientView } from '@wiki-sprint/shared';
import { NOW, link, ok, playing } from '@wiki-sprint/shared/testkit';
import { PresenterBoard } from '../presenter/PresenterBoard';
import { RouteReplay } from '../presenter/RouteReplay';
import { StandingsTable } from '../screens/FinalResult';
import { t } from '../text/id';
import { Board } from './Board';
import { FOLDED_ROWS, SCREEN_ROWS, boardCounts, foldRows, rankedBoard } from './Crowd';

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

const names = (count: number): string[] => Array.from({ length: count }, (_, i) => `P${i + 1}`);
const capacityFor = (count: number): Capacity => (count <= 20 ? 20 : count <= 50 ? 50 : 100);

/** A Balapan round of `count` in which the last three players have arrived, the last one first. */
function round(count: number) {
  let state = playing(names(count), { settings: { capacity: capacityFor(count) } });
  for (const id of [`p${count}`, `p${count - 1}`, `p${count - 2}`])
    state = link(state, id, 'Epsilon');
  return state;
}

const viewOf = (count: number, viewer: string): ClientView => selectView(round(count), viewer, NOW);

const text = (page: HTMLElement, testId: string): string[] =>
  [...page.querySelectorAll(`[data-testid="${testId}"]`)].map((el) => el.textContent ?? '');

describe('folding a list of players', () => {
  const rows = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1);

  it('shows every row up to eight on a presenter screen and up to twenty on a phone', () => {
    expect(foldRows(rows(8), false, { screen: true })).toMatchObject({ shown: rows(8), rest: 0 });
    expect(foldRows(rows(20), false, { screen: false })).toEqual({
      shown: rows(20),
      rest: 0,
      foldable: false,
      crowd: false,
    });
  });

  it.each([20, 50, 100])(
    'shows a presenter screen the top eight of %i and counts the rest',
    (n) => {
      const folded = foldRows(rows(n), false, { screen: true });
      expect(folded.shown).toEqual(rows(SCREEN_ROWS));
      expect(folded.rest).toBe(n - SCREEN_ROWS);
      expect(folded.foldable).toBe(false);
    },
  );

  it.each([50, 100])('keeps the own row of %i in sight on a phone, after the top ten', (n) => {
    const folded = foldRows(rows(n), false, { screen: false, isOwn: (row) => row === 37 });
    expect(folded.shown).toEqual([...rows(FOLDED_ROWS), 37]);
    expect(folded.rest).toBe(n - FOLDED_ROWS - 1);
    expect(foldRows(rows(n), true, { screen: false, isOwn: (row) => row === 37 }).shown).toEqual(
      rows(n),
    );
  });

  it('puts the own row first where the list says so, and does not repeat one in the top', () => {
    const first = foldRows(rows(50), false, {
      screen: false,
      isOwn: (row) => row === 37,
      pinOwn: 'first',
    });
    expect(first.shown).toEqual([37, ...rows(FOLDED_ROWS - 1)]);
    const top = foldRows(rows(50), false, { screen: false, isOwn: (row) => row === 3 });
    expect(top.shown).toEqual(rows(FOLDED_ROWS));
  });
});

describe('a crowd on the board', () => {
  const row = (playerId: string, patch: Partial<BoardRow>): BoardRow => ({
    playerId,
    steps: 0,
    arrived: false,
    place: null,
    dropped: false,
    hinted: false,
    current: null,
    route: null,
    ...patch,
  });

  it('ranks arrivals in their order, then who is underway, then who dropped', () => {
    const board = [
      row('a', {}),
      row('b', { dropped: true }),
      row('c', { arrived: true, place: 2 }),
      row('d', { arrived: true, place: 1 }),
      row('e', {}),
    ];
    expect(rankedBoard(board).map((r) => r.playerId)).toEqual(['d', 'c', 'a', 'e', 'b']);
    expect(boardCounts(board)).toBe(
      [t.crowd.arrived(2, 5), t.crowd.underway(2), t.crowd.dropped(1)].join(' · '),
    );
  });
});

describe('long lists on the screens', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  it('shows a presenter board of eight every row, as before', () => {
    const view = selectView(playing(names(8)), 'p1', NOW);
    const page = render(
      <PresenterBoard rows={view.round!.board} players={view.players} showArticles={false} />,
    );
    expect(text(page, 'presenter-name')).toEqual(names(8));
    expect(text(page, 'crowd-rest')).toEqual([]);
  });

  it.each([20, 50, 100])(
    'shows a presenter board of %i the top eight, arrivals first, and one line for the rest',
    (count) => {
      const view = viewOf(count, 'p1');
      const page = render(
        <PresenterBoard rows={view.round!.board} players={view.players} showArticles={false} />,
      );
      expect(text(page, 'presenter-name')).toEqual([
        `P${count}`,
        `P${count - 1}`,
        `P${count - 2}`,
        ...names(5),
      ]);
      expect(text(page, 'crowd-rest')).toEqual([
        `${t.crowd.others(count - 8)} · ${t.crowd.underway(count - 8)}`,
      ]);
    },
  );

  it('shows a phone board of twenty every row in board order', () => {
    const view = viewOf(20, 'p7');
    const page = render(<Board rows={view.round!.board} players={view.players} youId="p7" />);
    expect(page.querySelectorAll('tbody tr')).toHaveLength(20);
    expect(page.querySelector('.is-own')).toBeNull();
    expect(text(page, 'crowd-toggle')).toEqual([]);
  });

  it.each([50, 100])(
    'folds a phone board of %i: own row first, a count line, and all rows on request',
    (count) => {
      const view = viewOf(count, 'p37');
      const page = render(<Board rows={view.round!.board} players={view.players} youId="p37" />);
      const rows = [...page.querySelectorAll('tbody tr')];
      expect(rows).toHaveLength(FOLDED_ROWS);
      expect(rows[0]!.className).toBe('is-own');
      expect(rows[0]!.textContent).toContain('P37');
      expect(rows[1]!.textContent).toContain(`P${count}`);
      expect(text(page, 'board-counts')).toEqual([
        `${t.crowd.arrived(3, count)} · ${t.crowd.underway(count - 3)}`,
      ]);
      const toggle = page.querySelector<HTMLElement>('[data-testid="crowd-toggle"]')!;
      expect(toggle.textContent).toBe(t.crowd.showAll(count));
      act(() => toggle.click());
      expect(page.querySelectorAll('tbody tr')).toHaveLength(count);
      expect(toggle.textContent).toBe(t.crowd.showLess);
    },
  );

  const standings = (count: number) =>
    names(count).map((name, index) => ({
      playerId: name.toLowerCase(),
      rank: index + 1,
      points: 1000 - index,
      roundsCompleted: 1,
      totalSteps: 2,
    }));
  const people = (count: number) => selectView(playing(names(count)), 'p1', NOW).players;

  it.each([20, 50, 100])(
    'shows a presenter the top eight of %i standings and counts the rest',
    (count) => {
      const page = render(<StandingsTable rows={standings(count)} players={people(8)} screen />);
      expect(page.querySelectorAll('tbody tr')).toHaveLength(SCREEN_ROWS);
      expect(text(page, 'crowd-rest')).toEqual([t.crowd.others(count - SCREEN_ROWS)]);
    },
  );

  it.each([50, 100])('keeps the own rank in sight in %i standings on a phone', (count) => {
    const page = render(<StandingsTable rows={standings(count)} players={people(8)} youId="p42" />);
    const rows = [...page.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(FOLDED_ROWS + 1);
    expect(rows.at(-1)!.className).toContain('is-own');
    expect(rows.at(-1)!.textContent).toContain('42');
    expect(text(page, 'crowd-toggle')).toEqual([t.crowd.showAll(count)]);
  });

  it('shows twenty standings whole on a phone', () => {
    const page = render(<StandingsTable rows={standings(20)} players={people(8)} youId="p15" />);
    expect(page.querySelectorAll('tbody tr')).toHaveLength(20);
    expect(page.querySelector('.is-own')).toBeNull();
  });

  it.each([20, 50, 100])(
    'replays the first eight routes of %i, each with its journey, and counts the rest',
    (count) => {
      const ended = ok(endRoundNow(round(count), 'p1', NOW)).state;
      const view = selectView(ended, 'p1', NOW);
      const page = render(<RouteReplay outcome={view.outcomes[0]!} players={view.players} />);
      expect(page.querySelectorAll('[data-testid="replay-lane"]')).toHaveLength(SCREEN_ROWS);
      expect(page.querySelectorAll('[data-journey-of]')).toHaveLength(3);
      expect(text(page, 'crowd-rest')).toEqual([t.crowd.others(count - SCREEN_ROWS)]);
    },
  );
});
