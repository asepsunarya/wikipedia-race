import type { PlayerId, RoundState, SessionState, TeamId } from './types.js';

/** The round while it is on the players' screens: its intro and its play, with one article each. */
function soloRound(state: SessionState): RoundState | null {
  const round = state.phase === 'intro' || state.phase === 'playing' ? state.round : null;
  return round === null || round.relay !== null || round.teamRelays !== null ? null : round;
}

function teamOf(state: SessionState, id: PlayerId): TeamId | null {
  return state.players.find((p) => p.id === id)?.team ?? null;
}

/**
 * Whether the viewer sits the round under way out by a choice the room saw: a seated player
 * marked as watching, which is only done in the lobby and between rounds, so the mark is older
 * than the round and they are not one of its participants. They have no race of their own to
 * copy a route into, so the round is open to them. Someone who joins or comes back once the
 * round is on is not marked and stays outside: joining takes no one's consent, and a racing
 * player could do it on a second device. A presenter screen is read by the whole room and is
 * not one of them; neither is a participant who dropped.
 */
function sitsOut(state: SessionState, viewerId: PlayerId): boolean {
  const viewer = state.players.find((p) => p.id === viewerId);
  return (
    state.round !== null &&
    viewer?.role === 'player' &&
    viewer.watching &&
    !state.round.participants.includes(viewerId)
  );
}

/**
 * Whether the viewer reads along with the target from the start of the round. Tim Lawan Waktu
 * works together: every article is open to everyone. In Tim Lawan Tim that holds for team-mates
 * and for whoever was marked as watching it, who reads along with both teams; a participant sees the
 * other team as opponents, and so does a presenter screen.
 */
export function sharesArticleWith(
  state: SessionState,
  viewerId: PlayerId,
  targetId: PlayerId,
): boolean {
  const mode = state.settings.mode;
  if (mode === 'tim-lawan-waktu') return true;
  if (mode !== 'tim-lawan-tim') return false;
  if (sitsOut(state, viewerId)) return true;
  const viewerTeam = teamOf(state, viewerId);
  return viewerTeam !== null && teamOf(state, targetId) === viewerTeam;
}

/**
 * In Balapan the articles stay hidden so nobody copies a route; a participant who has already
 * arrived can no longer copy anything, so they may watch where the others are. Whoever sits the
 * round out may too, from its start.
 */
function arrivedInBalapan(state: SessionState, round: RoundState, viewerId: PlayerId): boolean {
  return (
    state.settings.mode === 'balapan' &&
    round.participants.includes(viewerId) &&
    !round.dropped.includes(viewerId) &&
    round.travelers[viewerId]?.arrivedAt != null
  );
}

/**
 * Whether the viewer is given the title of the article the target has open in the round under
 * way. The view and the live-watching relay both ask here, so neither shows more than the other.
 * The relays have one shared article and are not asked about here.
 */
export function canSeeArticleOf(
  state: SessionState,
  viewerId: PlayerId,
  targetId: PlayerId,
): boolean {
  const round = soloRound(state);
  if (round === null || !round.participants.includes(targetId)) return false;
  return (
    viewerId === targetId ||
    sharesArticleWith(state, viewerId, targetId) ||
    arrivedInBalapan(state, round, viewerId) ||
    sitsOut(state, viewerId)
  );
}

/** Whether the player is moving through articles right now: in play, not arrived, not dropped. */
export function isRacing(state: SessionState, playerId: PlayerId): boolean {
  const round = state.phase === 'playing' ? soloRound(state) : null;
  if (round === null || round.dropped.includes(playerId)) return false;
  const traveler = round.travelers[playerId];
  return traveler !== undefined && traveler.arrivedAt === null;
}
