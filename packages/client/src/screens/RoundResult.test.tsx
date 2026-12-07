import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { SessionSettings, SessionState } from '@wiki-sprint/shared';
import {
  INTRO_MS,
  defaultSettings,
  endRoundNow,
  selectView,
  setConnected,
  setPresenter,
  setTeam,
  startRound,
  takeHint,
  tick,
} from '@wiki-sprint/shared';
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
import { RoundResult } from './RoundResult';

const mounted: (() => void)[] = [];

/** A Tim Lawan Tim round that both teams finished together, so it ends level. */
function levelTeamRound(): SessionState {
  const room = lobby(['A', 'B'], { mode: 'tim-lawan-tim' });
  const split = ok(setTeam(ok(setTeam(room, 'a', 'a', 'a')).state, 'a', 'b', 'b')).state;
  const started = tick(ok(startRound(split, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
  const ended = ok(endRoundNow(started, 'a', NOW)).state;
  const [outcome] = ended.history;
  return { ...ended, history: [{ ...outcome!, endedBy: 'complete', winner: 'draw' }] };
}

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

describe('RoundResult', () => {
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

  it('draws a route whose title is not well-formed Unicode', () => {
    const state = ok(endRoundNow(link(playing(['A', 'B']), 'b', 'Beta\uD800'), 'a', NOW)).state;
    const page = render(<RoundResult view={selectView(state, 'a', NOW)} />);
    const links = [...page.querySelectorAll('[data-testid="routes"] a')];
    expect(links.map((a) => a.getAttribute('href'))).toContain(
      'https://id.wikipedia.org/wiki/Beta%EF%BF%BD',
    );
  });

  it('does not say one team finished when the round ends level', () => {
    const page = render(<RoundResult view={selectView(levelTeamRound(), 'a', NOW)} />);
    expect(page.textContent).toContain(t.result.draw);
    expect(page.textContent).not.toContain(t.result.teamComplete);
  });

  it('marks a disconnected player in the list for the next round, as the lobby does', () => {
    const ended = ok(endRoundNow(playing(['A', 'B']), 'a', NOW)).state;
    const gone = setConnected(ended, 'b', false, NOW);
    const page = render(<RoundResult view={selectView(gone, 'a', NOW)} />);
    const rows = [...page.querySelectorAll('[data-testid="next-player"]')];
    expect(rows.map((row) => row.textContent?.includes(t.lobby.disconnectedTag))).toEqual([
      false,
      true,
    ]);
  });

  describe('the Balapan score', () => {
    /**
     * The spec's example in a 3-minute round: Ana 4 steps in 1:00, Budi 3 steps in 2:00 with the
     * hint, Citra 6 steps in 2:30, Dodi never arrives.
     */
    function scored(settings: Partial<SessionSettings> = {}): SessionState {
      let s = playing(['Ana', 'Budi', 'Citra', 'Dodi'], { settings });
      const started = s.round!.startedAt!;
      const walk = (id: string, steps: number, at: number): void => {
        for (let step = 1; step < steps; step++) s = link(s, id, `${id}-${step}`, at);
        s = link(s, id, 'Epsilon', at);
      };
      s = ok(takeHint(s, 'budi', NOW)).state;
      walk('budi', 3, started + 120_000);
      walk('ana', 4, started + 60_000);
      walk('citra', 6, started + 150_000);
      return tick(s, s.round!.endsAt!);
    }

    const cells = (page: HTMLElement): (string | null)[][] =>
      [...page.querySelectorAll('[data-testid="score-row"]')].map((row) =>
        [...row.querySelectorAll('td')].map((cell) => cell.textContent),
      );
    const parts = (page: HTMLElement): (string | null)[][] =>
      [...page.querySelectorAll('[data-testid="score-parts"]')].map((line) =>
        [...line.querySelectorAll('span')].map((part) => part.textContent),
      );

    it('lists steps, time taken and points, the highest score first whoever arrived first', () => {
      const page = render(<RoundResult view={selectView(scored(), 'dodi', NOW)} />);
      const table = page.querySelector('[data-testid="round-scores"]')!;
      const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent);
      expect(heads.slice(1)).toEqual([
        t.result.player,
        t.result.steps,
        t.result.time,
        t.result.points,
      ]);
      expect(cells(page)).toEqual([
        ['1', 'Ana', '4', '1:00', '710'],
        ['2', `Budi${t.hint.tag}`, '3', '2:00', '520'],
        ['3', 'Citra', '6', '2:30', '330'],
        ['–', `Dodi ${t.result.notArrived}`, '0', `–${t.result.noTime}`, '0'],
      ]);
      expect(table.querySelectorAll('tr.is-first')).toHaveLength(1);
      expect(table.querySelector('tr.is-first')?.textContent).toContain('Ana');
    });

    it('gives two arrivals with the same round score the same place, as the standings do', () => {
      let s = playing(['Ana', 'Budi', 'Citra']);
      const started = s.round!.startedAt!;
      s = link(s, 'budi', 'Epsilon', started + 60_000);
      s = link(s, 'ana', 'Epsilon', started + 60_000);
      s = link(s, 'citra', 'Gama', started + 90_000);
      s = link(s, 'citra', 'Epsilon', started + 90_000);
      const page = render(<RoundResult view={selectView(s, 'ana', NOW)} />);
      expect(cells(page).map((row) => row.slice(0, 2))).toEqual([
        ['1', 'Budi'],
        ['1', 'Ana'],
        ['3', 'Citra'],
      ]);
      const points = cells(page).map((row) => row[4]);
      expect(points[0]).toBe(points[1]);
      expect(page.querySelectorAll('[data-testid="round-scores"] tr.is-first')).toHaveLength(2);
    });

    it('shows the three parts of each score, which add up to the points', () => {
      const page = render(<RoundResult view={selectView(scored(), 'ana', NOW)} />);
      expect(parts(page)).toEqual([
        [t.result.parts.steps(380), t.result.parts.time(330)],
        [t.result.parts.steps(500), t.result.parts.time(170), t.result.parts.hint(150)],
        [t.result.parts.steps(250), t.result.parts.time(80)],
      ]);
      expect(t.result.parts.hint(150)).toBe('Petunjuk −150');
      expect(page.querySelector('[data-testid="round-scores"]')!.textContent).not.toContain(
        t.result.doubled,
      );
    });

    it('tags only who took the hint, and gives someone who did not arrive no parts', () => {
      const page = render(<RoundResult view={selectView(scored(), 'ana', NOW)} />);
      const tags = [...page.querySelectorAll('[data-testid="score-row"]')].map(
        (row) => row.querySelector('[data-testid="hint-tag"]') !== null,
      );
      expect(tags).toEqual([false, true, false, false]);
      const dodi = page.querySelectorAll('[data-testid="round-scores"] tbody')[3]!;
      expect(dodi.querySelector('[data-testid="score-parts"]')).toBeNull();
    });

    it('on the last round the points are doubled and the parts say so', () => {
      const last = scored({ roundCount: 1, rounds: [defaultSettings().rounds[0]!] });
      const page = render(<RoundResult view={selectView(last, 'ana', NOW)} />);
      expect(cells(page).map((row) => row[4])).toEqual(['1420', '1040', '660', '0']);
      expect(parts(page)[0]).toEqual([
        t.result.parts.steps(380),
        t.result.parts.time(330),
        t.result.doubled,
      ]);
      expect(parts(page)[1]).toEqual([
        t.result.parts.steps(500),
        t.result.parts.time(170),
        t.result.parts.hint(150),
        '×2',
      ]);
    });

    it('the standings beside it show the totals only', () => {
      const page = render(<RoundResult view={selectView(scored(), 'ana', NOW)} />);
      const standings = page.querySelector('[data-testid="standings"]')!;
      expect(
        [...standings.querySelectorAll('[data-testid="points"]')].map((p) => p.textContent),
      ).toEqual(['710', '520', '330', '0']);
      expect(standings.querySelector('[data-testid="score-parts"]')).toBeNull();
    });

    it('is the same table on the presenter screen', () => {
      const room = scored();
      const presenting = ok(setPresenter(room, 'ana', true, seqRng())).state;
      const page = render(<RoundResult view={selectView(presenting, 'ana', NOW)} />);
      expect(cells(page)[1]).toEqual(['2', `Budi${t.hint.tag}`, '3', '2:00', '520']);
      expect(parts(page)[1]).toHaveLength(3);
    });
  });

  describe('the team relay', () => {
    const TEAMS = { a: 'a', b: 'a', c: 'b' } as const;

    function wonByTeamB(): SessionState {
      let s = teamRelayPlaying(['A', 'B', 'C'], TEAMS);
      s = link(s, teamHolder(s, 'a'), 'Beta');
      return link(link(s, 'c', 'Gama'), 'c', 'Epsilon', NOW + 1);
    }

    it('shows the winner and one route per team, open to both teams', () => {
      for (const viewer of ['a', 'c']) {
        const page = render(<RoundResult view={selectView(wonByTeamB(), viewer, NOW + 2)} />);
        expect(page.querySelector('[data-testid="team-verdict"]')?.textContent).toBe(
          t.result.teamWon(t.teams.names.b),
        );
        expect(page.textContent).toContain(t.result.teamArrived);
        expect(page.textContent).not.toContain(t.result.teamComplete);
        const titles = (team: string) =>
          [...page.querySelectorAll(`[data-testid="routes-team-${team}"] .route a`)].map(
            (a) => a.textContent,
          );
        expect(titles('a')).toEqual(['Alfa', 'Beta']);
        expect(titles('b')).toEqual(['Alfa', 'Gama', 'Epsilon']);
        expect(page.querySelector('[data-testid="team-arrival-a"]')?.textContent).toBe(
          t.result.notArrived,
        );
        expect(page.querySelector('[data-testid="team-arrival-b"]')?.textContent).toBe(
          t.board.arrived,
        );
        const teamA = page.querySelector('[data-testid="routes-team-a"]')!.textContent!;
        expect(teamA).toContain(t.teams.stepCount(1));
        expect(teamA).toContain('A, B');
      }
    });

    it('calls a round nobody finished a draw', () => {
      const ended = ok(endRoundNow(teamRelayPlaying(['A', 'B', 'C'], TEAMS), 'a', NOW)).state;
      const page = render(<RoundResult view={selectView(ended, 'c', NOW)} />);
      expect(page.querySelector('[data-testid="team-verdict"]')?.textContent).toBe(t.result.draw);
      expect(page.textContent).toContain(t.result.endedBy.host);
      expect(page.querySelector('[data-testid="team-arrival-b"]')?.textContent).toBe(
        t.result.notArrived,
      );
    });
  });
});
