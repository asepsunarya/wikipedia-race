import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SessionSettings, SessionState } from '@wiki-sprint/shared';
import {
  AUTO_ADVANCE_MS,
  INTRO_MS,
  defaultSettings,
  endRoundNow,
  pauseAdvance,
  refuseAdvance,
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
import { PresenterScreen } from '../presenter/PresenterScreen';
import type { ClientAck } from '../state/connection';
import { useSession } from '../state/store';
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

  describe('the automatic advance', () => {
    const SEEN_MS = 3_000;

    /** Records what the screen sends; every message is answered with `ack`. */
    function fakeServer(ack: ClientAck = { ok: true }) {
      const sent: { name: string; payload: unknown }[] = [];
      const original = useSession.getState().send;
      useSession.setState({
        send: (async (name: string, payload: unknown) => {
          sent.push({ name, payload });
          return ack;
        }) as typeof original,
      });
      mounted.push(() => useSession.setState({ send: original, notice: null }));
      return sent;
    }

    /** A round's result reached at NOW in a room of A (host) and B, three seconds ago. */
    function result(settings: Partial<SessionSettings> = {}): SessionState {
      vi.useFakeTimers({ now: 5_000_000, toFake: ['Date'] });
      mounted.push(() => vi.useRealTimers());
      useSession.setState({ clockOffsetMs: NOW + SEEN_MS - Date.now() });
      mounted.push(() => useSession.setState({ clockOffsetMs: 0 }));
      const state = playing(['A', 'B'], {
        settings: { roundCount: 2, autoAdvance: true, ...settings },
      });
      return ok(endRoundNow(state, 'a', NOW)).state;
    }

    const page = (state: SessionState, viewer: string) =>
      render(<RoundResult view={selectView(state, viewer, NOW + SEEN_MS)} />);
    const strip = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('[data-testid="auto-advance"]');
    const buttons = (container: HTMLElement) =>
      [...container.querySelectorAll('button')].map((button) => button.textContent);
    const press = (container: HTMLElement, label: string) =>
      act(async () =>
        [...container.querySelectorAll('button')].find((b) => b.textContent === label)!.click(),
      );

    it('counts down to the next round for the host, with Jeda beside the usual buttons', () => {
      const container = page(result(), 'a');
      expect(AUTO_ADVANCE_MS).toBe(20_000);
      expect(container.querySelector('[data-testid="auto-countdown"]')?.textContent).toBe(
        'Ronde berikutnya dalam 0:17',
      );
      expect(buttons(strip(container)!)).toEqual(['Jeda']);
      expect(buttons(container)).toEqual(
        expect.arrayContaining(['Ronde berikutnya', 'Akhiri sesi']),
      );
    });

    it('counts down to the final result after the last round', () => {
      const container = page(result({ roundCount: 1 }), 'a');
      expect(container.querySelector('[data-testid="auto-countdown"]')?.textContent).toBe(
        'Hasil akhir dalam 0:17',
      );
      expect(buttons(container)).toContain('Lihat hasil akhir');
    });

    it('shows a guest the countdown and no button for it', () => {
      const container = page(result(), 'b');
      expect(strip(container)!.textContent).toBe('Ronde berikutnya dalam 0:17');
      expect(buttons(strip(container)!)).toEqual([]);
      expect(buttons(container)).not.toContain('Jeda');
      expect(container.textContent).toContain(t.result.waitForHost);
    });

    it('shows it on the big screen too, the host’s and a guest’s', () => {
      const state = result();
      const hostScreen = ok(setPresenter(state, 'a', true, seqRng())).state;
      const big = render(<PresenterScreen view={selectView(hostScreen, 'a', NOW + SEEN_MS)} />);
      expect(big.querySelector('[data-testid="auto-countdown"]')?.textContent).toBe(
        'Ronde berikutnya dalam 0:17',
      );
      expect(buttons(strip(big)!)).toEqual(['Jeda']);
      const guestScreen: SessionState = {
        ...state,
        players: state.players.map((p) => (p.id === 'b' ? { ...p, role: 'presenter' } : p)),
      };
      const other = render(<PresenterScreen view={selectView(guestScreen, 'b', NOW + SEEN_MS)} />);
      expect(strip(other)!.textContent).toBe('Ronde berikutnya dalam 0:17');
    });

    it('pauses on Jeda', async () => {
      const sent = fakeServer();
      const container = page(result(), 'a');
      await press(container, 'Jeda');
      expect(sent).toEqual([{ name: 'host:advance', payload: { paused: true } }]);
    });

    it('says it is paused, and offers the host to start the countdown again', async () => {
      const sent = fakeServer();
      const paused = ok(pauseAdvance(result(), 'a', true, NOW)).state;
      const container = page(paused, 'a');
      expect(container.querySelector('[data-testid="auto-paused"]')?.textContent).toBe(
        'Lanjut otomatis dijeda',
      );
      expect(container.querySelector('[data-testid="auto-countdown"]')).toBeNull();
      expect(buttons(strip(container)!)).toEqual(['Lanjutkan hitung mundur']);
      await press(container, 'Lanjutkan hitung mundur');
      expect(sent).toEqual([{ name: 'host:advance', payload: { paused: false } }]);
      const guest = page(paused, 'b');
      expect(strip(guest)!.textContent).toBe('Lanjut otomatis dijeda');
      expect(buttons(strip(guest)!)).toEqual([]);
    });

    it('tells the host why an automatic start was refused, in the words of the button', () => {
      const refused = refuseAdvance(result(), 'no-players');
      const container = page(refused, 'a');
      expect(container.querySelector('[data-testid="auto-refused"]')?.textContent).toBe(
        t.lobby.blocked['no-players'],
      );
      expect(strip(container)!.textContent).toContain('Lanjut otomatis dijeda');
      expect(buttons(strip(container)!)).toEqual(['Lanjutkan hitung mundur']);
      const gone = page(refuseAdvance(result(), 'theme-unavailable'), 'a');
      expect(gone.querySelector('[data-testid="auto-refused"]')?.textContent).toBe(
        t.settings.themeGone,
      );
      const guest = page(refused, 'b');
      expect(guest.querySelector('[data-testid="auto-refused"]')).toBeNull();
    });

    it('shows nothing of it with the setting off', () => {
      const container = page(result({ autoAdvance: false }), 'a');
      expect(strip(container)).toBeNull();
      expect(container.textContent).not.toContain('Jeda');
    });

    it('keeps Ronde berikutnya working at once', async () => {
      const sent = fakeServer();
      const container = page(result(), 'a');
      await press(container, 'Ronde berikutnya');
      expect(sent).toEqual([{ name: 'host:next', payload: {} }]);
    });

    it('says nothing when the button loses the race with the countdown', async () => {
      const original = useSession.getState().send;
      const asked: unknown[] = [];
      useSession.setState({
        send: (async (_name, _payload, opts) => {
          asked.push(opts?.explain?.('wrong-phase'), opts?.explain?.('no-players'));
          return { ok: false, reason: 'wrong-phase' };
        }) as typeof original,
      });
      mounted.push(() => useSession.setState({ send: original }));
      const container = page(result(), 'a');
      await press(container, 'Ronde berikutnya');
      expect(asked).toEqual([null, t.notice.generic]);
    });
  });
});
