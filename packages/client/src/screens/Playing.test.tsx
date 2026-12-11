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
  suggest,
  tick,
} from '@wiki-sprint/shared';
import type { SessionState } from '@wiki-sprint/shared';
import {
  NOW,
  PAIR,
  T0,
  link,
  lobby,
  ok,
  playing,
  seqRng,
  teamHolder,
  teamRelayPlaying,
} from '@wiki-sprint/shared/testkit';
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
    const status = [...page.querySelectorAll('[role="status"]')].find((el) =>
      el.textContent?.includes(t.play.watchingTitle),
    );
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

  it('a member watching Balapan by choice is shown where each player is, without the arrival hint', () => {
    let s = ok(setWatching(lobby(['Ana', 'Budi', 'Wati']), 'ana', 'wati', true)).state;
    s = tick(ok(startRound(s, 'ana', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = link(link(s, 'budi', 'Beta'), 'ana', 'Epsilon');
    const { view, round } = viewOf(s, 'wati');
    const page = render(<Playing view={view} round={round} />);
    const articles = [...page.querySelectorAll('[data-testid="board-article"]')];
    expect(articles.map((a) => a.textContent)).toEqual([`${t.board.currentlyAt} Beta`]);
    expect(page.textContent).toContain(t.play.watchingByChoice);
    expect(page.textContent).not.toContain(t.play.watchOthersHint);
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

  describe('the team relay', () => {
    /** Ana and Budi are team A on "Beta"; Citra and Dodi are team B on "Gama", suggesting "Omega". */
    function teamRelay(): SessionState {
      let s = teamRelayPlaying(['Ana', 'Budi', 'Citra', 'Dodi'], {
        ana: 'a',
        budi: 'a',
        citra: 'b',
        dodi: 'b',
      });
      s = link(s, teamHolder(s, 'a'), 'Beta');
      s = link(s, teamHolder(s, 'b'), 'Gama');
      const suggester = s.round!.teamRelays!.b.turnOrder.find((id) => id !== teamHolder(s, 'b'))!;
      return ok(suggest(s, suggester, 'Omega')).state;
    }

    it('shows a player the relay of their own team, and of the rival only its steps', () => {
      const s = teamRelay();
      for (const id of ['ana', 'budi']) {
        const { view, round } = viewOf(s, id);
        const page = render(<Playing view={view} round={round} />);
        expect(page.querySelector('[data-testid="breadcrumb"]')?.textContent).toContain('Beta');
        expect(page.querySelector('[data-testid="turn"]')).not.toBeNull();
        const strip = page.querySelector('[data-testid="rival-strip"]')!;
        expect(strip.querySelector('[data-testid="own-team"]')?.textContent).toBe(t.teams.names.a);
        expect(strip.querySelector('[data-testid="team-steps-b"]')?.textContent).toBe(
          t.teams.steps(t.teams.names.b, 1),
        );
        expect(strip.querySelector('[data-testid="team-steps-a"]')).toBeNull();
        expect(page.textContent).not.toContain('Gama');
        expect(page.textContent).not.toContain('Omega');
      }
    });

    it('names the holder of the own team, and lists only team-mates in the turn order', () => {
      const s = teamRelay();
      const { view, round } = viewOf(s, 'citra');
      const page = render(<Playing view={view} round={round} />);
      const holder = view.players.find((p) => p.id === teamHolder(s, 'b'))!.name;
      expect(page.querySelector('[data-testid="turn-name"]')?.textContent).toBe(holder);
      const order = page.querySelector('.relay-order')!.textContent!;
      expect(order).toContain('Citra');
      expect(order).toContain('Dodi');
      expect(order).not.toContain('Ana');
      expect(order).not.toContain('Budi');
      expect(page.querySelector('[data-testid="suggestions"]')?.textContent).toContain('Omega');
    });

    it('marks a rival team that has arrived', () => {
      const s = teamRelay();
      const view = selectView(s, 'ana', NOW);
      const round = {
        ...view.round!,
        teamRelays: view.round!.teamRelays!.map((relay) =>
          relay.team === 'b' ? { ...relay, arrived: true } : relay,
        ),
      };
      const page = render(<Playing view={view} round={round} />);
      expect(page.querySelector('[data-testid="team-steps-b"]')?.textContent).toContain(
        t.board.arrived,
      );
    });

    it('gives a watcher without a team both step counts and no article', () => {
      const s = teamRelay();
      const teamless: SessionState = {
        ...s,
        players: [
          ...s.players,
          {
            id: 'wati',
            name: 'Wati',
            joinedAt: NOW,
            role: 'player',
            watching: true,
            team: null,
            disconnectedAt: null,
          },
        ],
      };
      const { view, round } = viewOf(teamless, 'wati');
      const page = render(<Playing view={view} round={round} />);
      const progress = page.querySelector('[data-testid="team-progress"]')!;
      expect(progress.querySelector('[data-testid="team-steps-a"]')?.textContent).toBe(
        t.teams.steps(t.teams.names.a, 1),
      );
      expect(progress.querySelector('[data-testid="team-steps-b"]')?.textContent).toBe(
        t.teams.steps(t.teams.names.b, 1),
      );
      expect(page.querySelector('[data-testid="board"]')).toBeNull();
      expect(page.querySelector('[data-testid="turn"]')).toBeNull();
      for (const hidden of ['Beta', 'Gama', 'Omega'])
        expect(page.textContent).not.toContain(hidden);
    });
  });
});
