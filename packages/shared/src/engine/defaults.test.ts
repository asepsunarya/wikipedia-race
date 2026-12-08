import { describe, expect, it } from 'vitest';
import { defaultSettings, defaultTimerSec, effectiveRoundConfig, pairKey } from './defaults';
import type { SessionSettings } from './types';

describe('defaults', () => {
  it.each([
    ['balapan', 'easy', 120],
    ['tim-lawan-waktu', 'medium', 180],
    ['tim-lawan-tim', 'hard', 240],
    ['balapan', 'professional', 300],
    ['estafet', 'easy', 240],
    ['estafet', 'medium', 300],
    ['estafet', 'hard', 360],
    ['estafet', 'professional', 420],
  ] as const)('defaultTimerSec(%s, %s) = %d', (m, d, sec) =>
    expect(defaultTimerSec(m, d)).toBe(sec),
  );

  it('defaultSettings matches the spec table', () => {
    const round = {
      difficulty: 'medium',
      timerSec: null,
      pair: null,
      back: 'ikut',
      find: 'boleh',
      banned: [],
    };
    expect(defaultSettings()).toEqual({
      mode: 'balapan',
      roundCount: 3,
      perRound: false,
      rounds: [round, round, round],
      turnSec: 20,
      teamPlay: 'serentak',
      theme: null,
      hints: true,
      capacity: 8,
      autoAdvance: false,
    });
  });

  it('effectiveRoundConfig: one config for all rounds unless perRound', () => {
    const pair = { start: 'Alfa', target: 'Zeta' };
    const s = {
      ...defaultSettings(),
      rounds: [
        { difficulty: 'easy', timerSec: 90, pair, back: 'ikut', find: 'boleh', banned: [] },
        { difficulty: 'hard', timerSec: null, pair: null, back: 'ikut', find: 'boleh', banned: [] },
        { difficulty: 'hard', timerSec: null, pair: null, back: 'ikut', find: 'boleh', banned: [] },
      ],
    } as SessionSettings;
    expect(effectiveRoundConfig(s, 1)).toEqual({
      difficulty: 'easy',
      timerSec: 90,
      pair: null,
      backAllowed: true,
      findAllowed: true,
      banned: [],
    });
    expect(effectiveRoundConfig({ ...s, perRound: true }, 0)).toEqual({
      difficulty: 'easy',
      timerSec: 90,
      pair,
      backAllowed: true,
      findAllowed: true,
      banned: [],
    });
    expect(effectiveRoundConfig({ ...s, perRound: true }, 1)).toEqual({
      difficulty: 'hard',
      timerSec: 240,
      pair: null,
      backAllowed: true,
      findAllowed: true,
      banned: [],
    });
    expect(effectiveRoundConfig({ ...s, perRound: true, mode: 'estafet' }, 1).timerSec).toBe(360);
  });

  it('pairKey normalises both titles', () => {
    expect(pairKey({ start: 'alfa_beta', target: 'zeta' })).toBe('Alfa beta→Zeta');
  });
});
