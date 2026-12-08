import { backAllowedBy, defaultTimerSec } from './defaults.js';
import { hintsAllowed, startBlockedReason } from './round.js';
import { sessionResult } from './scoring.js';
import { canSeeArticleOf, sharesArticleWith } from './visibility.js';
import type { SessionResult } from './scoring.js';
import type {
  AdvanceState,
  ArticlePair,
  BackRule,
  Capacity,
  Difficulty,
  FindRule,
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
  TeamPlay,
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
  back: BackRule;
  /** What `back` comes to at this difficulty. */
  backAllowed: boolean;
  find: FindRule;
  /** How many articles the round forbids; which ones is the host's to see until the round starts. */
  bannedCount: number;
  banned: string[];
};
export type SettingsView = {
  mode: Mode;
  roundCount: number;
  perRound: boolean;
  rounds: RoundConfigView[];
  turnSec: TurnSec;
  teamPlay: TeamPlay;
  /** The theme random pairs come from, by id and by name; null is Campuran. */
  theme: { id: string; name: string } | null;
  /** Balapan only: whether a player may take a hint; kept, unused, in the other modes. */
  hints: boolean;
  /** How many players the room seats. */
  capacity: Capacity;
  /** Whether a round's result moves on by itself. */
  autoAdvance: boolean;
};
export type BoardRow = {
  playerId: PlayerId;
  steps: number;
  arrived: boolean;
  /** The order of arrival, the first to arrive being 1; null while underway. */
  place: number | null;
  dropped: boolean;
  /** Balapan: the player took this round's hint. Which link it was is never in a view. */
  hinted: boolean;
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
/** A team's relay as the big screen shows it: titles and the turn, never the suggestions. */
export type TeamRelayStage = {
  current: string;
  route: string[];
  turnPlayerId: PlayerId;
  turnEndsAt: number;
  suggestionCount: number;
};
/**
 * One team of the team relay as anyone may see it: its steps and whether it has arrived.
 * `stage` is filled for the presenter only.
 */
export type TeamRelayView = {
  team: TeamId;
  steps: number;
  arrived: boolean;
  stage: TeamRelayStage | null;
};
export type RoundView = {
  index: number;
  difficulty: Difficulty;
  timerSec: number;
  pair: ArticlePair;
  backAllowed: boolean;
  /** False when the round forbids the browser's find-in-page; the screens switch its shortcuts off. */
  findAllowed: boolean;
  /** The articles nobody may open this round, the same list for every viewer. */
  banned: string[];
  /** Whether this round offers the hint: Balapan, with the host's setting on. */
  hints: boolean;
  introEndsAt: number;
  endsAt: number | null;
  me: { route: string[]; trail: string[]; arrived: boolean } | null;
  board: BoardRow[];
  /** Estafet: the room's relay. Team relay: the relay of the viewer's own team, if they have one. */
  relay: RelayView | null;
  /** Team relay only: both teams, team A first. */
  teamRelays: TeamRelayView[] | null;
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
  /** The countdown of "Lanjut otomatis" at a round's result, the same for every viewer. */
  advance: AdvanceState | null;
};

const ROUND_PHASES: readonly Phase[] = ['intro', 'playing'];
const TEAMS: readonly TeamId[] = ['a', 'b'];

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
    teamRoutes:
      outcome.teamRoutes === null
        ? null
        : { a: countsOnly(outcome.teamRoutes.a), b: countsOnly(outcome.teamRoutes.b) },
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

/** What every viewer of one state is given alike. */
type SharedView = Pick<ClientView, 'players' | 'startBlocked' | 'outcomes' | 'session'>;

/**
 * The shared part of the views of one state, worked out once however many members the state is
 * sent to. A state is never changed in place, so what was derived from it stays true.
 */
const sharedViews = new WeakMap<SessionState, SharedView>();

function sharedView(state: SessionState): SharedView {
  const known = sharedViews.get(state);
  if (known !== undefined) return known;
  const shared: SharedView = {
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      isHost: p.id === state.hostId,
      connected: p.disconnectedAt === null,
      watching: p.watching,
      team: p.team,
    })),
    startBlocked: startBlockedReason(state),
    outcomes: outcomesView(state),
    session: sessionResult(state),
  };
  sharedViews.set(state, shared);
  return shared;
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
  const shared = sharedView(state);
  return {
    serverNow: now,
    code: state.code,
    phase: state.phase,
    you: { id: viewerId, isHost, role, participating },
    players: shared.players,
    settings: settingsView(state, isHost),
    startBlocked: shared.startBlocked,
    round: round === null ? null : roundView(state, round, viewerId),
    outcomes: shared.outcomes,
    session: shared.session,
    advance: state.phase === 'round-result' ? state.advance : null,
  };
}

function settingsView(state: SessionState, isHost: boolean): SettingsView {
  const { mode, roundCount, perRound, rounds, turnSec, teamPlay, theme, hints, capacity } =
    state.settings;
  const roundView = (config: RoundConfig): RoundConfigView => ({
    difficulty: config.difficulty,
    timerSec: config.timerSec,
    effectiveTimerSec: config.timerSec ?? defaultTimerSec(mode, config.difficulty, teamPlay),
    pairKind: config.pair === null ? 'random' : 'custom',
    pair: isHost ? config.pair : null,
    back: config.back,
    backAllowed: backAllowedBy(config),
    find: config.find,
    bannedCount: config.banned.length,
    banned: isHost ? config.banned : [],
  });
  return {
    mode,
    roundCount,
    perRound,
    rounds: rounds.map(roundView),
    turnSec,
    teamPlay,
    theme: theme === null ? null : { id: theme, name: state.themeName ?? theme },
    hints,
    capacity,
    autoAdvance: state.settings.autoAdvance,
  };
}

function roundView(state: SessionState, round: RoundState, viewerId: PlayerId): RoundView {
  const viewer = state.players.find((p) => p.id === viewerId);
  const mine = round.travelers[viewerId];
  const viewerTeam = viewer?.team ?? null;
  return {
    index: round.index,
    difficulty: round.difficulty,
    timerSec: round.timerSec,
    pair: round.pair,
    backAllowed: round.backAllowed,
    findAllowed: round.findAllowed,
    banned: round.banned,
    hints: hintsAllowed(state),
    introEndsAt: round.introEndsAt,
    endsAt: round.endsAt,
    me:
      mine === undefined
        ? null
        : { route: mine.route, trail: mine.trail, arrived: mine.arrivedAt !== null },
    board:
      round.relay !== null || round.teamRelays !== null
        ? []
        : round.participants.map((id): BoardRow => {
            const traveler = round.travelers[id];
            const route = traveler?.route ?? [];
            const own = id === viewerId;
            const arrived = traveler?.arrivedAt != null;
            const place = round.arrivals.indexOf(id);
            return {
              playerId: id,
              steps: Math.max(route.length - 1, 0),
              arrived,
              place: place === -1 ? null : place + 1,
              dropped: round.dropped.includes(id),
              hinted: round.hinted.includes(id),
              current: canSeeArticleOf(state, viewerId, id)
                ? (route[route.length - 1] ?? null)
                : null,
              route: own || (sharesArticleWith(state, viewerId, id) && arrived) ? route : null,
            };
          }),
    relay:
      round.relay !== null
        ? relayView(round.relay)
        : round.teamRelays !== null && viewerTeam !== null
          ? relayView(round.teamRelays[viewerTeam])
          : null,
    teamRelays:
      round.teamRelays === null
        ? null
        : TEAMS.map((team) =>
            teamRelayView(team, round.teamRelays![team], viewer?.role === 'presenter'),
          ),
  };
}

/**
 * A team of the team relay for someone outside it. A rival, and a watcher without a team, get
 * the step count and the arrival. The presenter's screen is the room's: it also shows where
 * each team stands, the way it came and whose turn it is, but no suggestion.
 */
function teamRelayView(team: TeamId, relay: RelayState, onStage: boolean): TeamRelayView {
  const route = relay.traveler.route;
  return {
    team,
    steps: route.length - 1,
    arrived: relay.traveler.arrivedAt !== null,
    stage: onStage
      ? {
          current: route[route.length - 1] ?? '',
          route,
          turnPlayerId: relay.turnOrder[relay.turnIndex]!,
          turnEndsAt: relay.turnEndsAt,
          suggestionCount: Object.keys(relay.suggestions).length,
        }
      : null,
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
