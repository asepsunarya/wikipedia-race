import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PlayerView, RoundOutcome } from '@wiki-sprint/shared';
import { t } from '../text/id';
import { REPLAY_TICK_MS, RouteReplay } from './RouteReplay';

const mounted: (() => void)[] = [];

const PLAYERS: PlayerView[] = ['Rani', 'Bimo', 'Sari'].map((name) => ({
  id: name.toLowerCase(),
  name,
  role: 'player',
  isHost: false,
  connected: true,
  watching: false,
  team: null,
}));

/** Rani arrives in two steps, Sari in three; Bimo wanders four steps and does not arrive. */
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
  arrivals: ['rani', 'sari'],
  routes: {
    rani: { route: ['Alfa', 'Gama', 'Zeta'], steps: 2, arrived: true },
    bimo: { route: ['Alfa', 'Beta', 'Delta', 'Beta', 'Eta'], steps: 4, arrived: false },
    sari: { route: ['Alfa', 'Beta', 'Gama', 'Zeta'], steps: 3, arrived: true },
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

function render(outcome: RoundOutcome = OUTCOME): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<RouteReplay outcome={outcome} players={PLAYERS} />));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

/** The titles each lane shows, in lane order. */
function lanes(page: HTMLElement): string[][] {
  return [...page.querySelectorAll('[data-testid="replay-lane"]')].map((lane) =>
    [...lane.querySelectorAll('.replay-chip')].map((chip) => chip.textContent ?? ''),
  );
}

function tags(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[data-testid="replay-lane"]')].map(
    (lane) => lane.querySelector('[data-testid="replay-tag"]')?.textContent ?? '',
  );
}

function button(page: HTMLElement, name: string): HTMLButtonElement | undefined {
  return [...page.querySelectorAll('button')].find((b) => b.textContent === name);
}

function advance(ms: number): void {
  act(() => vi.advanceTimersByTime(ms));
}

describe('RouteReplay', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
    vi.useRealTimers();
  });

  it('starts on the start article and adds one step to every lane per tick', () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    const page = render();
    expect(page.querySelector('[data-testid="replay"]')?.getAttribute('aria-labelledby')).toBe(
      'replay-heading',
    );
    expect(page.querySelector('#replay-heading')?.textContent).toBe(t.replay.heading);
    expect(lanes(page)).toEqual([['Alfa'], ['Alfa'], ['Alfa']]);
    advance(REPLAY_TICK_MS);
    expect(lanes(page)).toEqual([
      ['Alfa', 'Gama'],
      ['Alfa', 'Beta'],
      ['Alfa', 'Beta'],
    ]);
    advance(REPLAY_TICK_MS);
    expect(lanes(page)[0]).toEqual(['Alfa', 'Gama', 'Zeta']);
    expect(page.querySelectorAll('[data-testid="replay-target"]')).toHaveLength(1);
    expect(tags(page)).toEqual(['', '', '']);
    expect(page.querySelector('[data-testid="replay-summary"]')?.textContent).toBe('');
    advance(REPLAY_TICK_MS);
    // Rani has no more steps: her lane stays as it was while Sari's grows.
    expect(lanes(page)[0]).toEqual(['Alfa', 'Gama', 'Zeta']);
    expect(lanes(page)[1]).toEqual(['Alfa', 'Beta', 'Gama', 'Zeta']);
  });

  it('marks the lanes when the last step shows, and stops there', () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    const page = render();
    advance(REPLAY_TICK_MS * 4);
    expect(lanes(page)[2]).toEqual(['Alfa', 'Beta', 'Delta', 'Beta', 'Eta']);
    expect(tags(page)).toEqual([t.replay.shortest, '', t.replay.longest]);
    const ends = [...page.querySelectorAll('[data-testid="replay-lane"]')].map(
      (lane) => lane.querySelector('.replay-mark')?.textContent,
    );
    expect(ends).toEqual([t.board.arrived, t.board.arrived, t.result.notArrived]);
    expect(page.querySelector('[data-testid="replay-summary"]')?.textContent).toBe(
      [t.replay.done, t.replay.shortestLine('Rani', 2), t.replay.longestLine('Bimo', 4)].join(' '),
    );
    expect(button(page, t.replay.skip)).toBeUndefined();
    advance(REPLAY_TICK_MS * 5);
    expect(lanes(page)[2]).toHaveLength(5);
  });

  it('jumps to the end with Lewati and moves focus to Putar ulang', () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    const page = render();
    act(() => button(page, t.replay.skip)!.click());
    expect(lanes(page).map((lane) => lane.length)).toEqual([3, 4, 5]);
    expect(tags(page)).toEqual([t.replay.shortest, '', t.replay.longest]);
    expect(document.activeElement?.textContent).toBe(t.replay.restart);
  });

  it('starts over with Putar ulang', () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    const page = render();
    act(() => button(page, t.replay.skip)!.click());
    act(() => button(page, t.replay.restart)!.click());
    expect(lanes(page)).toEqual([['Alfa'], ['Alfa'], ['Alfa']]);
    expect(tags(page)).toEqual(['', '', '']);
    expect(button(page, t.replay.skip)).toBeDefined();
    advance(REPLAY_TICK_MS);
    expect(lanes(page).map((lane) => lane.length)).toEqual([2, 2, 2]);
  });

  it('shows every route whole and marked at once with reduced motion, with no timer', () => {
    vi.useFakeTimers();
    setReducedMotion(true);
    const page = render();
    expect(lanes(page).map((lane) => lane.length)).toEqual([3, 4, 5]);
    expect(tags(page)).toEqual([t.replay.shortest, '', t.replay.longest]);
    expect(button(page, t.replay.skip)).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps a long title whole in its title for the eye that sees it cut', () => {
    setReducedMotion(true);
    const long = 'Daftar tokoh yang pernah menjabat sebagai gubernur di wilayah yang sangat jauh';
    const page = render({
      ...OUTCOME,
      routes: { ...OUTCOME.routes, rani: { route: ['Alfa', long], steps: 1, arrived: false } },
      arrivals: ['sari'],
    });
    const chip = [...page.querySelectorAll('.replay-chip')].find((c) => c.textContent === long);
    expect(chip?.getAttribute('title')).toBe(long);
  });

  it('draws nothing when nobody left the start article', () => {
    setReducedMotion(false);
    const still = { route: ['Alfa'], steps: 0, arrived: false };
    const page = render({
      ...OUTCOME,
      arrivals: [],
      routes: { rani: still, bimo: still, sari: still },
    });
    expect(page.querySelector('[data-testid="replay"]')).toBeNull();
  });

  it('replays the relay as one lane under the team route', () => {
    setReducedMotion(true);
    const page = render({
      ...OUTCOME,
      mode: 'estafet',
      routes: {},
      arrivals: [],
      relayRoute: { route: ['Alfa', 'Beta', 'Zeta'], steps: 2, arrived: true },
    });
    expect(lanes(page)).toEqual([['Alfa', 'Beta', 'Zeta']]);
    expect(page.querySelector('.replay-name')?.textContent).toBe(t.relay.teamRoute);
    expect(page.querySelector('[data-testid="replay-target"]')?.textContent).toBe('Zeta');
  });

  it('puts the lanes of Tim Lawan Tim under their team', () => {
    setReducedMotion(true);
    const page = render({
      ...OUTCOME,
      mode: 'tim-lawan-tim',
      teams: { rani: 'a', bimo: 'b', sari: 'b' },
      winner: 'a',
    });
    const heads = [...page.querySelectorAll('.replay-team')].map((h) => h.textContent ?? '');
    expect(heads).toHaveLength(2);
    expect(heads[0]).toContain(t.teams.names.a);
    expect(heads[1]).toContain(t.teams.names.b);
    const groups = [...page.querySelectorAll('.replay-group')].map((group) =>
      [...group.querySelectorAll('.replay-name')].map((n) => n.textContent),
    );
    expect(groups).toEqual([['Rani'], ['Sari', 'Bimo']]);
  });

  it('replays the team relay as one lane per team, each with its team mark', () => {
    setReducedMotion(true);
    const page = render({
      ...OUTCOME,
      mode: 'tim-lawan-tim',
      arrivals: [],
      routes: {},
      teams: { rani: 'a', bimo: 'a', sari: 'b' },
      winner: 'b',
      teamRoutes: {
        a: { route: ['Alfa', 'Beta', 'Delta'], steps: 2, arrived: false },
        b: { route: ['Alfa', 'Zeta'], steps: 1, arrived: true },
      },
    });
    const rows = [...page.querySelectorAll('[data-testid="replay-lane"]')];
    expect(rows.map((row) => row.getAttribute('data-team'))).toEqual(['a', 'b']);
    expect(rows.map((row) => row.querySelector('.replay-name')?.textContent)).toEqual([
      t.teams.names.a,
      t.teams.names.b,
    ]);
    expect(rows.map((row) => row.querySelector('.team-marker')?.className)).toEqual([
      'team-marker team-marker-a',
      'team-marker team-marker-b',
    ]);
    expect(rows.every((row) => row.querySelector('.avatar') === null)).toBe(true);
    expect(lanes(page)).toEqual([
      ['Alfa', 'Beta', 'Delta'],
      ['Alfa', 'Zeta'],
    ]);
    expect(rows[1]!.querySelector('[data-testid="replay-target"]')?.textContent).toBe('Zeta');
    expect(tags(page)).toEqual([t.replay.longest, t.replay.shortest]);
  });
});
