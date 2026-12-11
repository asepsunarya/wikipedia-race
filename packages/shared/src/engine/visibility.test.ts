import { describe, expect, it } from 'vitest';
import { GRACE_MS, INTRO_MS } from './defaults';
import { endRoundNow, startRound, tick } from './round';
import { addPlayer, setConnected, setWatching } from './session';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng, teamRelayPlaying } from './testkit';
import type { PlayerId, SessionSettings, SessionState, TeamId } from './types';
import { selectView } from './view';
import { canSeeArticleOf, isRacing } from './visibility';

/** A round in play with the players seated in teams by id. */
function teamRound(
  names: string[],
  teams: Record<PlayerId, TeamId | null>,
  settings: Partial<SessionSettings> = { mode: 'tim-lawan-tim' },
): SessionState {
  const room = lobby(names, settings);
  const seated = { ...room, players: room.players.map((p) => ({ ...p, team: teams[p.id]! })) };
  return tick(ok(startRound(seated, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
}

function withPresenter(state: SessionState): SessionState {
  const screen = { id: 'p', name: 'P', joinedAt: T0, watching: false, disconnectedAt: null };
  return { ...state, players: [...state.players, { ...screen, role: 'presenter', team: null }] };
}

/** Every (viewer, target) the rule allows, as "viewer>target", apart from a player and themself. */
function allowed(state: SessionState): string[] {
  const ids = state.players.map((p) => p.id);
  return ids.flatMap((viewer) =>
    ids
      .filter((target) => target !== viewer && canSeeArticleOf(state, viewer, target))
      .map((target) => `${viewer}>${target}`),
  );
}

/** The rule and the view say the same for every pair of people in the room. */
function expectViewAgrees(state: SessionState): void {
  for (const viewer of state.players) {
    const board = selectView(state, viewer.id, NOW).round?.board ?? [];
    for (const target of state.players) {
      const shown = board.some((row) => row.playerId === target.id && row.current !== null);
      expect(canSeeArticleOf(state, viewer.id, target.id), `${viewer.id}>${target.id}`).toBe(shown);
    }
  }
}

describe('canSeeArticleOf', () => {
  describe('Balapan', () => {
    it('lets nobody see another article while everyone is racing', () => {
      const s = link(playing(['A', 'B', 'C']), 'b', 'Beta');
      expect(allowed(s)).toEqual([]);
      expect(canSeeArticleOf(s, 'b', 'b')).toBe(true);
      expectViewAgrees(s);
    });

    it('lets an arrived participant see everyone, and nobody still racing see anyone', () => {
      const s = link(link(playing(['A', 'B', 'C']), 'b', 'Beta'), 'a', 'Epsilon');
      expect(allowed(s)).toEqual(['a>b', 'a>c']);
      expectViewAgrees(s);
    });

    it('keeps a dropped participant out, also after they come back', () => {
      let s = setConnected(playing(['A', 'B', 'C']), 'c', false, NOW);
      s = tick(link(link(s, 'b', 'Beta'), 'a', 'Epsilon'), NOW + GRACE_MS);
      s = setConnected(s, 'c', true, NOW + GRACE_MS);
      expect(s.round!.dropped).toEqual(['c']);
      expect(allowed(s)).toEqual(['a>b', 'a>c']);
      expectViewAgrees(s);
    });

    it('opens every participant to a member watching by choice, never to a late joiner', () => {
      let s = ok(setWatching(lobby(['A', 'B', 'W']), 'a', 'w', true)).state;
      s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      s = ok(addPlayer(link(s, 'b', 'Beta'), { id: 'l', name: 'L' }, NOW, seqRng())).state;
      expect(allowed(s)).toEqual(['w>a', 'w>b']);
      expectViewAgrees(s);
      const arrived = link(s, 'a', 'Epsilon');
      expect(allowed(arrived)).toEqual(['a>b', 'w>a', 'w>b']);
      expectViewAgrees(arrived);
    });

    it('opens them to a watcher from the intro on', () => {
      const marked = ok(setWatching(lobby(['A', 'B', 'W']), 'a', 'w', true)).state;
      const intro = ok(startRound(marked, 'a', PAIR, T0, seqRng())).state;
      expect(allowed(intro)).toEqual(['w>a', 'w>b']);
      expectViewAgrees(intro);
    });

    it('keeps the presenter out, whose screen the whole room reads', () => {
      const s = withPresenter(link(link(playing(['A', 'B', 'C']), 'b', 'Beta'), 'a', 'Epsilon'));
      expect(allowed(s)).toEqual(['a>b', 'a>c']);
      expectViewAgrees(s);
    });
  });

  describe('Tim Lawan Tim', () => {
    const teams = { a: 'a', b: 'a', c: 'b', d: 'b' } as const;

    it('lets team-mates see each other and never a rival, arrived or not', () => {
      const racing = teamRound(['A', 'B', 'C', 'D'], teams);
      expect(allowed(racing)).toEqual(['a>b', 'b>a', 'c>d', 'd>c']);
      expectViewAgrees(racing);
      const arrived = link(racing, 'a', 'Epsilon');
      expect(allowed(arrived)).toEqual(['a>b', 'b>a', 'c>d', 'd>c']);
      expectViewAgrees(arrived);
    });

    it('opens both teams to a watcher, with a team or without; a late joiner sees their team', () => {
      let s = ok(
        setWatching(lobby(['A', 'B', 'W', 'X'], { mode: 'tim-lawan-tim' }), 'a', 'w', true),
      ).state;
      s = ok(setWatching(s, 'a', 'x', true)).state;
      const seats: Record<string, TeamId | null> = { a: 'a', b: 'b', w: 'a', x: null };
      s = { ...s, players: s.players.map((p) => ({ ...p, team: seats[p.id]! })) };
      s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      s = withPresenter(ok(addPlayer(s, { id: 'l', name: 'L' }, NOW, seqRng())).state);
      expect(s.players.find((p) => p.id === 'l')!.team).toBe('b');
      expect(allowed(s)).toEqual(['w>a', 'w>b', 'x>a', 'x>b', 'l>b']);
      expectViewAgrees(s);
    });

    it('shows nothing in the team relay, where a team shares one article', () => {
      const s = teamRelayPlaying(['A', 'B', 'C', 'D'], teams);
      expect(allowed(s)).toEqual([]);
      expect(canSeeArticleOf(s, 'a', 'a')).toBe(false);
    });
  });

  it('Tim Lawan Waktu: everyone in the room sees every participant', () => {
    let s = playing(['A', 'B'], { settings: { mode: 'tim-lawan-waktu' } });
    s = withPresenter(ok(addPlayer(s, { id: 'l', name: 'L' }, NOW, seqRng())).state);
    expect(allowed(s)).toEqual(['a>b', 'b>a', 'l>a', 'l>b', 'p>a', 'p>b']);
    expectViewAgrees(s);
  });

  it('Estafet: nothing, the article is the shared one', () => {
    const s = playing(['A', 'B'], { settings: { mode: 'estafet' } });
    expect(allowed(s)).toEqual([]);
  });

  it('the relays: nothing for a watcher or a late joiner either', () => {
    for (const settings of [
      { mode: 'estafet' },
      { mode: 'tim-lawan-tim', teamPlay: 'estafet' },
    ] satisfies Partial<SessionSettings>[]) {
      let s = ok(setWatching(lobby(['A', 'B', 'C', 'D', 'W'], settings), 'a', 'w', true)).state;
      const seats: Record<string, TeamId> = { a: 'a', b: 'a', c: 'b', d: 'b', w: 'a' };
      if (settings.mode === 'tim-lawan-tim')
        s = { ...s, players: s.players.map((p) => ({ ...p, team: seats[p.id]! })) };
      s = tick(ok(startRound(s, 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
      s = ok(addPlayer(s, { id: 'l', name: 'L' }, NOW, seqRng())).state;
      expect(s.round!.participants).toEqual(['a', 'b', 'c', 'd']);
      expect(allowed(s)).toEqual([]);
    }
  });

  it('answers no outside a round, and for someone who is not in the room', () => {
    const lobbyState = lobby(['A', 'B'], { mode: 'tim-lawan-waktu' });
    expect(allowed(lobbyState)).toEqual([]);
    const ended = ok(endRoundNow(link(playing(['A', 'B']), 'a', 'Epsilon'), 'a', NOW)).state;
    expect(allowed(ended)).toEqual([]);
    const s = link(playing(['A', 'B']), 'a', 'Epsilon');
    expect(canSeeArticleOf(s, 'a', 'nobody')).toBe(false);
    expect(canSeeArticleOf(s, 'nobody', 'b')).toBe(false);
  });
});

describe('isRacing', () => {
  it('holds for a participant in play who has neither arrived nor dropped', () => {
    let s = setConnected(playing(['A', 'B', 'C']), 'c', false, NOW);
    s = tick(link(s, 'a', 'Epsilon'), NOW + GRACE_MS);
    expect(['a', 'b', 'c', 'nobody'].map((id) => isRacing(s, id))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it('holds for nobody during the intro, after the round, or in a relay', () => {
    const intro = ok(startRound(lobby(['A', 'B']), 'a', PAIR, T0, seqRng())).state;
    expect(isRacing(intro, 'b')).toBe(false);
    expect(isRacing(ok(endRoundNow(playing(['A', 'B']), 'a', NOW)).state, 'b')).toBe(false);
    expect(isRacing(playing(['A', 'B'], { settings: { mode: 'estafet' } }), 'b')).toBe(false);
    const relay = teamRelayPlaying(['A', 'B', 'C', 'D'], { a: 'a', b: 'a', c: 'b', d: 'b' });
    expect(isRacing(relay, 'a')).toBe(false);
  });
});
