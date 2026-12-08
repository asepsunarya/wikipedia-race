import { describe, expect, it } from 'vitest';
import { clientMessages, settingsSchema } from '../protocol/messages';
import { defaultRoundConfig, defaultSettings, effectiveRoundConfig } from './defaults';
import { updateSettings } from './session';
import { T0, lobby, ok, playing, seqRng } from './testkit';
import { selectView } from './view';
import type { RoundConfig, SessionSettings } from './types';

function rounds(...configs: Partial<RoundConfig>[]): Partial<SessionSettings> {
  return {
    roundCount: configs.length,
    rounds: configs.map((config) => ({ ...defaultRoundConfig(), ...config })),
  };
}

describe('the find rule of a round', () => {
  it('allows finding in the page unless the host says otherwise', () => {
    expect(defaultRoundConfig().find).toBe('boleh');
    expect(defaultSettings().rounds.map((round) => round.find)).toEqual([
      'boleh',
      'boleh',
      'boleh',
    ]);
    expect(effectiveRoundConfig(defaultSettings(), 0).findAllowed).toBe(true);
  });

  it('is one rule for every round, or one per round', () => {
    const shared = { ...defaultSettings(), ...rounds({ find: 'tidak' }, {}, {}) };
    expect([0, 1, 2].map((i) => effectiveRoundConfig(shared, i).findAllowed)).toEqual([
      false,
      false,
      false,
    ]);
    const each = { ...shared, perRound: true, ...rounds({}, { find: 'tidak' }, {}) };
    expect([0, 1, 2].map((i) => effectiveRoundConfig(each, i).findAllowed)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('reads settings written before the rule existed as allowing it', () => {
    const { difficulty, timerSec, pair, back, banned } = defaultRoundConfig();
    const old = { difficulty, timerSec, pair, back, banned };
    const parsed = settingsSchema.parse({ ...defaultSettings(), rounds: [old, old, old] });
    expect(parsed.rounds.map((round) => round.find)).toEqual(['boleh', 'boleh', 'boleh']);
  });

  it('accepts the two choices and refuses anything else', () => {
    const withFind = (find: unknown) =>
      settingsSchema.safeParse({
        ...defaultSettings(),
        rounds: [0, 1, 2].map(() => ({ ...defaultRoundConfig(), find })),
      }).success;
    expect(withFind('boleh')).toBe(true);
    expect(withFind('tidak')).toBe(true);
    for (const bad of ['ikut', '', true, null, 1]) expect(withFind(bad), String(bad)).toBe(false);
    expect(
      clientMessages['host:settings'].safeParse({
        settings: { ...defaultSettings(), ...rounds({ find: 'tidak' }, {}, {}) },
      }).success,
    ).toBe(true);
  });

  it('is kept by the session and shown to host and guest alike', () => {
    const room = lobby(['A', 'B']);
    const settings = { ...room.settings, ...rounds({ find: 'tidak' }, {}, {}) };
    const state = ok(updateSettings(room, 'a', settings, seqRng())).state;
    expect(state.settings.rounds[0]!.find).toBe('tidak');
    for (const viewer of ['a', 'b'])
      expect(selectView(state, viewer, T0).settings.rounds[0]!.find).toBe('tidak');
  });

  it('goes with the round into the view of everyone in it', () => {
    const forbidding = playing(['A', 'B'], { settings: rounds({ find: 'tidak' }) });
    expect(forbidding.round!.findAllowed).toBe(false);
    for (const viewer of ['a', 'b'])
      expect(selectView(forbidding, viewer, T0).round!.findAllowed).toBe(false);
    const allowing = playing(['A', 'B'], { settings: rounds({}) });
    expect(selectView(allowing, 'b', T0).round!.findAllowed).toBe(true);
  });

  it('takes the rule of the round being started when rounds differ', () => {
    const settings = { perRound: true, ...rounds({}, { find: 'tidak' }) };
    const first = playing(['A', 'B'], { settings });
    expect(first.round!.findAllowed).toBe(true);
  });
});
