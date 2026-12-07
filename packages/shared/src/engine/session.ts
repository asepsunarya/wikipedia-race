import { MAX_PLAYERS, defaultSettings, isEndpoint } from './defaults.js';
import { assignTeams, smallerTeam } from './teams.js';
import type { ThemeLookup } from './themes.js';
import type {
  EngineResult,
  Phase,
  Player,
  PlayerId,
  Rng,
  SessionSettings,
  SessionState,
} from './types.js';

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
    themeName: null,
    round: null,
    history: [],
    relayOrder: [],
    usedPairs: [],
  };
}

function newPlayer(player: { id: PlayerId; name: string }, now: number): Player {
  return {
    id: player.id,
    name: player.name,
    joinedAt: now,
    role: 'player',
    watching: false,
    team: null,
    disconnectedAt: null,
  };
}

export function addPlayer(
  state: SessionState,
  player: { id: PlayerId; name: string },
  now: number,
  // Part of the common signature: seating a latecomer needs no randomness.
  _rng: Rng,
): EngineResult {
  if (state.players.filter((p) => p.role === 'player').length >= MAX_PLAYERS)
    return { ok: false, reason: 'room-full' };
  const seated = newPlayer(player, now);
  const team = state.settings.mode === 'tim-lawan-tim' ? smallerTeam(state.players) : null;
  return { ok: true, state: { ...state, players: [...state.players, { ...seated, team }] } };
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

export function setPresenter(
  state: SessionState,
  actorId: PlayerId,
  on: boolean,
  _rng: Rng,
): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (!WATCH_PHASES.includes(state.phase)) return { ok: false, reason: 'wrong-phase' };
  const actor = state.players.find((p) => p.id === actorId);
  if (actor === undefined) return { ok: false, reason: 'unknown-player' };
  if ((actor.role === 'presenter') === on) return { ok: true, state };
  if (!on && state.players.filter((p) => p.role === 'player').length >= MAX_PLAYERS)
    return { ok: false, reason: 'room-full' };
  const returningTeam =
    !on && state.settings.mode === 'tim-lawan-tim' ? smallerTeam(state.players) : null;
  return {
    ok: true,
    state: {
      ...state,
      players: state.players.map((p) =>
        p.id === actorId
          ? { ...p, role: on ? 'presenter' : 'player', watching: false, team: returningTeam }
          : p,
      ),
    },
  };
}

const noThemes: ThemeLookup = () => undefined;

/**
 * `findTheme` answers for the theme the settings name; a theme it does not know is refused.
 * Like the difficulty, the theme may change between rounds: it only decides pairs not yet drawn.
 */
export function updateSettings(
  state: SessionState,
  actorId: PlayerId,
  requested: SessionSettings,
  rng: Rng,
  findTheme: ThemeLookup = noThemes,
): EngineResult {
  if (actorId !== state.hostId) return { ok: false, reason: 'not-host' };
  if (!SETTINGS_PHASES.includes(state.phase)) return { ok: false, reason: 'wrong-phase' };
  const theme = requested.theme === null ? null : findTheme(requested.theme);
  if (theme === undefined) return { ok: false, reason: 'invalid-settings' };
  if (bansAnEndpoint(requested, state.history.length))
    return { ok: false, reason: 'banned-endpoint' };
  const themed = { ...state, themeName: theme?.name ?? null };
  return applySettings(themed, withTeamPlay(requested), rng);
}

/**
 * Whether a round forbids the start or the target of the pair the host picked for it. Rounds
 * that share one configuration draw their pairs, so only per-round settings can do that. Rounds
 * already played keep whatever they held and are not checked.
 */
function bansAnEndpoint(settings: SessionSettings, played: number): boolean {
  return (
    settings.perRound &&
    settings.rounds
      .slice(played)
      .some(({ pair, banned }) => pair !== null && banned.some((title) => isEndpoint(pair, title)))
  );
}

function applySettings(state: SessionState, settings: SessionSettings, rng: Rng): EngineResult {
  if (state.phase === 'round-result') {
    if (settings.mode !== state.settings.mode || settings.teamPlay !== state.settings.teamPlay)
      return { ok: false, reason: 'wrong-phase' };
    if (settings.roundCount < state.history.length)
      return { ok: false, reason: 'invalid-settings' };
  }
  if (state.phase === 'round-result' && settings.perRound) {
    // Rounds already played keep the configuration they were played with.
    const rounds = settings.rounds.map((round, i) =>
      i < state.history.length ? (state.settings.rounds[i] ?? round) : round,
    );
    return withTeams(state, { ...settings, rounds }, rng);
  }
  return withTeams(state, settings, rng);
}

/** How the teams play is a choice of Tim Lawan Tim; every other mode keeps the default. */
function withTeamPlay(settings: SessionSettings): SessionSettings {
  return settings.mode === 'tim-lawan-tim' || settings.teamPlay === 'serentak'
    ? settings
    : { ...settings, teamPlay: 'serentak' };
}

/**
 * Entering Tim Lawan Tim splits the players into teams; leaving it clears them.
 * Changing the mode, or how the teams play, also drops the relay order, which belongs to one
 * mode's session.
 */
function withTeams(state: SessionState, settings: SessionSettings, rng: Rng): EngineResult {
  const sameGame =
    settings.mode === state.settings.mode && settings.teamPlay === state.settings.teamPlay;
  const relayOrder = sameGame ? state.relayOrder : [];
  const before = state.settings.mode === 'tim-lawan-tim';
  const after = settings.mode === 'tim-lawan-tim';
  if (before === after) return { ok: true, state: { ...state, settings, relayOrder } };
  const players = after
    ? assignTeams(state.players, rng)
    : state.players.map((p) => ({ ...p, team: null }));
  return { ok: true, state: { ...state, settings, players, relayOrder } };
}
