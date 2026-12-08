import { describe, expect, it } from 'vitest';
import { defaultRoundConfig, defaultSettings, settingsSchema } from '@wiki-sprint/shared';
import type { SessionSettings, SettingsView, ThemeInfo } from '@wiki-sprint/shared';
import { ArticleError } from '../article/api';
import type { Article } from '../article/api';
import {
  formatTimer,
  previewView,
  sameSettings,
  themeFallbacks,
  timerOptions,
  toSettings,
  validateBan,
  validatePair,
  withMode,
  withPerRound,
  withRound,
  withRoundCount,
} from './settings-draft';

function loaderFor(titles: Record<string, string>) {
  return async (title: string): Promise<Article> => {
    const canonical = titles[title];
    if (canonical === undefined) throw new ArticleError('missing');
    return { title: canonical, displayTitle: canonical, html: '' };
  };
}

describe('settings draft', () => {
  it('timerOptions lists 1:00 to 10:00 in 30-second steps', () => {
    const opts = timerOptions();
    expect([opts.length, opts[0], opts[1], opts.at(-1)]).toEqual([19, 60, 90, 600]);
    expect([60, 150, 600].map(formatTimer)).toEqual(['1:00', '2:30', '10:00']);
  });

  it('withRoundCount pads with defaults and truncates', () => {
    const five = withRoundCount(defaultSettings(), 5);
    expect([five.roundCount, five.rounds.length]).toEqual([5, 5]);
    expect(five.rounds[4]).toEqual({
      difficulty: 'medium',
      timerSec: null,
      pair: null,
      back: 'ikut',
      find: 'boleh',
      banned: [],
    });
    expect(withRoundCount(five, 1).rounds).toHaveLength(1);
    expect(settingsSchema.safeParse(five).success).toBe(true);
  });

  it('withRound edits one round, or all of them when rounds share one configuration', () => {
    const shared = withRound(defaultSettings(), 0, { difficulty: 'hard' });
    expect(shared.rounds.map((r) => r.difficulty)).toEqual(['hard', 'hard', 'hard']);
    const each = withRound({ ...defaultSettings(), perRound: true }, 2, { timerSec: 90 });
    expect(each.rounds.map((r) => r.timerSec)).toEqual([null, null, 90]);
  });

  it('withRound leaves played rounds alone, and moves the shared slot with the unplayed ones', () => {
    const each = { ...defaultSettings(), perRound: true };
    expect(withRound(each, 0, { difficulty: 'hard' }, 1).rounds.map((r) => r.difficulty)).toEqual([
      'medium',
      'medium',
      'medium',
    ]);
    const shared = withRound(defaultSettings(), 2, { difficulty: 'hard' }, 2);
    expect(shared.rounds.map((r) => r.difficulty)).toEqual(['hard', 'medium', 'hard']);
  });

  it('withPerRound only reshapes rounds that are not played yet', () => {
    const rounds = ['easy', 'hard', 'medium'] as const;
    const planned = {
      ...defaultSettings(),
      perRound: true,
      rounds: rounds.map((difficulty) => ({ ...defaultRoundConfig(), difficulty })),
    };
    const shared = withPerRound(planned, false, 1);
    expect(shared.perRound).toBe(false);
    expect(shared.rounds.map((r) => r.difficulty)).toEqual(['hard', 'hard', 'hard']);
    const back = withPerRound(withRound(shared, 1, { timerSec: 90 }, 1), true, 1);
    expect(back.rounds.map((r) => [r.difficulty, r.timerSec])).toEqual([
      ['hard', 90],
      ['hard', 90],
      ['hard', 90],
    ]);
  });

  it('withPerRound starts the per-round plan from the shared configuration', () => {
    const shared = withRound(withRoundCount(defaultSettings(), 4), 0, {
      difficulty: 'easy',
      timerSec: 90,
    });
    const each = withPerRound(shared, true);
    expect(each.perRound).toBe(true);
    expect(each.rounds.map((r) => [r.difficulty, r.timerSec])).toEqual(
      Array.from({ length: 4 }, () => ['easy', 90]),
    );
    expect(withPerRound(each, false).perRound).toBe(false);
  });

  it('toSettings turns the host view back into settings, custom pairs included', () => {
    const view: SettingsView = {
      mode: 'estafet',
      roundCount: 2,
      perRound: true,
      turnSec: 15,
      teamPlay: 'serentak',
      theme: { id: 'bawaan:makanan', name: 'Makanan & Minuman' },
      hints: false,
      capacity: 20,
      autoAdvance: true,
      rounds: [
        {
          difficulty: 'easy',
          timerSec: null,
          effectiveTimerSec: 240,
          pairKind: 'random',
          pair: null,
          back: 'ikut',
          backAllowed: true,
          find: 'boleh',
          bannedCount: 0,
          banned: [],
        },
        {
          difficulty: 'hard',
          timerSec: 90,
          effectiveTimerSec: 90,
          pairKind: 'custom',
          pair: { start: 'Alfa', target: 'Zeta' },
          back: 'tidak',
          backAllowed: false,
          find: 'tidak',
          bannedCount: 1,
          banned: ['Beta'],
        },
      ],
    };
    expect(toSettings(view)).toEqual({
      mode: 'estafet',
      roundCount: 2,
      perRound: true,
      turnSec: 15,
      teamPlay: 'serentak',
      theme: 'bawaan:makanan',
      hints: false,
      capacity: 20,
      autoAdvance: true,
      rounds: [
        { difficulty: 'easy', timerSec: null, pair: null, back: 'ikut', find: 'boleh', banned: [] },
        {
          difficulty: 'hard',
          timerSec: 90,
          pair: { start: 'Alfa', target: 'Zeta' },
          back: 'tidak',
          find: 'tidak',
          banned: ['Beta'],
        },
      ],
    } satisfies SessionSettings);
  });

  it('previewView and toSettings round-trip, and sameSettings tells settings apart', () => {
    const base = withPerRound(defaultSettings(), true);
    const custom = withRound(base, 1, { pair: { start: 'Alfa', target: 'Zeta' }, timerSec: 90 });
    expect(previewView(custom).rounds[1]).toEqual({
      difficulty: 'medium',
      timerSec: 90,
      effectiveTimerSec: 90,
      pairKind: 'custom',
      pair: { start: 'Alfa', target: 'Zeta' },
      back: 'ikut',
      backAllowed: true,
      find: 'boleh',
      bannedCount: 0,
      banned: [],
    });
    expect(previewView(base).rounds[0]?.effectiveTimerSec).toBe(180);
    expect(sameSettings(toSettings(previewView(custom)), custom)).toBe(true);
    expect(sameSettings(custom, base)).toBe(false);
    expect(sameSettings(withRoundCount(base, 2), base)).toBe(false);
  });

  it('validatePair resolves canonical titles and explains rejections', async () => {
    const load = loaderFor({ rendang: 'Rendang', Einstein: 'Albert Einstein' });
    expect(await validatePair('rendang', 'Einstein', load)).toEqual({
      ok: true,
      pair: { start: 'Rendang', target: 'Albert Einstein' },
    });
    expect(await validatePair('rendang', 'Rendang', load)).toEqual({ ok: false, reason: 'same' });
    expect(await validatePair('Xyzzy', 'Einstein', load)).toEqual({
      ok: false,
      reason: 'start-missing',
    });
    expect(await validatePair('rendang', 'Xyzzy', load)).toEqual({
      ok: false,
      reason: 'target-missing',
    });
    expect(
      await validatePair('rendang', 'Einstein', async () => {
        throw new ArticleError('network');
      }),
    ).toEqual({ ok: false, reason: 'unreachable' });
  });

  it('validatePair rejects two titles that redirect to the same article', async () => {
    const load = loaderFor({ 'Beta lama': 'Beta', Beta: 'Beta' });
    expect(await validatePair('Beta lama', 'Beta', load)).toEqual({ ok: false, reason: 'same' });
  });

  it('keeps how the teams play through the view, and only inside Tim Lawan Tim', () => {
    const relay: SessionSettings = {
      ...defaultSettings(),
      mode: 'tim-lawan-tim',
      teamPlay: 'estafet',
    };
    expect(previewView(relay).teamPlay).toBe('estafet');
    expect(previewView(relay).rounds[0]?.effectiveTimerSec).toBe(300);
    expect(previewView({ ...relay, teamPlay: 'serentak' }).rounds[0]?.effectiveTimerSec).toBe(180);
    expect(toSettings(previewView(relay)).teamPlay).toBe('estafet');
    expect(sameSettings(relay, { ...relay, teamPlay: 'serentak' })).toBe(false);
    expect(withMode(relay, 'tim-lawan-tim').teamPlay).toBe('estafet');
    for (const mode of ['balapan', 'tim-lawan-waktu', 'estafet'] as const)
      expect(withMode(relay, mode)).toMatchObject({ mode, teamPlay: 'serentak' });
  });

  describe('theme', () => {
    const MAKANAN: ThemeInfo = {
      id: 'bawaan:makanan',
      name: 'Makanan & Minuman',
      description: 'Masakan dan minuman.',
      articleCount: 44,
      fallbacks: { easy: 'medium', professional: 'hard' },
    };
    const themed: SessionSettings = { ...defaultSettings(), theme: MAKANAN.id };

    it('travels as an id and is shown by the name the list of themes gives it', () => {
      expect(previewView(defaultSettings(), [MAKANAN]).theme).toBeNull();
      expect(previewView(themed, [MAKANAN]).theme).toEqual({
        id: 'bawaan:makanan',
        name: 'Makanan & Minuman',
      });
      expect(previewView(themed).theme).toEqual({ id: MAKANAN.id, name: MAKANAN.id });
      expect(toSettings(previewView(themed, [MAKANAN])).theme).toBe('bawaan:makanan');
      expect(toSettings(previewView(defaultSettings())).theme).toBeNull();
      expect(settingsSchema.safeParse(toSettings(previewView(themed, [MAKANAN]))).success).toBe(
        true,
      );
    });

    it('tells settings apart by theme and survives every other edit', () => {
      expect(sameSettings(themed, defaultSettings())).toBe(false);
      expect(sameSettings(themed, { ...themed })).toBe(true);
      expect(withMode(themed, 'estafet').theme).toBe(MAKANAN.id);
      expect(withRoundCount(themed, 5).theme).toBe(MAKANAN.id);
      expect(withPerRound(themed, true).theme).toBe(MAKANAN.id);
      expect(withRound(themed, 0, { difficulty: 'hard' }).theme).toBe(MAKANAN.id);
    });

    it('lists the fallbacks of the difficulties the rounds still to play draw at', () => {
      const view = (s: SessionSettings) => previewView(s, [MAKANAN]);
      expect(themeFallbacks(view(themed), MAKANAN)).toEqual([]);
      const easy = withRound(themed, 0, { difficulty: 'easy' });
      expect(themeFallbacks(view(easy), MAKANAN)).toEqual([{ wanted: 'easy', used: 'medium' }]);
      const each = withRound(
        withRound(withPerRound(easy, true), 1, { difficulty: 'professional' }),
        2,
        { pair: { start: 'Alfa', target: 'Zeta' } },
      );
      expect(themeFallbacks(view(each), MAKANAN)).toEqual([
        { wanted: 'easy', used: 'medium' },
        { wanted: 'professional', used: 'hard' },
      ]);
      // The first round was played, and the third has a pair picked by hand: neither draws.
      expect(themeFallbacks(view(each), MAKANAN, 1)).toEqual([
        { wanted: 'professional', used: 'hard' },
      ]);
      const picked = withRound(each, 1, { pair: { start: 'Alfa', target: 'Zeta' } });
      expect(themeFallbacks(view(picked), MAKANAN, 1)).toEqual([]);
    });
  });
});

describe('the Back rule and the banned articles in a draft', () => {
  const NAMESPACES = ['Kategori', 'Berkas'];

  it('previews what the Back rule comes to at the difficulty of the round', () => {
    const pro = withRound(defaultSettings(), 0, { difficulty: 'professional' });
    expect(previewView(pro).rounds[0]).toMatchObject({ back: 'ikut', backAllowed: false });
    const open = withRound(pro, 0, { back: 'boleh', banned: ['Beta'] });
    expect(previewView(open).rounds[0]).toMatchObject({
      back: 'boleh',
      backAllowed: true,
      bannedCount: 1,
      banned: ['Beta'],
    });
    expect(toSettings(previewView(open)).rounds[0]).toMatchObject({
      back: 'boleh',
      banned: ['Beta'],
    });
  });

  it('tells settings apart by the Back rule and by the banned articles', () => {
    const base = defaultSettings();
    expect(sameSettings(withRound(base, 0, { back: 'tidak' }), base)).toBe(false);
    expect(sameSettings(withRound(base, 0, { banned: ['Beta'] }), base)).toBe(false);
    const banned = withRound(base, 0, { banned: ['Beta', 'Gama'] });
    expect(sameSettings(banned, withRound(base, 0, { banned: ['Beta', 'Delta'] }))).toBe(false);
    expect(sameSettings(banned, withRound(base, 0, { banned: ['Beta', 'Gama'] }))).toBe(true);
  });

  it('carries both to every round when the rounds are split, and back from the next round', () => {
    const shared = withRound(defaultSettings(), 0, { back: 'tidak', banned: ['Beta'] });
    const each = withPerRound(shared, true);
    expect(each.rounds.map((r) => [r.back, r.banned])).toEqual([
      ['tidak', ['Beta']],
      ['tidak', ['Beta']],
      ['tidak', ['Beta']],
    ]);
    const edited = withRound(each, 1, { back: 'boleh', banned: [] }, 1);
    expect(withPerRound(edited, false, 1).rounds.map((r) => [r.back, r.banned])).toEqual([
      ['boleh', []],
      ['boleh', []],
      ['boleh', []],
    ]);
  });

  it('never carries a ban onto the start or target of a pair a round keeps', () => {
    const pair = { start: 'Alfa', target: 'Zeta' };
    const each = withRound(withPerRound(defaultSettings(), true), 1, { pair });
    const shared = withRound(withPerRound(each, false), 0, { banned: ['Zeta', 'Beta'] });
    expect(withPerRound(shared, true).rounds.map((r) => r.banned)).toEqual([
      ['Zeta', 'Beta'],
      ['Beta'],
      ['Zeta', 'Beta'],
    ]);
  });

  it('validateBan takes the canonical title of an article', async () => {
    const load = loaderFor({ 'jawa barat': 'Jawa Barat', Jabar: 'Jawa Barat' });
    const round = { banned: ['Beta'], pair: null };
    expect(await validateBan('jawa barat', round, NAMESPACES, load)).toEqual({
      ok: true,
      title: 'Jawa Barat',
    });
    expect(await validateBan('Jabar', round, NAMESPACES, load)).toEqual({
      ok: true,
      title: 'Jawa Barat',
    });
  });

  it('validateBan explains each refusal', async () => {
    const load = loaderFor({
      Beta: 'Beta',
      'Beta lama': 'Beta',
      Gama: 'Gama',
      Awal: 'Alfa',
      Zeta: 'Zeta',
      Pintas: 'Kategori:Huruf',
    });
    const pair = { start: 'Alfa', target: 'Zeta' };
    const check = (typed: string, banned: string[], picked: typeof pair | null = null) =>
      validateBan(typed, { banned, pair: picked }, NAMESPACES, load);
    const refused = (reason: string) => ({ ok: false, reason });
    expect(await check('Gama', ['A', 'B', 'C'])).toEqual(refused('full'));
    expect(await check('Beta', ['Beta'])).toEqual(refused('duplicate'));
    expect(await check('Beta lama', ['Beta'])).toEqual(refused('duplicate'));
    expect(await check('Xyzzy', [])).toEqual(refused('missing'));
    expect(await check('Kategori:Huruf', [])).toEqual(refused('not-article'));
    expect(await check('Pintas', [])).toEqual(refused('not-article'));
    expect(await check('Zeta', [], pair)).toEqual(refused('endpoint'));
    expect(await check('Awal', [], pair)).toEqual(refused('endpoint'));
    expect(await check('Zeta', [])).toEqual({ ok: true, title: 'Zeta' });
    expect(
      await validateBan('Gama', { banned: [], pair: null }, NAMESPACES, async () => {
        throw new ArticleError('network');
      }),
    ).toEqual(refused('unreachable'));
  });
});
