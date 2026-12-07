import { describe, expect, it } from 'vitest';
import { settingsSchema } from '../protocol/messages';
import {
  INTRO_MS,
  backAllowedBy,
  defaultRoundConfig,
  defaultSettings,
  effectiveRoundConfig,
} from './defaults';
import { suggest } from './relay';
import { applyMove, endRoundNow, startRound, tick } from './round';
import { updateSettings } from './session';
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
} from './testkit';
import { selectView } from './view';
import type {
  BackRule,
  Difficulty,
  Mode,
  RoundConfig,
  SessionSettings,
  SessionState,
} from './types';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'professional'];

function oneRound(config: Partial<RoundConfig>, rest: Partial<SessionSettings> = {}) {
  return { roundCount: 1, rounds: [{ ...defaultRoundConfig(), ...config }], ...rest };
}

function holder(state: SessionState): string {
  const relay = state.round!.relay!;
  return relay.turnOrder[relay.turnIndex]!;
}

describe('the Back setting of a round', () => {
  it('follows the difficulty by default and overrides it either way', () => {
    const allowed = (back: BackRule) =>
      DIFFICULTIES.map((difficulty) => backAllowedBy({ difficulty, back }));
    expect(allowed('ikut')).toEqual([true, true, true, false]);
    expect(allowed('boleh')).toEqual([true, true, true, true]);
    expect(allowed('tidak')).toEqual([false, false, false, false]);
  });

  it('decides a Back move in Balapan at every difficulty', () => {
    for (const difficulty of DIFFICULTIES)
      for (const back of ['ikut', 'boleh', 'tidak'] as const) {
        const s = link(
          playing(['A', 'B'], { settings: oneRound({ difficulty, back }) }),
          'a',
          'Beta',
        );
        const expected = back === 'ikut' ? difficulty !== 'professional' : back === 'boleh';
        expect(s.round!.backAllowed, `${difficulty} ${back}`).toBe(expected);
        expect(selectView(s, 'b', NOW).round!.backAllowed).toBe(expected);
        const result = applyMove(s, 'a', { via: 'back' }, NOW);
        if (expected)
          expect(ok(result).state.round!.travelers['a']!.route).toEqual(['Alfa', 'Beta', 'Alfa']);
        else expect(result).toEqual({ ok: false, reason: 'back-disabled' });
      }
  });

  it('overrides the difficulty in Estafet, and keeps Back with the holder of the turn', () => {
    const relay = (config: Partial<RoundConfig>) =>
      playing(['A', 'B'], { settings: oneRound(config, { mode: 'estafet' }) });
    let open = relay({ difficulty: 'professional', back: 'boleh' });
    open = ok(applyMove(open, holder(open), { via: 'link', toTitle: 'Beta' }, NOW)).state;
    const waiting = open.round!.relay!.turnOrder.find((id) => id !== holder(open))!;
    expect(applyMove(open, waiting, { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'not-your-turn',
    });
    expect(
      ok(applyMove(open, holder(open), { via: 'back' }, NOW)).state.round!.relay!.traveler.route,
    ).toEqual(['Alfa', 'Beta', 'Alfa']);
    let shut = relay({ difficulty: 'easy', back: 'tidak' });
    shut = ok(applyMove(shut, holder(shut), { via: 'link', toTitle: 'Beta' }, NOW)).state;
    expect(applyMove(shut, holder(shut), { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'back-disabled',
    });
  });

  it('overrides the difficulty in the team relay, for the holder of each team', () => {
    const teams = { a: 'a', b: 'a', c: 'b' } as const;
    const relay = (config: Partial<RoundConfig>) =>
      teamRelayPlaying(['A', 'B', 'C'], teams, oneRound(config));
    let open = relay({ difficulty: 'professional', back: 'boleh' });
    open = ok(applyMove(open, teamHolder(open, 'a'), { via: 'link', toTitle: 'Beta' }, NOW)).state;
    const back = ok(applyMove(open, teamHolder(open, 'a'), { via: 'back' }, NOW)).state;
    expect(back.round!.teamRelays!.a.traveler.route).toEqual(['Alfa', 'Beta', 'Alfa']);
    let shut = relay({ difficulty: 'easy', back: 'tidak' });
    shut = ok(applyMove(shut, teamHolder(shut, 'a'), { via: 'link', toTitle: 'Beta' }, NOW)).state;
    expect(applyMove(shut, teamHolder(shut, 'a'), { via: 'back' }, NOW)).toEqual({
      ok: false,
      reason: 'back-disabled',
    });
  });

  it('applies to every round while the rounds share one configuration, and per round otherwise', () => {
    const shared = {
      ...defaultSettings(),
      rounds: defaultSettings().rounds.map((r, i) => ({
        ...r,
        back: i === 0 ? ('tidak' as const) : r.back,
      })),
    };
    expect([0, 1, 2].map((i) => effectiveRoundConfig(shared, i).backAllowed)).toEqual([
      false,
      false,
      false,
    ]);
    const each = { ...shared, perRound: true };
    expect([0, 1, 2].map((i) => effectiveRoundConfig(each, i).backAllowed)).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe('the banned articles of a round', () => {
  const BANNED = { banned: ['Beta', 'Gama'] };

  it('refuses a move onto a banned article in the solo modes, and counts no step', () => {
    for (const mode of ['balapan', 'tim-lawan-waktu', 'tim-lawan-tim'] as Mode[]) {
      const room = lobby(['A', 'B'], oneRound(BANNED, { mode }));
      const seated: SessionState = {
        ...room,
        players: room.players.map((p, i) => ({
          ...p,
          team: mode === 'tim-lawan-tim' ? (i === 0 ? 'a' : 'b') : null,
        })),
      };
      const s = tick(ok(startRound(seated, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      for (const toTitle of ['Beta', 'beta', 'Gama#Sejarah', ' Beta_'])
        expect(applyMove(s, 'a', { via: 'link', toTitle }, NOW), `${mode} ${toTitle}`).toEqual({
          ok: false,
          reason: 'banned-article',
        });
      expect(s.round!.travelers['a']!.route).toEqual(['Alfa']);
      expect(link(s, 'a', 'Delta').round!.travelers['a']!.route).toEqual(['Alfa', 'Delta']);
    }
  });

  it('refuses the holder of an Estafet turn, keeps the turn, and refuses a banned suggestion', () => {
    const s = playing(['A', 'B'], { settings: oneRound(BANNED, { mode: 'estafet' }) });
    const turn = holder(s);
    const other = s.round!.relay!.turnOrder.find((id) => id !== turn)!;
    expect(applyMove(s, turn, { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({
      ok: false,
      reason: 'banned-article',
    });
    expect(s.round!.relay!.traveler.route).toEqual(['Alfa']);
    expect(holder(s)).toBe(turn);
    expect(suggest(s, other, 'gama')).toEqual({ ok: false, reason: 'banned-article' });
    expect(ok(suggest(s, other, 'Delta')).state.round!.relay!.suggestions).toEqual({
      [other]: 'Delta',
    });
  });

  it('refuses the holder of either team in the team relay', () => {
    const s = teamRelayPlaying(['A', 'B', 'C'], { a: 'a', b: 'a', c: 'b' }, oneRound(BANNED));
    for (const team of ['a', 'b'] as const) {
      expect(applyMove(s, teamHolder(s, team), { via: 'link', toTitle: 'Gama' }, NOW)).toEqual({
        ok: false,
        reason: 'banned-article',
      });
      expect(s.round!.teamRelays![team].traveler.route).toEqual(['Alfa']);
    }
  });

  it('refuses settings that ban the start or the target of a hand-picked pair', () => {
    const picked = (banned: string[]): SessionSettings => ({
      ...defaultSettings(),
      perRound: true,
      rounds: defaultSettings().rounds.map((r, i) => (i === 1 ? { ...r, pair: PAIR, banned } : r)),
    });
    const room = lobby(['A', 'B']);
    for (const banned of [['Alfa'], ['Beta', 'epsilon'], ['Epsilon#Sejarah']])
      expect(updateSettings(room, 'a', picked(banned), seqRng())).toEqual({
        ok: false,
        reason: 'banned-endpoint',
      });
    expect(updateSettings(room, 'a', picked(['Beta']), seqRng()).ok).toBe(true);
    // Rounds that share one configuration draw their pairs: a kept pair is not in play there.
    expect(updateSettings(room, 'a', { ...picked(['Alfa']), perRound: false }, seqRng()).ok).toBe(
      true,
    );
  });

  it('does not hold a round already played against that rule', () => {
    const played: SessionSettings = {
      ...defaultSettings(),
      perRound: true,
      rounds: defaultSettings().rounds.map((r, i) =>
        i === 0 ? { ...r, pair: PAIR, banned: ['Alfa'] } : r,
      ),
    };
    const after = { ...lobby(['A', 'B']), phase: 'round-result' as const, history: [{} as never] };
    expect(updateSettings(after, 'a', played, seqRng())).not.toEqual({
      ok: false,
      reason: 'banned-endpoint',
    });
    expect(updateSettings(lobby(['A', 'B']), 'a', played, seqRng())).toEqual({
      ok: false,
      reason: 'banned-endpoint',
    });
  });

  it('drops a ban on the start or target of a drawn pair for that round only', () => {
    const settings = {
      roundCount: 2,
      rounds: [0, 1].map(() => ({ ...defaultRoundConfig(), banned: ['Alfa', 'Beta', 'Epsilon'] })),
    };
    let s = playing(['A', 'B'], { settings });
    expect(s.round!.banned).toEqual(['Beta']);
    expect(link(s, 'a', 'Epsilon').round!.arrivals).toEqual(['a']);
    s = ok(endRoundNow(s, 'a', NOW)).state;
    expect(s.history[0]).toMatchObject({ banned: ['Beta'], backAllowed: true });
    s = ok(startRound(s, 'a', { start: 'Gama', target: 'Delta' }, NOW, seqRng())).state;
    expect(s.round!.banned).toEqual(['Alfa', 'Beta', 'Epsilon']);
    expect(s.settings.rounds[0]!.banned).toEqual(['Alfa', 'Beta', 'Epsilon']);
  });

  it('gives every role the bans in force, from the intro on', () => {
    const room = lobby(['Host', 'A', 'B', 'W'], oneRound({ banned: ['Beta', 'Alfa'] }));
    const seated: SessionState = {
      ...room,
      players: room.players.map((p) =>
        p.id === 'host' ? { ...p, role: 'presenter' } : p.id === 'w' ? { ...p, watching: true } : p,
      ),
    };
    const intro = ok(startRound(seated, 'host', PAIR, T0, seqRng())).state;
    const play = tick(intro, T0 + INTRO_MS);
    for (const state of [intro, play])
      for (const viewer of ['host', 'a', 'b', 'w', 'stranger'])
        expect(selectView(state, viewer, NOW).round!.banned, `${state.phase} ${viewer}`).toEqual([
          'Beta',
        ]);
  });

  it('shows the lobby which titles are banned to the host only, and the count to everyone', () => {
    const room = lobby(['A', 'B'], oneRound({ banned: ['Beta', 'Gama'], back: 'tidak' }));
    const round = (viewer: string) => selectView(room, viewer, NOW).settings.rounds[0]!;
    expect(round('a')).toMatchObject({
      banned: ['Beta', 'Gama'],
      bannedCount: 2,
      back: 'tidak',
      backAllowed: false,
    });
    expect(round('b')).toMatchObject({
      banned: [],
      bannedCount: 2,
      back: 'tidak',
      backAllowed: false,
    });
  });

  it('can be changed between rounds for the rounds not yet played', () => {
    const settings = { ...defaultSettings(), perRound: true };
    let s = playing(['A', 'B'], { settings });
    s = ok(endRoundNow(s, 'a', NOW)).state;
    const edited: SessionSettings = {
      ...settings,
      rounds: settings.rounds.map((r) => ({ ...r, back: 'tidak' as const, banned: ['Beta'] })),
    };
    s = ok(updateSettings(s, 'a', edited, seqRng())).state;
    expect(s.settings.rounds.map((r) => [r.back, r.banned])).toEqual([
      ['ikut', []],
      ['tidak', ['Beta']],
      ['tidak', ['Beta']],
    ]);
    s = tick(ok(startRound(s, 'a', PAIR, NOW, seqRng())).state, NOW + INTRO_MS);
    expect(s.round).toMatchObject({ backAllowed: false, banned: ['Beta'] });
  });

  it('reads settings written before the two fields existed as the defaults', () => {
    const old = {
      ...defaultSettings(),
      rounds: defaultSettings().rounds.map(({ difficulty, timerSec, pair }) => ({
        difficulty,
        timerSec,
        pair,
      })),
    };
    const parsed = settingsSchema.parse(old);
    expect(parsed).toEqual(defaultSettings());
    const s = link(playing(['A'], { settings: parsed }), 'a', 'Beta');
    expect(s.round).toMatchObject({ backAllowed: true, banned: [] });
    expect(ok(applyMove(s, 'a', { via: 'back' }, NOW)).ok).toBe(true);
  });
});
