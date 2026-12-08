import { describe, expect, it } from 'vitest';
import { MAX_STEPS_PER_ROUND, defaultSettings } from '../engine/defaults';
import type { RoundConfig } from '../engine/types';
import {
  JOURNEY_POSITIONS_MAX,
  SCROLL_BLOCK_MAX,
  clientMessages,
  codeSchema,
  journeySchema,
  moveSchema,
  nameSchema,
  scrollSchema,
  settingsSchema,
  titleSchema,
} from './messages';

describe('message schemas', () => {
  it('nameSchema trims, counts characters and rejects empties', () => {
    expect(nameSchema.parse('  Rani  ')).toBe('Rani');
    expect(nameSchema.parse('<b>Rani</b>')).toBe('<b>Rani</b>');
    expect(nameSchema.safeParse('😀'.repeat(16)).success).toBe(true);
    for (const bad of ['', '   ', 'x'.repeat(17), 'a\u0000b'])
      expect(nameSchema.safeParse(bad).success).toBe(false);
  });

  it('refuses titles and names that are not well-formed Unicode', () => {
    for (const bad of ['A\uD800', '\uDC00b', 'x\uD83D'])
      for (const schema of [titleSchema, nameSchema])
        expect(schema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(titleSchema.safeParse('Gajah 🐘').success).toBe(true);
  });

  it('refuses a title that normalises to nothing, in moves, suggestions and pairs', () => {
    for (const bad of ['#x', '_', ' # ', '__#Sejarah'])
      expect(titleSchema.safeParse(bad).success, bad).toBe(false);
    expect(titleSchema.safeParse('C#').success).toBe(true);
    const at = { round: 0, step: 0 };
    expect(moveSchema.safeParse({ via: 'link', toTitle: '#b', ...at }).success).toBe(false);
    expect(clientMessages['relay:suggest'].safeParse({ title: '#b' }).success).toBe(false);
    const base = defaultSettings();
    const custom = {
      ...base,
      perRound: true,
      rounds: [
        { ...base.rounds[0]!, pair: { start: 'Alfa', target: '#b' } },
        ...base.rounds.slice(1),
      ],
    };
    expect(settingsSchema.safeParse(custom).success).toBe(false);
  });

  it('refuses names with format characters or nothing visible', () => {
    for (const bad of ['\u200Bx', 'Ra\u202Eni', '\u200B', '\u0301', 'a\u00ADb', '\u3000'])
      expect(nameSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    for (const good of ['Rani', 'Bimo 2', '😀', 'Zoë', 'Café\u0301'])
      expect(nameSchema.safeParse(good).success, good).toBe(true);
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

  it('settingsSchema takes how the teams play, and defaults it when the field is missing', () => {
    const base = defaultSettings();
    for (const teamPlay of ['serentak', 'estafet'])
      expect(settingsSchema.parse({ ...base, mode: 'tim-lawan-tim', teamPlay }).teamPlay).toBe(
        teamPlay,
      );
    for (const bad of ['relay', '', null, 1, true])
      expect(settingsSchema.safeParse({ ...base, teamPlay: bad }).success, String(bad)).toBe(false);
    const older: Record<string, unknown> = { ...base };
    delete older.teamPlay;
    expect(settingsSchema.parse(older)).toEqual(base);
    expect(clientMessages['host:settings'].parse({ settings: older }).settings.teamPlay).toBe(
      'serentak',
    );
  });

  it('settingsSchema takes the four room sizes, and 8 for settings written before them', () => {
    const base = defaultSettings();
    for (const capacity of [8, 20, 50, 100])
      expect(settingsSchema.parse({ ...base, capacity }).capacity).toBe(capacity);
    const older: Partial<typeof base> = { ...base };
    delete older.capacity;
    expect(clientMessages['host:settings'].parse({ settings: older }).settings.capacity).toBe(8);
    for (const bad of [0, 9, 21, 101, 1000, -8, 8.5, '8', null])
      expect(settingsSchema.safeParse({ ...base, capacity: bad }).success, String(bad)).toBe(false);
  });

  it('watch:follow names one player, or nobody', () => {
    const follow = clientMessages['watch:follow'];
    expect(follow.safeParse({ playerId: 'p1' }).success).toBe(true);
    expect(follow.safeParse({ playerId: null }).success).toBe(true);
    for (const bad of [{}, { playerId: '' }, { playerId: 7 }, { playerId: 'x'.repeat(65) }])
      expect(follow.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it('settingsSchema allows hints unless told otherwise, also for settings written before them', () => {
    const base = defaultSettings();
    expect(settingsSchema.parse(base).hints).toBe(true);
    expect(settingsSchema.parse({ ...base, hints: false }).hints).toBe(false);
    const older: Record<string, unknown> = { ...base };
    delete older.hints;
    expect(clientMessages['host:settings'].parse({ settings: older }).settings.hints).toBe(true);
    for (const bad of ['ya', 1, null])
      expect(settingsSchema.safeParse({ ...base, hints: bad }).success, String(bad)).toBe(false);
  });

  it('hint:request names the round and the step, like a move', () => {
    const schema = clientMessages['hint:request'];
    expect(schema.parse({ round: 2, step: 5 })).toEqual({ round: 2, step: 5 });
    expect(schema.parse({ round: 0, step: 0, title: 'Gama' })).toEqual({ round: 0, step: 0 });
    for (const bad of [
      {},
      { round: 0 },
      { step: 0 },
      { round: -1, step: 0 },
      { round: 0, step: 1.5 },
    ])
      expect(schema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it('settingsSchema takes a theme id or null, and means Campuran when the field is missing', () => {
    const base = defaultSettings();
    expect(settingsSchema.parse(base).theme).toBeNull();
    expect(settingsSchema.parse({ ...base, theme: 'bawaan:makanan' }).theme).toBe('bawaan:makanan');
    expect(settingsSchema.safeParse({ ...base, theme: 'x'.repeat(64) }).success).toBe(true);
    for (const bad of ['', 'x'.repeat(65), 7, true, ['bawaan:makanan'], { id: 'bawaan:makanan' }])
      expect(settingsSchema.safeParse({ ...base, theme: bad }).success, String(bad)).toBe(false);
    const older: Record<string, unknown> = { ...base };
    delete older.theme;
    expect(settingsSchema.parse(older)).toEqual(base);
    expect(clientMessages['host:settings'].parse({ settings: older }).settings.theme).toBeNull();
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
      'hint:request',
      'host:advance',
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
      'replay:journey',
      'room:create',
      'room:join',
      'room:resume',
      'team:set',
      'watch:follow',
    ]);
  });
});

describe('scrollSchema', () => {
  it('accepts a reading position within its bounds', () => {
    for (const good of [
      { step: 0, block: 0, offset: 0 },
      { step: MAX_STEPS_PER_ROUND, block: SCROLL_BLOCK_MAX, offset: 1 },
      { step: 3, block: 12, offset: 0.375 },
    ])
      expect(scrollSchema.safeParse(good).success, JSON.stringify(good)).toBe(true);
  });

  it('refuses values out of range, of the wrong type, or missing', () => {
    const base = { step: 1, block: 2, offset: 0.5 };
    for (const bad of [
      { ...base, step: -1 },
      { ...base, step: MAX_STEPS_PER_ROUND + 1 },
      { ...base, step: 1.5 },
      { ...base, step: '1' },
      { ...base, block: -1 },
      { ...base, block: SCROLL_BLOCK_MAX + 1 },
      { ...base, block: 0.5 },
      { ...base, offset: -0.01 },
      { ...base, offset: 1.01 },
      { ...base, offset: Number.NaN },
      { ...base, offset: Number.POSITIVE_INFINITY },
      { ...base, offset: null },
      { step: 1, block: 2 },
      null,
      'scroll',
    ])
      expect(scrollSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it('drops anything else a client adds, such as a player id', () => {
    expect(scrollSchema.parse({ step: 1, block: 2, offset: 0.5, playerId: 'x' })).toEqual({
      step: 1,
      block: 2,
      offset: 0.5,
    });
  });
});

describe('replay:journey', () => {
  const request = clientMessages['replay:journey'];

  it('names one player and nothing else', () => {
    expect(request.parse({ playerId: 'p1', code: 'ZZZZ' })).toEqual({ playerId: 'p1' });
  });

  it('refuses a request without a usable player id', () => {
    for (const bad of [{}, { playerId: '' }, { playerId: 'x'.repeat(65) }, { playerId: 7 }, null])
      expect(request.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

describe('journeySchema', () => {
  const position = { step: 0, atMs: 250, block: 2, offset: 0.5 };
  const journey = {
    steps: [
      { title: 'Alfa', atMs: 0 },
      { title: 'Beta', atMs: 4_000 },
      { title: 'Alfa', atMs: 6_500, back: true },
    ],
    positions: [position],
  };

  it('accepts the steps of a round with the positions read on them', () => {
    expect(journeySchema.parse(journey)).toEqual(journey);
    expect(
      journeySchema.safeParse({ steps: [{ title: 'Alfa', atMs: 0 }], positions: [] }).success,
    ).toBe(true);
  });

  it('refuses a journey without its start article, or with a malformed step or position', () => {
    for (const bad of [
      { ...journey, steps: [] },
      { ...journey, steps: [{ title: '', atMs: 0 }] },
      { ...journey, steps: [{ title: 'Alfa', atMs: -1 }] },
      { ...journey, steps: [{ title: 'Alfa', atMs: 0, back: false }] },
      { ...journey, positions: [{ ...position, atMs: 0.5 }] },
      { ...journey, positions: [{ ...position, offset: 2 }] },
      { ...journey, positions: [{ step: 0, block: 2, offset: 0.5 }] },
      { steps: journey.steps },
    ])
      expect(journeySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it('holds no more than a round can have: its steps and the capped positions', () => {
    const steps = (count: number) => Array.from({ length: count }, () => journey.steps[0]!);
    const positions = (count: number) => Array.from({ length: count }, () => position);
    expect(
      journeySchema.safeParse({
        steps: steps(MAX_STEPS_PER_ROUND + 1),
        positions: positions(JOURNEY_POSITIONS_MAX),
      }).success,
    ).toBe(true);
    expect(
      journeySchema.safeParse({ ...journey, steps: steps(MAX_STEPS_PER_ROUND + 2) }).success,
    ).toBe(false);
    expect(
      journeySchema.safeParse({ ...journey, positions: positions(JOURNEY_POSITIONS_MAX + 1) })
        .success,
    ).toBe(false);
  });
});

describe('the Back rule and the banned articles of a round', () => {
  const withRound = (round: object) => {
    const base = defaultSettings();
    return { ...base, rounds: [{ ...base.rounds[0]!, ...round }, ...base.rounds.slice(1)] };
  };
  const banned = (titles: unknown) => settingsSchema.safeParse(withRound({ banned: titles }));

  it('takes the three Back rules and nothing else', () => {
    for (const back of ['ikut', 'boleh', 'tidak'])
      expect(settingsSchema.safeParse(withRound({ back })).success, back).toBe(true);
    for (const back of ['', 'ya', true, null])
      expect(settingsSchema.safeParse(withRound({ back })).success, String(back)).toBe(false);
  });

  it('takes at most three banned titles', () => {
    expect(banned([]).success).toBe(true);
    expect(banned(['Alfa', 'Beta', 'Gama']).success).toBe(true);
    expect(banned(['Alfa', 'Beta', 'Gama', 'Delta']).success).toBe(false);
    expect(banned('Alfa').success).toBe(false);
  });

  it('keeps banned titles in the normalised form', () => {
    const parsed = banned([' jawa_barat ', 'Gama#Sejarah']);
    expect(parsed.success && parsed.data.rounds[0]!.banned).toEqual(['Jawa barat', 'Gama']);
  });

  it('refuses a banned title that is not a title, and one banned twice', () => {
    for (const bad of [[''], ['#x'], ['A\uD800'], ['x'.repeat(256)], [7], [null]])
      expect(banned(bad).success, JSON.stringify(bad)).toBe(false);
    expect(banned(['Beta', 'Beta']).success).toBe(false);
    expect(banned(['Beta', 'beta_']).success).toBe(false);
  });

  it('reads a round without either field as the defaults', () => {
    const { difficulty, timerSec, pair } = defaultSettings().rounds[0]!;
    const old = { difficulty, timerSec, pair };
    const parsed = settingsSchema.parse({ ...defaultSettings(), rounds: [old, old, old] });
    expect(parsed.rounds[0]).toMatchObject({ back: 'ikut', banned: [] });
  });
});
