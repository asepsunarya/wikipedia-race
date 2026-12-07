import { describe, expect, it } from 'vitest';
import { defaultSettings } from './defaults';
import { endRoundNow, playAgain, finishSession } from './round';
import { updateSettings } from './session';
import { NOW, lobby, ok, playing, seqRng } from './testkit';
import { nearestDifficulty } from './themes';
import type { Theme, ThemeLookup } from './themes';
import type { Difficulty } from './types';
import { selectView } from './view';

const MAKANAN: Theme = {
  id: 'bawaan:makanan',
  name: 'Makanan & Minuman',
  description: 'Masakan dan minuman.',
  articles: ['Rendang', 'Sate', 'Teh'],
};
const find: ThemeLookup = (id) => (id === MAKANAN.id ? MAKANAN : undefined);
const themed = { ...defaultSettings(), theme: MAKANAN.id };

describe('nearestDifficulty', () => {
  const having =
    (...list: Difficulty[]) =>
    (difficulty: Difficulty) =>
      list.includes(difficulty);

  it('keeps the difficulty asked for when it has pairs', () => {
    expect(nearestDifficulty('hard', having('easy', 'hard'))).toBe('hard');
  });

  it('takes the nearest one that has pairs, the easier on a tie', () => {
    expect(nearestDifficulty('easy', having('hard', 'professional'))).toBe('hard');
    expect(nearestDifficulty('medium', having('easy', 'hard'))).toBe('easy');
    expect(nearestDifficulty('hard', having('medium', 'professional'))).toBe('medium');
    expect(nearestDifficulty('professional', having('easy', 'hard'))).toBe('hard');
    expect(nearestDifficulty('professional', having('easy'))).toBe('easy');
  });

  it('has nothing to give when no difficulty has pairs', () => {
    expect(nearestDifficulty('medium', having())).toBeNull();
  });
});

describe('theme setting', () => {
  it('is Campuran by default, and the view says so', () => {
    const s = lobby(['A', 'B']);
    expect(s.settings.theme).toBeNull();
    expect(selectView(s, 'b', NOW).settings.theme).toBeNull();
  });

  it('stores the id of a known theme and shows its name to host and guest alike', () => {
    const s = ok(updateSettings(lobby(['A', 'B']), 'a', themed, seqRng(), find)).state;
    expect(s.settings.theme).toBe('bawaan:makanan');
    for (const viewer of ['a', 'b'])
      expect(selectView(s, viewer, NOW).settings.theme).toEqual({
        id: 'bawaan:makanan',
        name: 'Makanan & Minuman',
      });
  });

  it('refuses a theme the lookup does not know, and any theme when there is no lookup', () => {
    const s = lobby(['A', 'B']);
    const unknown = { ...themed, theme: 'bawaan:tidak-ada' };
    expect(updateSettings(s, 'a', unknown, seqRng(), find)).toEqual({
      ok: false,
      reason: 'invalid-settings',
    });
    expect(updateSettings(s, 'a', themed, seqRng())).toEqual({
      ok: false,
      reason: 'invalid-settings',
    });
    expect(updateSettings(s, 'b', themed, seqRng(), find)).toEqual({
      ok: false,
      reason: 'not-host',
    });
  });

  it('goes back to Campuran, dropping the name', () => {
    const set = ok(updateSettings(lobby(['A', 'B']), 'a', themed, seqRng(), find)).state;
    const cleared = ok(updateSettings(set, 'a', defaultSettings(), seqRng(), find)).state;
    expect(cleared.themeName).toBeNull();
    expect(selectView(cleared, 'b', NOW).settings.theme).toBeNull();
  });

  it('may change between rounds, like the difficulty, but not while a round runs', () => {
    const running = playing(['A', 'B']);
    expect(updateSettings(running, 'a', themed, seqRng(), find)).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    const between = ok(endRoundNow(running, 'a', NOW)).state;
    const changed = ok(updateSettings(between, 'a', themed, seqRng(), find)).state;
    expect(selectView(changed, 'b', NOW).settings.theme?.name).toBe('Makanan & Minuman');
  });

  it('is kept, name included, when the session is played again', () => {
    const set = ok(updateSettings(lobby(['A', 'B']), 'a', themed, seqRng(), find)).state;
    const final = ok(finishSession({ ...set, phase: 'round-result' }, 'a')).state;
    const again = ok(playAgain(final, 'a')).state;
    expect(selectView(again, 'b', NOW).settings.theme).toEqual({
      id: 'bawaan:makanan',
      name: 'Makanan & Minuman',
    });
  });
});
