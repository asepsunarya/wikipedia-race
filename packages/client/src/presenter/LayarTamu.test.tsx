import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  INTRO_MS,
  defaultSettings,
  designatePresenter,
  endRoundNow,
  finishSession,
  selectView,
  setPresenter,
  setWatching,
  startRound,
  tick,
  updateSettings,
} from '@wiki-sprint/shared';
import type { ClientView, SessionState } from '@wiki-sprint/shared';
import { NOW, PAIR, T0, link, lobby, ok, seqRng } from '@wiki-sprint/shared/testkit';
import { App } from '../App';
import { useSession } from '../state/store';
import { screenNoticeText, t } from '../text/id';

const mounted: (() => void)[] = [];
const sent: { name: string; payload: unknown }[] = [];

/** The app as the device of `viewer` shows the room. */
function show(state: SessionState, viewer: string): HTMLElement {
  const view: ClientView = selectView(state, viewer, NOW);
  act(() => useSession.setState({ status: 'in-room', view, notice: null }));
  return render(<App />);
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

const buttons = (page: HTMLElement): string[] =>
  [...page.querySelectorAll('button')].map((b) => b.textContent ?? '');
const labelled = (page: HTMLElement, label: string): HTMLButtonElement | null =>
  page.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

/** Rani hosts from her own device and plays, Bimo plays, and "Layar" is the presenter screen. */
function room(): SessionState {
  return ok(designatePresenter(lobby(['Rani', 'Bimo', 'Layar']), 'rani', 'layar', true, seqRng()))
    .state;
}
const intro = (): SessionState => ok(startRound(room(), 'rani', PAIR, T0, seqRng())).state;
const play = (): SessionState => link(tick(intro(), T0 + INTRO_MS), 'bimo', 'Beta');
const result = (): SessionState => ok(endRoundNow(play(), 'rani', NOW + 1_000)).state;
const final = (): SessionState => ok(finishSession(result(), 'rani')).state;

/** Every control that changes the room, by the text on it. */
const ROOM_CONTROLS = [
  t.lobby.start,
  t.play.endRound,
  t.result.next,
  t.result.toFinal,
  t.result.finish,
  t.final.again,
  t.lobby.watch,
  t.lobby.unwatch,
  t.lobby.makeScreen,
  t.lobby.unmakeScreen,
];

describe('a guest device as the presenter screen', () => {
  const original = useSession.getState();

  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    };
    window.scrollTo = () => {};
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
    sent.length = 0;
    act(() => useSession.setState(original));
  });

  function recordSends(): void {
    act(() =>
      useSession.setState({
        send: async (name, payload) => {
          sent.push({ name, payload });
          return { ok: true };
        },
      }),
    );
  }

  describe('the host’s list', () => {
    it('offers to make each other member a screen, never the host’s own device', () => {
      const page = show(lobby(['Rani', 'Bimo', 'Layar']), 'rani');
      expect(labelled(page, t.lobby.makeScreenOf('Bimo'))?.textContent).toBe(t.lobby.makeScreen);
      expect(labelled(page, t.lobby.makeScreenOf('Layar'))).not.toBeNull();
      expect(labelled(page, t.lobby.makeScreenOf('Rani'))).toBeNull();
    });

    it('asks the server to make that member a screen', () => {
      const page = show(lobby(['Rani', 'Bimo', 'Layar']), 'rani');
      recordSends();
      act(() => labelled(page, t.lobby.makeScreenOf('Layar'))!.click());
      expect(sent).toEqual([{ name: 'host:presenter', payload: { targetId: 'layar', on: true } }]);
    });

    it('shows a screen apart from the players with its tag, and offers to seat it again', () => {
      const page = show(room(), 'rani');
      const players = [...page.querySelectorAll('[data-testid="player"]')];
      expect(players.map((row) => row.textContent)).not.toContain('Layar');
      expect(page.querySelector('[data-testid="player-count"]')?.textContent).toBe('2/8');
      const screen = page.querySelector('[data-testid="screen"]')!;
      expect(screen.textContent).toContain(t.lobby.presenterMode);
      expect(screen.textContent).toContain('Layar');
      recordSends();
      act(() => labelled(page, t.lobby.unmakeScreenOf('Layar'))!.click());
      expect(sent).toEqual([{ name: 'host:presenter', payload: { targetId: 'layar', on: false } }]);
    });

    it('offers the same in each team’s column in Tim Lawan Tim', () => {
      const teams = ok(
        updateSettings(
          lobby(['Rani', 'Bimo', 'Layar']),
          'rani',
          { ...defaultSettings(), mode: 'tim-lawan-tim' },
          seqRng(),
        ),
      ).state;
      const page = show(teams, 'rani');
      expect(labelled(page, t.lobby.makeScreenOf('Layar'))).not.toBeNull();
      expect(labelled(page, t.lobby.makeScreenOf('Rani'))).toBeNull();
    });

    it('explains near the device switch how another device becomes the screen', () => {
      const page = show(lobby(['Rani', 'Bimo']), 'rani');
      expect(page.querySelector('[data-testid="screen-help"]')?.textContent).toBe(
        'Mau layar besar di perangkat lain? Gabungkan perangkat itu ke ruang, lalu tekan Jadikan layar.',
      );
      const choice = page.querySelector('.presenter-choice')!;
      expect(choice.parentElement?.querySelector('[data-testid="screen-help"]')).not.toBeNull();
    });

    it('offers it between rounds beside Menonton, and to seat a screen again', () => {
      const page = show(result(), 'rani');
      const next = page.querySelector('[data-testid="next-players"]')!;
      expect(next.querySelector(`button[aria-label="${t.lobby.makeScreenOf('Bimo')}"]`)).not.toBe(
        null,
      );
      expect(
        next.querySelector(`button[aria-label="${t.lobby.unmakeScreenOf('Layar')}"]`),
      ).not.toBeNull();
    });

    it('on the host\u2019s own presenter screen only offers to seat a guest screen again', () => {
      const both = ok(setPresenter(room(), 'rani', true, seqRng())).state;
      for (const state of [both, ok(setPresenter(result(), 'rani', true, seqRng())).state]) {
        const page = show(state, 'rani');
        expect(buttons(page)).not.toContain(t.lobby.makeScreen);
        expect(labelled(page, t.lobby.unmakeScreenOf('Layar'))).not.toBeNull();
      }
    });

    it('is offered during no round', () => {
      for (const state of [intro(), play()]) {
        const page = show(state, 'rani');
        expect(buttons(page)).not.toContain(t.lobby.makeScreen);
        expect(buttons(page)).not.toContain(t.lobby.unmakeScreen);
      }
    });

    it('says why a device could not become a screen or a player again', () => {
      expect(screenNoticeText('presenter-limit')).toBe(t.lobby.screenLimit);
      expect(screenNoticeText('room-full')).toBe(t.lobby.screenSeatFull);
      expect(screenNoticeText('wrong-phase')).toBe(t.lobby.screenWrongPhase);
    });
  });

  describe('what the other members see', () => {
    it('a player sees the tag and has nothing to press about it', () => {
      const page = show(room(), 'bimo');
      expect(page.querySelector('[data-testid="screen"]')?.textContent).toContain(
        `${t.lobby.presenterMode}Layar`,
      );
      expect(buttons(page)).not.toContain(t.lobby.makeScreen);
      expect(buttons(page)).not.toContain(t.lobby.unmakeScreen);
      expect(page.querySelector('[data-testid="screen-help"]')).toBeNull();
      expect(page.querySelector('.presenter-choice')).toBeNull();
    });

    it('a member cannot make their own device a screen', () => {
      const page = show(lobby(['Rani', 'Bimo', 'Layar']), 'layar');
      expect(page.querySelector('[data-testid="presenter"]')).toBeNull();
      expect(buttons(page)).not.toContain(t.lobby.makeScreen);
      expect(page.textContent).not.toContain(t.lobby.deviceLegend);
    });
  });

  describe('the screen itself', () => {
    it('switches to the presenter layout as soon as it is designated, and back', () => {
      const before = show(lobby(['Rani', 'Bimo', 'Layar']), 'layar');
      expect(before.querySelector('[data-testid="presenter"]')).toBeNull();
      act(() => useSession.setState({ view: selectView(room(), 'layar', NOW) }));
      expect(before.querySelector('[data-testid="presenter"]')).not.toBeNull();
      expect(before.querySelector('[data-testid="presenter-code"]')?.textContent).toBe('TEST');
      act(() =>
        useSession.setState({ view: selectView(lobby(['Rani', 'Bimo', 'Layar']), 'layar', NOW) }),
      );
      expect(before.querySelector('[data-testid="presenter"]')).toBeNull();
    });

    it('shows the lobby with the way in and the players, and no say over the room', () => {
      const page = show(room(), 'layar');
      expect(page.querySelector('[data-testid="qr"]')).not.toBeNull();
      const names = [...page.querySelectorAll('[data-testid="presenter-name"]')];
      expect(names.map((n) => n.textContent)).toEqual(['Rani', 'Bimo']);
      expect(page.querySelector('[data-testid="screen"]')).toBeNull();
      for (const control of ROOM_CONTROLS) expect(buttons(page)).not.toContain(control);
      expect(page.querySelector('.presenter-choice')).toBeNull();
      expect(page.querySelector('form, select, input')).toBeNull();
      expect(page.textContent).toContain(t.lobby.waitForHost);
    });

    it('lists the other presenter screens of the room, not itself', () => {
      const two = ok(designatePresenter(room(), 'rani', 'bimo', true, seqRng())).state;
      const screens = [...show(two, 'layar').querySelectorAll('[data-testid="screen"]')];
      expect(screens.map((screen) => screen.textContent)).toEqual([`${t.lobby.presenterMode}Bimo`]);
    });

    it.each([
      ['the round’s opening', intro],
      ['the board', play],
      ['the final result', final],
    ])('shows %s without any control that changes the room', (_what, state) => {
      const page = show(state(), 'layar');
      expect(page.querySelector('[data-testid="presenter"]')).not.toBeNull();
      for (const control of ROOM_CONTROLS) expect(buttons(page)).not.toContain(control);
      expect(page.querySelector('.presenter-choice')).toBeNull();
    });

    it('shows the board of the round in play', () => {
      const page = show(play(), 'layar');
      const board = page.querySelector('[data-testid="presenter-board"]')!;
      expect(board.textContent).toContain('Rani');
      expect(board.textContent).toContain('Bimo');
      expect(board.textContent).not.toContain('Layar');
    });

    it('replays the routes with its own controls, and leaves the next round to the host', () => {
      const page = show(result(), 'layar');
      expect(page.querySelector('[data-testid="replay-lane"]')).not.toBeNull();
      expect(buttons(page)).toContain(t.replay.restart);
      expect(buttons(page)).toContain(t.replay.skip);
      expect(labelled(page, t.journey.watchOf('Bimo'))?.textContent).toBe(t.journey.watch);
      for (const control of ROOM_CONTROLS) expect(buttons(page)).not.toContain(control);
      expect(page.querySelector('.presenter-choice')).toBeNull();
      expect(page.querySelector('[data-testid="next-players"]')).toBeNull();
      expect(page.querySelector('[data-testid="result-head"]')?.textContent).toContain(
        t.result.waitForHost,
      );
    });
  });

  describe('the host’s own device while a guest device is the screen', () => {
    it('keeps the player layout in every phase', () => {
      for (const state of [room(), intro(), play(), result(), final()])
        expect(show(state, 'rani').querySelector('[data-testid="presenter"]')).toBeNull();
    });

    it('starts the session and changes the settings from the lobby', () => {
      const page = show(room(), 'rani');
      expect(buttons(page)).toContain(t.lobby.start);
      expect(page.textContent).toContain(t.lobby.deviceLegend);
      expect(page.querySelector('input[name="device-use"]')).not.toBeNull();
      expect(page.querySelector('select, input[type="radio"]:not([name="device-use"])')).not.toBe(
        null,
      );
    });

    it.each([
      ['plays', (s: SessionState) => s],
      ['watches', (s: SessionState) => ok(setWatching(s, 'rani', 'rani', true)).state],
    ])('ends the round while the host %s', (_how, seat) => {
      const started = ok(startRound(seat(room()), 'rani', PAIR, T0, seqRng())).state;
      const page = show(tick(started, T0 + INTRO_MS), 'rani');
      expect(buttons(page)).toContain(t.play.endRound);
      recordSends();
      act(() =>
        [...page.querySelectorAll('button')]
          .find((b) => b.textContent === t.play.endRound)!
          .click(),
      );
      expect(sent).toEqual([{ name: 'host:endRound', payload: {} }]);
    });

    it('moves on, ends the session and changes the settings at the round result', () => {
      const page = show(result(), 'rani');
      expect(buttons(page)).toContain(t.result.next);
      expect(buttons(page)).toContain(t.result.finish);
      expect(page.querySelector('input[name="device-use"]')).not.toBeNull();
      expect(page.querySelector('[data-testid="next-players"]')).not.toBeNull();
      expect(page.querySelector('[data-testid="replay-lane"]')).toBeNull();
    });

    it('goes to the final result after the last round, and plays again from there', () => {
      const last = ok(
        updateSettings(result(), 'rani', { ...result().settings, roundCount: 1 }, seqRng()),
      ).state;
      expect(buttons(show(last, 'rani'))).toContain(t.result.toFinal);
      expect(buttons(show(final(), 'rani'))).toContain(t.final.again);
    });
  });
});
