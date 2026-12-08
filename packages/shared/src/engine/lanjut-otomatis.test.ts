import { describe, expect, it } from 'vitest';
import { clientMessages, settingsSchema } from '../protocol/messages';
import { AUTO_ADVANCE_MS, defaultSettings } from './defaults';
import {
  advanceDue,
  endRoundNow,
  finishSession,
  pauseAdvance,
  playAgain,
  refuseAdvance,
  restartAdvance,
  startRound,
  tick,
} from './round';
import { updateSettings } from './session';
import { NOW, lobby, ok, playing, seqRng } from './testkit';
import { selectView } from './view';
import type { SessionSettings, SessionState } from './types';

const PAIR_2 = { start: 'Beta', target: 'Zeta' };

/** A round's result reached at NOW, in a room of A (host) and B. */
function result(settings: Partial<SessionSettings> = {}): SessionState {
  const state = playing(['A', 'B'], { settings: { roundCount: 2, ...settings } });
  return ok(endRoundNow(state, 'a', NOW)).state;
}

const auto = (settings: Partial<SessionSettings> = {}) =>
  result({ autoAdvance: true, ...settings });

describe('the automatic advance setting', () => {
  it('is off unless the host turns it on, also in settings written before it existed', () => {
    expect(defaultSettings().autoAdvance).toBe(false);
    const old: Partial<SessionSettings> = defaultSettings();
    delete old.autoAdvance;
    expect(settingsSchema.parse(old).autoAdvance).toBe(false);
    expect(settingsSchema.safeParse({ ...old, autoAdvance: 'ya' }).success).toBe(false);
  });

  it('is shown to everyone', () => {
    const room = lobby(['A', 'B'], { autoAdvance: true });
    expect(selectView(room, 'b', NOW).settings.autoAdvance).toBe(true);
  });

  it('validates the pause message', () => {
    expect(clientMessages['host:advance'].safeParse({ paused: true }).success).toBe(true);
    expect(clientMessages['host:advance'].safeParse({ paused: false }).success).toBe(true);
    for (const bad of [{}, { paused: 'ya' }, { paused: 1 }, null])
      expect(clientMessages['host:advance'].safeParse(bad).success).toBe(false);
  });
});

describe('the countdown at a round result', () => {
  it('starts when the round ends, only with the setting on', () => {
    expect(auto().advance).toEqual({ at: NOW + AUTO_ADVANCE_MS, refused: null });
    expect(result().advance).toBeNull();
    expect(lobby(['A', 'B'], { autoAdvance: true }).advance).toBeNull();
    expect(playing(['A', 'B'], { settings: { autoAdvance: true } }).advance).toBeNull();
  });

  it('starts whichever way the round ends', () => {
    const state = playing(['A', 'B'], { settings: { autoAdvance: true } });
    const endsAt = state.round!.endsAt!;
    const timedOut = tick(state, endsAt);
    expect(timedOut.phase).toBe('round-result');
    expect(timedOut.advance).toEqual({ at: endsAt + AUTO_ADVANCE_MS, refused: null });
  });

  it('is due at its deadline and not before; a tick alone changes nothing', () => {
    const state = auto();
    const at = NOW + AUTO_ADVANCE_MS;
    expect(advanceDue(state, at - 1)).toBe(false);
    expect(tick(state, at - 1)).toBe(state);
    expect(advanceDue(state, at)).toBe(true);
    expect(advanceDue(state, at + 60_000)).toBe(true);
    // The next round needs a pair the engine cannot draw: the tick leaves the start to its caller.
    expect(tick(state, at)).toBe(state);
  });

  it('is never due with the setting off, or outside a round result', () => {
    expect(advanceDue(result(), NOW + AUTO_ADVANCE_MS)).toBe(false);
    const stale = { ...auto(), phase: 'final' as const };
    expect(advanceDue(stale, NOW + AUTO_ADVANCE_MS)).toBe(false);
    const off = { ...auto(), settings: { ...auto().settings, autoAdvance: false } };
    expect(advanceDue(off, NOW + AUTO_ADVANCE_MS)).toBe(false);
  });

  it('ends when the session moves on, as the host or by itself', () => {
    const state = auto();
    const next = ok(startRound(state, 'a', PAIR_2, NOW + AUTO_ADVANCE_MS, seqRng())).state;
    expect(next).toMatchObject({ phase: 'intro', advance: null });
    expect(next.round!.index).toBe(1);
    expect(ok(finishSession(state, 'a')).state).toMatchObject({ phase: 'final', advance: null });
  });

  it('counts down to the final result after the last round, and Main lagi is never automatic', () => {
    const last = auto({ roundCount: 1 });
    expect(last.advance).toEqual({ at: NOW + AUTO_ADVANCE_MS, refused: null });
    expect(advanceDue(last, NOW + AUTO_ADVANCE_MS)).toBe(true);
    const final = ok(finishSession(last, 'a')).state;
    expect(advanceDue(final, NOW + 10 * AUTO_ADVANCE_MS)).toBe(false);
    expect(tick(final, NOW + 10 * AUTO_ADVANCE_MS).phase).toBe('final');
    expect(ok(playAgain(final, 'a')).state.advance).toBeNull();
  });

  it('is in the view of everyone at the round result, and nowhere else', () => {
    const state = auto();
    for (const viewer of ['a', 'b'])
      expect(selectView(state, viewer, NOW).advance).toEqual({
        at: NOW + AUTO_ADVANCE_MS,
        refused: null,
      });
    expect(selectView(result(), 'a', NOW).advance).toBeNull();
    const next = ok(startRound(state, 'a', PAIR_2, NOW, seqRng())).state;
    expect(selectView(next, 'a', NOW).advance).toBeNull();
  });
});

describe('pausing the countdown', () => {
  it('lets the host pause it, and resume with the full time', () => {
    const paused = ok(pauseAdvance(auto(), 'a', true, NOW + 5_000)).state;
    expect(paused.advance).toEqual({ at: null, refused: null });
    expect(advanceDue(paused, NOW + 10 * AUTO_ADVANCE_MS)).toBe(false);
    const resumed = ok(pauseAdvance(paused, 'a', false, NOW + 90_000)).state;
    expect(resumed.advance).toEqual({ at: NOW + 90_000 + AUTO_ADVANCE_MS, refused: null });
  });

  it('is the host’s alone', () => {
    expect(pauseAdvance(auto(), 'b', true, NOW)).toEqual({ ok: false, reason: 'not-host' });
    const paused = ok(pauseAdvance(auto(), 'a', true, NOW)).state;
    expect(pauseAdvance(paused, 'b', false, NOW)).toEqual({ ok: false, reason: 'not-host' });
  });

  it('is refused where there is no countdown', () => {
    expect(pauseAdvance(result(), 'a', true, NOW)).toEqual({ ok: false, reason: 'wrong-phase' });
    const room = lobby(['A', 'B'], { autoAdvance: true });
    expect(pauseAdvance(room, 'a', true, NOW)).toEqual({ ok: false, reason: 'wrong-phase' });
    const inPlay = playing(['A', 'B'], { settings: { autoAdvance: true } });
    expect(pauseAdvance(inPlay, 'a', false, NOW)).toEqual({ ok: false, reason: 'wrong-phase' });
  });

  it('stops with the reason when the automatic start is refused, and does not come back by itself', () => {
    const refused = refuseAdvance(auto(), 'no-players');
    expect(refused.advance).toEqual({ at: null, refused: 'no-players' });
    expect(advanceDue(refused, NOW + 10 * AUTO_ADVANCE_MS)).toBe(false);
    expect(selectView(refused, 'a', NOW).advance).toEqual({ at: null, refused: 'no-players' });
    expect(restartAdvance(refused, NOW + 1_000)).toBe(refused);
    const resumed = ok(pauseAdvance(refused, 'a', false, NOW + 2_000)).state;
    expect(resumed.advance).toEqual({ at: NOW + 2_000 + AUTO_ADVANCE_MS, refused: null });
  });

  it('has nothing to refuse without a countdown', () => {
    const state = result();
    expect(refuseAdvance(state, 'no-players')).toBe(state);
  });
});

describe('the countdown while the host arranges the next round', () => {
  it('starts when the setting is turned on at a round result', () => {
    const state = result();
    const on = ok(
      updateSettings(state, 'a', { ...state.settings, autoAdvance: true }, seqRng()),
    ).state;
    expect(restartAdvance(on, NOW + 3_000).advance).toEqual({
      at: NOW + 3_000 + AUTO_ADVANCE_MS,
      refused: null,
    });
  });

  it('goes at once when the setting is turned off', () => {
    const state = auto();
    const off = ok(
      updateSettings(state, 'a', { ...state.settings, autoAdvance: false }, seqRng()),
    ).state;
    expect(off.advance).toBeNull();
    expect(advanceDue(off, NOW + AUTO_ADVANCE_MS)).toBe(false);
    expect(restartAdvance(off, NOW).advance).toBeNull();
  });

  it('runs afresh after the host changed something', () => {
    const state = auto();
    const edited = ok(
      updateSettings(state, 'a', { ...state.settings, hints: false }, seqRng()),
    ).state;
    expect(edited.advance).toEqual(state.advance);
    const restarted = restartAdvance(edited, NOW + 15_000);
    expect(restarted.advance).toEqual({ at: NOW + 15_000 + AUTO_ADVANCE_MS, refused: null });
    expect(advanceDue(restarted, NOW + AUTO_ADVANCE_MS)).toBe(false);
  });

  it('stays paused through the host’s changes', () => {
    const paused = ok(pauseAdvance(auto(), 'a', true, NOW)).state;
    expect(restartAdvance(paused, NOW + 1_000)).toBe(paused);
  });

  it('does not exist in the lobby or during a round', () => {
    const room = lobby(['A', 'B'], { autoAdvance: true });
    expect(restartAdvance(room, NOW)).toBe(room);
    const inPlay = playing(['A', 'B'], { settings: { autoAdvance: true } });
    expect(restartAdvance(inPlay, NOW)).toBe(inPlay);
    expect(restartAdvance(result(), NOW).advance).toBeNull();
  });

  it('leaves history and scoring as a manual advance does', () => {
    const manual = result();
    const automatic = auto();
    expect(automatic.history).toEqual(manual.history);
    const next = (state: SessionState) =>
      ok(startRound(state, 'a', PAIR_2, NOW + AUTO_ADVANCE_MS, seqRng())).state;
    expect({ ...next(automatic), settings: null }).toEqual({ ...next(manual), settings: null });
    expect(next(automatic).usedPairs).toHaveLength(2);
  });
});
