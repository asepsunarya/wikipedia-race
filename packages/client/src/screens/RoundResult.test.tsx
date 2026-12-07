import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { SessionState } from '@wiki-sprint/shared';
import {
  INTRO_MS,
  endRoundNow,
  selectView,
  setConnected,
  setTeam,
  startRound,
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
