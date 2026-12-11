import { describe, expect, it } from 'vitest';
import { INTRO_MS, defaultSettings } from './defaults';
import { endRoundNow, startBlockedReason, startRound, tick } from './round';
import { sessionResult } from './scoring';
import { addPlayer, setConnected, setPresenter, setWatching, updateSettings } from './session';
import { NOW, PAIR, T0, link, lobby, ok, seqRng } from './testkit';
import { assignTeams, setTeam, smallerTeam } from './teams';
import type { Player, SessionSettings, SessionState, TeamId } from './types';
import { selectView } from './view';

const TLT = { ...defaultSettings(), mode: 'tim-lawan-tim' } as SessionSettings;

const teams = (s: SessionState, t: Record<string, TeamId>): SessionState =>
  Object.entries(t).reduce((acc, [id, team]) => ok(setTeam(acc, acc.hostId, id, team)).state, s);

const tlt = (t: Record<string, TeamId>): SessionState =>
  tick(
    ok(
      startRound(
        teams(
          ok(updateSettings(lobby(Object.keys(t).map((k) => k.toUpperCase())), 'a', TLT, seqRng()))
            .state,
          t,
        ),
        'a',
        PAIR,
        T0,
        seqRng(),
      ),
    ).state,
    T0 + INTRO_MS,
  );

function sessionWithWinners(winners: (TeamId | 'draw')[]): SessionState {
  const base = ok(endRoundNow(tlt({ a: 'a', b: 'b' }), 'a', NOW)).state;
  return {
    ...base,
    history: winners.map((winner, index) => ({ ...base.history[0]!, index, winner })),
  };
}

describe('Tim Lawan Tim', () => {
  it('switching to this mode splits players into two balanced teams', () => {
    const s = ok(
      updateSettings(lobby(['A', 'B', 'C', 'D', 'E']), 'a', TLT, seqRng([0.3, 0.7, 0.1])),
    ).state;
    const sizes = ['a', 'b'].map((t) => s.players.filter((p) => p.team === t).length).sort();
    expect(sizes).toEqual([2, 3]);
    expect(
      ok(updateSettings(s, 'a', defaultSettings(), seqRng())).state.players.every(
        (p) => p.team === null,
      ),
    ).toBe(true);
  });

  it('splits only players, never the presenter, and keeps the order of the list', () => {
    const presenting = ok(setPresenter(lobby(['H', 'A', 'B']), 'h', true, seqRng())).state;
    const assigned = assignTeams(presenting.players, seqRng([0.5, 0.2]));
    expect(assigned.map((p) => p.id)).toEqual(['h', 'a', 'b']);
    expect(assigned.map((p) => p.team)).toEqual([null, expect.any(String), expect.any(String)]);
    expect(new Set(assigned.slice(1).map((p) => p.team))).toEqual(new Set(['a', 'b']));
  });

  it('the smaller team takes the next player; a tie goes to team a', () => {
    const at = (team: TeamId | null): Player => ({
      id: 'x',
      name: 'x',
      joinedAt: 0,
      role: 'player',
      watching: false,
      team,
      disconnectedAt: null,
    });
    expect(smallerTeam([])).toBe('a');
    expect(smallerTeam([at('a'), at('b')])).toBe('a');
    expect(smallerTeam([at('a'), at('a'), at('b')])).toBe('b');
    expect(smallerTeam([at('b'), at('b'), at('a'), at(null)])).toBe('a');
  });

  it('players move themselves in the lobby; the host moves anyone, also between rounds', () => {
    const s = ok(updateSettings(lobby(['A', 'B', 'C']), 'a', TLT, seqRng())).state;
    expect(setTeam(s, 'b', 'b', 'a').ok).toBe(true);
    expect(setTeam(s, 'b', 'c', 'a')).toEqual({ ok: false, reason: 'not-host' });
    const running = tlt({ a: 'a', b: 'b' });
    expect(setTeam(running, 'a', 'b', 'a')).toEqual({ ok: false, reason: 'wrong-phase' });
    const between = ok(endRoundNow(running, 'a', NOW)).state;
    expect(setTeam(between, 'a', 'b', 'a').ok).toBe(true);
    expect(setTeam(between, 'b', 'b', 'b')).toEqual({ ok: false, reason: 'not-host' });
  });

  it('refuses team moves outside the mode, for unknown players and for the presenter', () => {
    expect(setTeam(lobby(['A', 'B']), 'a', 'b', 'a')).toEqual({
      ok: false,
      reason: 'wrong-phase',
    });
    const s = ok(
      setPresenter(
        ok(updateSettings(lobby(['A', 'B']), 'a', TLT, seqRng())).state,
        'a',
        true,
        seqRng(),
      ),
    ).state;
    expect(setTeam(s, 'a', 'zz', 'a')).toEqual({ ok: false, reason: 'unknown-player' });
    expect(setTeam(s, 'a', 'a', 'a')).toEqual({ ok: false, reason: 'unknown-player' });
    expect(s.players[0]!.team).toBeNull();
  });

  it('a round cannot start while a team has no active player', () => {
    const s = teams(ok(updateSettings(lobby(['A', 'B']), 'a', TLT, seqRng())).state, {
      a: 'a',
      b: 'a',
    });
    expect(startBlockedReason(s)).toBe('team-empty');
    expect(startRound(s, 'a', PAIR, T0, seqRng())).toEqual({ ok: false, reason: 'team-empty' });
    const watching = ok(setWatching(teams(s, { b: 'b' }), 'a', 'b', true)).state;
    expect(startBlockedReason(watching)).toBe('team-empty');
  });

  it('the round ends the moment one whole team has arrived, and that team wins', () => {
    let s = link(tlt({ a: 'a', b: 'a', c: 'b', d: 'b' }), 'c', 'Epsilon');
    s = link(s, 'a', 'Epsilon');
    expect(s.phase).toBe('playing');
    s = link(s, 'b', 'Epsilon');
    expect(s.history[0]).toMatchObject({
      endedBy: 'complete',
      winner: 'a',
      teams: { a: 'a', b: 'a', c: 'b', d: 'b' },
      points: {},
    });
  });

  it.each([
    [{ a: 'a', b: 'a', c: 'b', d: 'b', e: 'b' }, ['a', 'c', 'd'], 'b'], // 1/2 against 2/3
    [{ a: 'a', b: 'a', c: 'b', d: 'b', e: 'b', f: 'b' }, ['a', 'c', 'd'], 'draw'], // 1/2 against 2/4
    [{ a: 'a', b: 'b' }, [], 'draw'],
  ] as const)('on timeout the larger arrived share wins: %j %j → %s', (t, arrivers, winner) => {
    let s = tlt(t);
    for (const id of arrivers) s = link(s, id, 'Epsilon');
    expect(tick(s, s.round!.endsAt!).history[0]).toMatchObject({ endedBy: 'timeout', winner });
  });

  it('the host ending the round decides by the same share', () => {
    const s = link(tlt({ a: 'a', b: 'a', c: 'b', d: 'b' }), 'a', 'Epsilon');
    expect(ok(endRoundNow(s, 'a', NOW)).state.history[0]).toMatchObject({
      endedBy: 'host',
      winner: 'a',
    });
  });

  it('players who dropped before arriving leave the denominator', () => {
    let s = link(
      link(tlt({ a: 'a', b: 'a', c: 'b', d: 'b', e: 'b' }), 'a', 'Epsilon'),
      'c',
      'Epsilon',
    );
    s = tick(setConnected(s, 'e', false, NOW), NOW + 20_000); // team b: 1 of 2
    expect(tick(s, s.round!.endsAt!).history[0]!.winner).toBe('draw');
  });

  it('a team completes when its last missing player drops', () => {
    let s = link(tlt({ a: 'a', b: 'a', c: 'b', d: 'b' }), 'c', 'Epsilon');
    s = tick(setConnected(s, 'd', false, NOW), NOW + 20_000);
    expect(s.history[0]).toMatchObject({ endedBy: 'complete', winner: 'b' });
  });

  it('a team whose players all left without arriving never wins', () => {
    let s = tlt({ a: 'a', b: 'a', c: 'b' });
    s = tick(setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW), NOW + 20_000);
    expect(s.phase).toBe('playing');
    expect(tick(s, s.round!.endsAt!).history[0]!.winner).toBe('draw'); // 0 against 0/1
    expect(link(s, 'c', 'Epsilon', NOW + 20_001).history[0]!.winner).toBe('b');
  });

  it('with nobody left to arrive and nobody arrived, the round ends as a timeout', () => {
    let s = tlt({ a: 'a', b: 'b' });
    s = tick(setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW), NOW + 20_000);
    expect(s.history[0]).toMatchObject({ endedBy: 'timeout', winner: 'draw' });
  });

  it('the session goes to the team with more round wins; equal is a draw; no double round', () => {
    expect(sessionResult(sessionWithWinners(['a', 'b', 'a']))).toEqual({
      mode: 'tim-lawan-tim',
      wins: { a: 2, b: 1 },
      draws: 0,
      winner: 'a',
    });
    expect(sessionResult(sessionWithWinners(['a', 'b', 'draw']))).toMatchObject({ winner: 'draw' });
    expect(sessionResult(sessionWithWinners(['draw', 'b', 'draw']))).toMatchObject({
      wins: { a: 0, b: 1 },
      draws: 2,
      winner: 'b',
    });
  });

  it('shows the session result in the view', () => {
    expect(selectView(sessionWithWinners(['b']), 'a', NOW).session).toMatchObject({
      mode: 'tim-lawan-tim',
      winner: 'b',
    });
  });

  it('a late joiner lands on the smaller team and watches', () => {
    const s = ok(
      addPlayer(tlt({ a: 'a', b: 'a', c: 'b' }), { id: 'd', name: 'D' }, NOW, seqRng()),
    ).state;
    expect(s.players.at(-1)).toMatchObject({ id: 'd', team: 'b' });
    expect(s.round!.participants).not.toContain('d');
  });

  it('a host who stops presenting joins the smaller team', () => {
    let s = ok(updateSettings(lobby(['H', 'A', 'B', 'C']), 'h', TLT, seqRng())).state;
    s = ok(setPresenter(s, 'h', true, seqRng())).state;
    s = teams(s, { a: 'a', b: 'a', c: 'b' });
    expect(s.players[0]!.team).toBeNull();
    expect(ok(setPresenter(s, 'h', false, seqRng())).state.players[0]).toMatchObject({
      role: 'player',
      team: 'b',
    });
  });

  it('team-mates share positions and opponents do not; a watcher sees both teams', () => {
    let s = ok(
      setPresenter(
        ok(updateSettings(lobby(['H', 'A', 'B', 'C', 'D', 'W']), 'h', TLT, seqRng())).state,
        'h',
        true,
        seqRng(),
      ),
    ).state;
    s = ok(setWatching(teams(s, { a: 'a', b: 'a', c: 'b', d: 'b', w: 'a' }), 'h', 'w', true)).state;
    s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    s = link(link(link(s, 'b', 'Beta'), 'c', 'Gama'), 'd', 'Epsilon');
    const row = (viewer: string, id: string) =>
      selectView(s, viewer, NOW).round!.board.find((r) => r.playerId === id)!;
    expect(row('a', 'b')).toMatchObject({ current: 'Beta', steps: 1 });
    expect(row('c', 'd')).toMatchObject({
      current: 'Epsilon',
      route: ['Alfa', 'Epsilon'],
      arrived: true,
    });
    for (const viewer of ['a', 'h']) {
      expect(row(viewer, 'c')).toMatchObject({ current: null, route: null, steps: 1 });
      expect(row(viewer, 'd')).toMatchObject({ current: null, route: null, arrived: true });
      expect(JSON.stringify(selectView(s, viewer, NOW))).not.toContain('Gama');
    }
    expect(row('h', 'b')).toMatchObject({ current: null, route: null });
    expect(row('w', 'b')).toMatchObject({ current: 'Beta', steps: 1 });
    expect(row('w', 'c')).toMatchObject({ current: 'Gama', route: null, steps: 1 });
    expect(row('w', 'd')).toMatchObject({
      current: 'Epsilon',
      route: ['Alfa', 'Epsilon'],
      arrived: true,
    });
  });

  it('a player who has arrived still sees team-mates only, never the opposing team', () => {
    let s = tlt({ a: 'a', b: 'a', c: 'b', d: 'b' });
    s = link(link(link(link(s, 'b', 'Beta'), 'c', 'Gama'), 'd', 'Delta'), 'a', 'Epsilon');
    expect(s.phase).toBe('playing');
    const view = selectView(s, 'a', NOW);
    const row = (id: string) => view.round!.board.find((r) => r.playerId === id)!;
    expect(row('b')).toMatchObject({ current: 'Beta' });
    expect(row('c')).toMatchObject({ current: null, route: null });
    expect(row('d')).toMatchObject({ current: null, route: null });
    expect(JSON.stringify(view)).not.toContain('Gama');
    expect(JSON.stringify(view)).not.toContain('Delta');
  });
});
