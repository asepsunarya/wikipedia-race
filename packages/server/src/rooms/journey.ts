import { JOURNEY_POSITIONS_MAX } from '@wiki-sprint/shared';
import type { Journey, JourneyPosition, PlayerId, ScrollMessage } from '@wiki-sprint/shared';

/** Numbers kept of one reading position: step, time, block, and the offset in thousandths. */
const FIELDS = 4;
const OFFSET_SCALE = 1_000;
const FIRST_POSITIONS = 64;

/**
 * Reading positions one room keeps of a round, over all its players: what twenty players may
 * fill at the full cap each, about half a megabyte. A larger room shares it out.
 */
export const ROOM_POSITIONS_BUDGET = 20 * JOURNEY_POSITIONS_MAX;

/** How many reading positions are kept of each player in a round with this many participants. */
export function positionsCap(participants: number): number {
  return Math.min(
    JOURNEY_POSITIONS_MAX,
    Math.floor(ROOM_POSITIONS_BUDGET / Math.max(participants, 1)),
  );
}

type Track = {
  /** When each step after the start was made, and whether it was Back. */
  moves: { atMs: number; back: boolean }[];
  /** Reading positions packed four numbers each, so a full track costs a few kilobytes. */
  packed: Int32Array;
  count: number;
};

/**
 * What the room keeps of its most recent round so one player's journey can be replayed after
 * it: when each of their steps was made, and where they were reading. It lives beside the
 * session state, never in it, and is emptied when another round starts.
 */
export class JourneyLog {
  private readonly tracks = new Map<PlayerId, Track>();

  clear(): void {
    this.tracks.clear();
  }

  /** A step the engine accepted; the engine caps how many a round can have. */
  moved(playerId: PlayerId, atMs: number, back: boolean): void {
    this.track(playerId).moves.push({ atMs: elapsed(atMs), back });
  }

  /**
   * Keeps a reading position; false once the player's round is full and it was dropped. `cap`
   * is how many are kept of one player, never more than the protocol's own limit.
   */
  read(
    playerId: PlayerId,
    atMs: number,
    position: ScrollMessage,
    cap: number = JOURNEY_POSITIONS_MAX,
  ): boolean {
    const track = this.track(playerId);
    const limit = Math.min(cap, JOURNEY_POSITIONS_MAX);
    if (track.count >= limit) return false;
    if (track.count * FIELDS === track.packed.length) {
      const room = Math.min(Math.max(track.count * 2, FIRST_POSITIONS), limit);
      const grown = new Int32Array(room * FIELDS);
      grown.set(track.packed);
      track.packed = grown;
    }
    track.packed.set(
      [position.step, elapsed(atMs), position.block, Math.round(position.offset * OFFSET_SCALE)],
      track.count * FIELDS,
    );
    track.count += 1;
    return true;
  }

  /** How many reading positions are kept of a player. */
  positionCount(playerId: PlayerId): number {
    return this.tracks.get(playerId)?.count ?? 0;
  }

  /**
   * The journey along `route`, the player's titles from the round's outcome. A step whose time
   * was not kept takes the time of the step before it.
   */
  journey(playerId: PlayerId, route: string[]): Journey {
    const track = this.tracks.get(playerId);
    let atMs = 0;
    const steps = route.map((title, index) => {
      const move = index === 0 ? undefined : track?.moves[index - 1];
      atMs = Math.max(atMs, move?.atMs ?? 0);
      return move?.back === true ? { title, atMs, back: true as const } : { title, atMs };
    });
    const positions: JourneyPosition[] = [];
    for (let index = 0; index < (track?.count ?? 0); index++) {
      const [step, at, block, offset] = track!.packed.subarray(
        index * FIELDS,
        (index + 1) * FIELDS,
      );
      positions.push({ step: step!, atMs: at!, block: block!, offset: offset! / OFFSET_SCALE });
    }
    return { steps, positions };
  }

  private track(playerId: PlayerId): Track {
    let track = this.tracks.get(playerId);
    if (track === undefined) {
      track = { moves: [], packed: new Int32Array(0), count: 0 };
      this.tracks.set(playerId, track);
    }
    return track;
  }
}

function elapsed(atMs: number): number {
  return Math.max(0, Math.round(atMs));
}
