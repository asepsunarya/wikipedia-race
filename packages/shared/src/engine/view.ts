import { defaultTimerSec } from './defaults.js';
import { startBlockedReason } from './round.js';
import { sessionResult } from './scoring.js';
import type { SessionResult } from './scoring.js';
import type {
  ArticlePair,
  Difficulty,
  Mode,
  Phase,
  PlayerId,
  RejectReason,
  RelayState,
  RoundConfig,
  RoundOutcome,
  RoundState,
  RouteRecord,
  SessionState,
  TeamId,
  TurnSec,
} from './types.js';

export type PlayerView = {
  id: PlayerId;
  name: string;
  role: 'player' | 'presenter';
  isHost: boolean;
  connected: boolean;
  watching: boolean;
  team: TeamId | null;
};
export type RoundConfigView = {
  difficulty: Difficulty;
  timerSec: number | null;
  effectiveTimerSec: number;
  pairKind: 'random' | 'custom';
  pair: ArticlePair | null;
};
export type SettingsView = {
  mode: Mode;
  roundCount: number;
  perRound: boolean;
  rounds: RoundConfigView[];
  turnSec: TurnSec;
};
export type BoardRow = {
  playerId: PlayerId;
  steps: number;
  arrived: boolean;
  dropped: boolean;
  current: string | null;
  route: string[] | null;
};
export type RelayView = {
  current: string;
  route: string[];
  trail: string[];
  steps: number;
  turnOrder: PlayerId[];
  turnPlayerId: PlayerId;
  turnEndsAt: number;
  suggestions: { playerId: PlayerId; title: string }[];
};
export type RoundView = {
  index: number;
  difficulty: Difficulty;
  timerSec: number;
  pair: ArticlePair;
  backAllowed: boolean;
  introEndsAt: number;
  endsAt: number | null;
  me: { route: string[]; trail: string[]; arrived: boolean } | null;
  board: BoardRow[];
  relay: RelayView | null;
};
export type ClientView = {
  serverNow: number;
  code: string;
  phase: Phase;
  you: {
    id: PlayerId;
    isHost: boolean;
    role: 'player' | 'presenter';
    participating: boolean;
  };
  players: PlayerView[];
  settings: SettingsView;
  startBlocked: RejectReason | null;
  round: RoundView | null;
  /** Route titles only for the round on the result screen; see `outcomesView`. */
  outcomes: RoundOutcome[];
  session: SessionResult;
};

const ROUND_PHASES: readonly Phase[] = ['intro', 'playing'];

/** A route without its titles: the step count and the arrival are what a screen counts. */
function countsOnly(record: RouteRecord): RouteRecord {
  return { ...record, route: [] };
}

function withoutTitles(outcome: RoundOutcome): RoundOutcome {
  return {
    ...outcome,
    routes: Object.fromEntries(
      Object.entries(outcome.routes).map(([id, record]) => [id, countsOnly(record)]),
    ),
    relayRoute: outcome.relayRoute === null ? null : countsOnly(outcome.relayRoute),
  };
}

/**
 * The finished rounds, for the screens that draw them. Route titles are the bulk of a view, and
 * only the round on the result screen shows them: earlier rounds, and every round on the final
 * screen, come with step counts but empty routes.
 */
function outcomesView(state: SessionState): RoundOutcome[] {
  if (state.phase === 'round-result')
    return state.history.map((outcome, index) =>
      index === state.history.length - 1 ? outcome : withoutTitles(outcome),
    );
  if (state.phase === 'final') return state.history.map(withoutTitles);
  return [];
}

export function selectView(state: SessionState, viewerId: PlayerId, now: number): ClientView {
  const viewer = state.players.find((p) => p.id === viewerId);
  const round = ROUND_PHASES.includes(state.phase) ? state.round : null;
  const isHost = viewerId === state.hostId;
  const role = viewer?.role ?? 'player';
  const participating =
    round !== null
      ? round.participants.includes(viewerId)
      : role === 'player' && viewer?.watching === false && viewer.disconnectedAt === null;
  return {
    serverNow: now,
    code: state.code,
    phase: state.phase,
    you: { id: viewerId, isHost, role, participating },
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      isHost: p.id === state.hostId,
      connected: p.disconnectedAt === null,
      watching: p.watching,
      team: p.team,
    })),
    settings: settingsView(state, isHost),
    startBlocked: startBlockedReason(state),
    round: round === null ? null : roundView(state, round, viewerId),
    outcomes: outcomesView(state),
    session: sessionResult(state),
  };
}

function settingsView(state: SessionState, isHost: boolean): SettingsView {
  const { mode, roundCount, perRound, rounds, turnSec } = state.settings;
  const roundView = (config: RoundConfig): RoundConfigView => ({
    difficulty: config.difficulty,
    timerSec: config.timerSec,
    effectiveTimerSec: config.timerSec ?? defaultTimerSec(mode, config.difficulty),
    pairKind: config.pair === null ? 'random' : 'custom',
    pair: isHost ? config.pair : null,
  });
  return { mode, roundCount, perRound, rounds: rounds.map(roundView), turnSec };
}

function roundView(state: SessionState, round: RoundState, viewerId: PlayerId): RoundView {
  const mode = state.settings.mode;
  const mine = round.travelers[viewerId];
  const teamOf = (id: PlayerId): TeamId | null =>
    state.players.find((p) => p.id === id)?.team ?? null;
  const viewerTeam = teamOf(viewerId);
  // In Balapan the articles stay hidden so nobody copies a route; a participant who has already
  // arrived can no longer copy anything, so they may watch where the others are.
  const watchesArticles =
    mode === 'balapan' &&
    round.participants.includes(viewerId) &&
    !round.dropped.includes(viewerId) &&
    mine?.arrivedAt != null;
  return {
    index: round.index,
    difficulty: round.difficulty,
    timerSec: round.timerSec,
    pair: round.pair,
    backAllowed: round.backAllowed,
    introEndsAt: round.introEndsAt,
    endsAt: round.endsAt,
    me:
      mine === undefined
        ? null
        : { route: mine.route, trail: mine.trail, arrived: mine.arrivedAt !== null },
    board:
      round.relay !== null
        ? []
        : round.participants.map((id): BoardRow => {
            const traveler = round.travelers[id];
            const route = traveler?.route ?? [];
            const own = id === viewerId;
            const arrived = traveler?.arrivedAt != null;
            // Tim Lawan Waktu works together: every article is open to everyone. In Tim Lawan Tim
            // that holds for team-mates only; a viewer without a team sees both teams as opponents.
            const sharedArticle =
              mode === 'tim-lawan-waktu' ||
              (mode === 'tim-lawan-tim' && viewerTeam !== null && teamOf(id) === viewerTeam);
            return {
              playerId: id,
              steps: Math.max(route.length - 1, 0),
              arrived,
              dropped: round.dropped.includes(id),
              current:
                own || sharedArticle || watchesArticles ? (route[route.length - 1] ?? null) : null,
              route: own || (sharedArticle && arrived) ? route : null,
            };
          }),
    relay: round.relay === null ? null : relayView(round.relay),
  };
}

function relayView(relay: RelayState): RelayView {
  const route = relay.traveler.route;
  return {
    current: route[route.length - 1] ?? '',
    route,
    trail: relay.traveler.trail,
    steps: route.length - 1,
    turnOrder: relay.turnOrder,
    // A round starts with at least one participant, and every participant has a place in the order.
    turnPlayerId: relay.turnOrder[relay.turnIndex]!,
    turnEndsAt: relay.turnEndsAt,
    suggestions: Object.entries(relay.suggestions).map(([playerId, title]) => ({
      playerId,
      title,
    })),
  };
}
