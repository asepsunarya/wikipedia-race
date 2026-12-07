import { normalizeTitle } from '../titles/titles.js';
import { MAX_STEPS_PER_ROUND } from './defaults.js';
import type { Move, RejectReason, Traveler } from './types.js';

/** One step of a traveler: a link, or Back along the trail; never more than the round allows. */
export function travel(
  traveler: Traveler,
  move: Move,
  backAllowed: boolean,
): { traveler: Traveler } | { reason: RejectReason } {
  if (traveler.route.length - 1 >= MAX_STEPS_PER_ROUND) return { reason: 'step-limit' };
  if (move.via === 'back') {
    if (!backAllowed) return { reason: 'back-disabled' };
    const trail = traveler.trail.slice(0, -1);
    const previous = trail[trail.length - 1];
    if (previous === undefined) return { reason: 'nothing-to-go-back' };
    return { traveler: { ...traveler, route: [...traveler.route, previous], trail } };
  }
  const title = normalizeTitle(move.toTitle);
  return {
    traveler: { ...traveler, route: [...traveler.route, title], trail: [...traveler.trail, title] },
  };
}
