import { MAX_PLAYERS, defaultSettings } from './defaults';
import type { EngineResult, Phase, PlayerId, Rng, SessionSettings, SessionState } from './types';

const WATCH_PHASES: readonly Phase[] = ['lobby', 'round-result', 'final'];
const SETTINGS_PHASES: readonly Phase[] = ['lobby', 'round-result'];

export function createSession(
  code: string,
  host: { id: PlayerId; name: string },
  now: number,
): SessionState {
  return {
    code,
    phase: 'lobby',
    hostId: host.id,
    players: [newPlayer(host, now)],
    settings: defaultSettings(),
    round: null,
    history: [],
    relayOrder: [],
    usedPairs: [],
  };
}

function newPlayer(player: { id: PlayerId; name: string }, now: number) {
  return {
    id: player.id,
    name: player.name,
    joinedAt: now,
    role: 'player' as const,
    watching: false,
    team: null,
    disconnectedAt: null,
  };
}

export function addPlayer(
  state: SessionState,
  player: { id: PlayerId; name: string },
  now: number,
  // Used from Task 15 on (team assignment); kept so callers need not change.
  _rng: Rng,
): EngineResult {
  if (state.players.length >= MAX_PLAYERS) return { ok: false, reason: 'room-full' };
  return { ok: true, state: { ...state, players: [...state.players, newPlayer(player, now)] } };
}

export function setConnected(
  state: SessionState,
  playerId: PlayerId,
  connected: boolean,
  now: number,
): SessionState {
  return {
    ...state,
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, disconnectedAt: connected ? null : now } : p,
    ),
  };
}

export function setWatching(
  state: SessionState,
  actorId: PlayerId,
  targetId: PlayerId,
  watching: boolean,
): EngineResult {
  if (!WATCH_PHASES.includes(state.phase)) return { ok: false, reason: 'wrong-phase' };
  if (!state.players.some((p) => p.id === actorId) || !state.players.some((p) => p.id === targetId))
    return { ok: false, reason: 'unknown-player' };
  if (actorId !== targetId && actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  return {
    ok: true,
    state: {
      ...state,
      players: state.players.map((p) => (p.id === targetId ? { ...p, watching } : p)),
    },
  };
}

export function updateSettings(
  state: SessionState,
  actorId: PlayerId,
  settings: SessionSettings,
  // Used from Task 15 on (team re-assignment); kept so callers need not change.
  _rng: Rng,
): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (!SETTINGS_PHASES.includes(state.phase)) return { ok: false, reason: 'wrong-phase' };
  if (state.phase === 'round-result') {
    if (settings.mode !== state.settings.mode) return { ok: false, reason: 'wrong-phase' };
    if (settings.roundCount < state.history.length)
      return { ok: false, reason: 'invalid-settings' };
  }
  return { ok: true, state: { ...state, settings } };
}
