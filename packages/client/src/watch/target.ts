import { sameTitle } from '@wiki-sprint/shared';
import type { ClientView, PlayerId, PlayerView, RoundView } from '@wiki-sprint/shared';

type Rng = () => number;

/**
 * The players this screen may watch live: exactly those still racing whose current article the
 * view already gives, and who are connected. Nothing is decided here that the view did not.
 */
export function watchable(round: RoundView, players: PlayerView[], youId: PlayerId): PlayerId[] {
  return round.board
    .filter((row) => row.playerId !== youId && row.current !== null)
    .filter((row) => !row.arrived && !row.dropped)
    .filter((row) => players.some((p) => p.id === row.playerId && p.connected))
    .map((row) => row.playerId);
}

/** One of the candidates at random; with `except`, another one whenever there is another. */
export function pickTarget(
  candidates: PlayerId[],
  rng: Rng,
  except: PlayerId | null = null,
): PlayerId | null {
  const others = candidates.filter((id) => id !== except);
  const pool = others.length > 0 ? others : candidates;
  return pool[Math.min(Math.floor(rng() * pool.length), pool.length - 1)] ?? null;
}

/** Stays with the player being watched while they can be; otherwise moves to a random other. */
export function followTarget(
  current: PlayerId | null,
  candidates: PlayerId[],
  rng: Rng,
): PlayerId | null {
  return current !== null && candidates.includes(current) ? current : pickTarget(candidates, rng);
}

/** One article a watched player was seen on, with their step count there. */
export type Sighting = { step: number; title: string };
/** What this screen has seen of each player's way so far, in one round. */
export type Sightings = { round: number; routes: Record<PlayerId, Sighting[]> };

export const NO_SIGHTINGS: Sightings = { round: -1, routes: {} };

/**
 * Adds what the view shows of the other players' articles to what was seen before. The view
 * gives only the article a player has open now, so their way is whatever this screen saw pass;
 * a new round starts over, and outside play nothing is kept.
 */
export function observe(seen: Sightings, view: ClientView): Sightings {
  const round = view.phase === 'playing' ? view.round : null;
  // A relay has one shared article and no board of players to watch.
  if (round === null || round.relay !== null) return NO_SIGHTINGS;
  const routes = seen.round === round.index ? seen.routes : {};
  let next = routes;
  for (const row of round.board) {
    if (row.playerId === view.you.id || row.current === null) continue;
    const route = routes[row.playerId] ?? [];
    if (route.at(-1)?.step === row.steps) continue;
    next = { ...next, [row.playerId]: [...route, { step: row.steps, title: row.current }] };
  }
  return next === seen.routes && seen.round === round.index
    ? seen
    : { round: round.index, routes: next };
}

/** A stretch of a route this screen did not see. */
export const GAP = null;

/**
 * A watched player's way as far as it is known: the start, then every article seen, with a gap
 * wherever steps passed unseen.
 */
export function knownRoute(start: string, route: Sighting[]): (string | typeof GAP)[] {
  const known: (string | typeof GAP)[] = [];
  let at = -1;
  for (const sighting of [{ step: 0, title: start }, ...route]) {
    if (sighting.step <= at) continue;
    if (sighting.step > at + 1) known.push(GAP);
    known.push(sighting.title);
    at = sighting.step;
  }
  return known;
}

/**
 * Whether the step that led to `step` looks like Back: the player is again on the article they
 * were on two steps before, as far as it was seen; step 0 is always the start article. Back and
 * a link to that same article cannot be told apart.
 */
export function wentBack(start: string, route: Sighting[], step: number, title: string): boolean {
  const before = step === 2 ? start : route.find((sighting) => sighting.step === step - 2)?.title;
  return before !== undefined && sameTitle(before, title);
}
