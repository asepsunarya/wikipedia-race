import { INTRO_MS, defaultSettings } from './defaults.js';
import { startRound, applyMove, tick } from './round.js';
import { addPlayer, createSession } from './session.js';
import type { ArticlePair, PlayerId, Rng, SessionSettings, SessionState, TeamId } from './types.js';

export const T0 = 1_000_000;
export const NOW = T0 + INTRO_MS + 1_000;
export const PAIR: ArticlePair = { start: 'Alfa', target: 'Epsilon' };

export function seqRng(values: number[] = [0]): Rng {
  let i = 0;
  return () => {
    const value = values[i % values.length] ?? 0;
    i += 1;
    return value;
  };
}

export function lobby(names: string[], settings: Partial<SessionSettings> = {}): SessionState {
  const [first, ...others] = names;
  if (first === undefined) throw new Error('lobby needs at least one name');
  const merged = { ...defaultSettings(), ...settings };
  let state = createSession('TEST', { id: first.toLowerCase(), name: first }, T0);
  // The room is as large as the settings say before anyone is seated in it.
  state = { ...state, settings: { ...state.settings, capacity: merged.capacity } };
  others.forEach((name, i) => {
    state = ok(addPlayer(state, { id: name.toLowerCase(), name }, T0 + i + 1, seqRng())).state;
  });
  return { ...state, settings: merged };
}

export function ok<R extends { ok: boolean }>(result: R): Extract<R, { ok: true }> {
  if (!result.ok) throw new Error(`Expected ok result, got ${JSON.stringify(result)}`);
  return result as Extract<R, { ok: true }>;
}

export function playing(
  names: string[],
  opts: { settings?: Partial<SessionSettings>; pair?: ArticlePair } = {},
): SessionState {
  const room = lobby(names, opts.settings);
  const started = ok(startRound(room, room.hostId, opts.pair ?? PAIR, T0, seqRng())).state;
  return tick(started, T0 + INTRO_MS);
}

/**
 * A team relay round in play. `teams` seats players by id; a name without a team there is the
 * host's presenter screen.
 */
export function teamRelayPlaying(
  names: string[],
  teams: Record<PlayerId, TeamId>,
  settings: Partial<SessionSettings> = {},
): SessionState {
  const room = lobby(names, { mode: 'tim-lawan-tim', teamPlay: 'estafet', ...settings });
  const seated: SessionState = {
    ...room,
    players: room.players.map((p) =>
      teams[p.id] === undefined
        ? { ...p, role: 'presenter', team: null }
        : { ...p, team: teams[p.id]! },
    ),
  };
  const started = ok(startRound(seated, seated.hostId, PAIR, T0, seqRng())).state;
  return tick(started, T0 + INTRO_MS);
}

/** Whose turn it is in a team's relay. */
export function teamHolder(state: SessionState, team: TeamId): PlayerId {
  const relay = state.round?.teamRelays?.[team];
  const holder = relay?.turnOrder[relay.turnIndex];
  if (holder === undefined) throw new Error(`team ${team} has no relay`);
  return holder;
}

export function link(state: SessionState, id: PlayerId, title: string, now = NOW): SessionState {
  return ok(applyMove(state, id, { via: 'link', toTitle: title }, now)).state;
}
