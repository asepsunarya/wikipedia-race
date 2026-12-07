import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../engine/defaults';
import type { RoundConfig } from '../engine/types';
import { clientMessages, codeSchema, moveSchema, nameSchema, settingsSchema } from './messages';

describe('message schemas', () => {
  it('nameSchema trims, counts characters and rejects empties', () => {
    expect(nameSchema.parse('  Rani  ')).toBe('Rani');
    expect(nameSchema.parse('<b>Rani</b>')).toBe('<b>Rani</b>');
    expect(nameSchema.safeParse('😀'.repeat(16)).success).toBe(true);
    for (const bad of ['', '   ', 'x'.repeat(17), 'a\u0000b'])
      expect(nameSchema.safeParse(bad).success).toBe(false);
  });

  it('codeSchema upper-cases and checks the alphabet', () => {
    expect(codeSchema.parse(' k7qm ')).toBe('K7QM');
    for (const bad of ['K7Q', 'K7QMM', 'K7QO', 'K7Q1'])
      expect(codeSchema.safeParse(bad).success).toBe(false);
  });

  it('settingsSchema enforces the settings table', () => {
    const base = defaultSettings();
    const withRound = (r: Partial<RoundConfig>) => ({
      ...base,
      rounds: [{ ...base.rounds[0], ...r }, base.rounds[1], base.rounds[2]],
    });
    expect(settingsSchema.safeParse(base).success).toBe(true);
    for (const t of [60, 90, 600])
      expect(settingsSchema.safeParse(withRound({ timerSec: t })).success).toBe(true);
    for (const t of [30, 75, 630])
      expect(settingsSchema.safeParse(withRound({ timerSec: t })).success).toBe(false);
    expect(settingsSchema.safeParse({ ...base, roundCount: 11 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...base, roundCount: 2 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...base, turnSec: 25 }).success).toBe(false);
    expect(
      settingsSchema.safeParse(withRound({ pair: { start: 'Nasi_goreng', target: 'nasi goreng' } }))
        .success,
    ).toBe(false);
    expect(
      settingsSchema.safeParse(withRound({ pair: { start: 'Rendang', target: 'Albert Einstein' } }))
        .success,
    ).toBe(true);
  });

  it('moveSchema accepts a link with a title or a bare back, with round and step', () => {
    const at = { round: 0, step: 3 };
    expect(moveSchema.safeParse({ via: 'back', ...at }).success).toBe(true);
    expect(moveSchema.safeParse({ via: 'link', toTitle: 'Beta', ...at }).success).toBe(true);
    for (const bad of [
      { via: 'link', toTitle: '', ...at },
      { via: 'link', toTitle: 'x'.repeat(256), ...at },
      { via: 'jump', ...at },
      { via: 'back' },
      { via: 'link', toTitle: 'Beta', round: 0 },
      { via: 'back', round: -1, step: 0 },
      { via: 'back', round: 0, step: 1.5 },
    ])
      expect(moveSchema.safeParse(bad).success).toBe(false);
  });

  it('lists every client message', () => {
    expect(Object.keys(clientMessages).sort()).toEqual([
      'host:again',
      'host:endRound',
      'host:finish',
      'host:next',
      'host:presenter',
      'host:settings',
      'host:start',
      'move',
      'player:watch',
      'relay:suggest',
      'room:create',
      'room:join',
      'room:resume',
      'team:set',
    ]);
  });
});
