import {
  CAPACITY_OPTIONS,
  INTRO_MS,
  addPlayer,
  applyMove,
  createSession,
  selectView,
  startRound,
  tick,
  updateSettings,
} from '@wiki-sprint/shared';
import type { Capacity, EngineResult, MoveResult, SessionState } from '@wiki-sprint/shared';

/**
 * What one room costs the server at each size: the bytes of one view and the time to build and
 * serialise a view for every member, which is what one broadcast is. Nothing is sent anywhere;
 * the numbers are the engine's and JSON's, on this machine.
 *
 *   npx tsx --tsconfig tsconfig.base.json scripts/measure-room-load.ts
 */
const T0 = 1_000_000;
const PAIR = { start: 'Nasi goreng', target: 'Gunung Bromo' };
const STOPS = ['Indonesia', 'Jawa Timur', 'Kabupaten Probolinggo', 'Taman Nasional Bromo Tengger'];
const FAN_OUT_RUNS = 30;
const rng = (): number => 0.5;

function ok<R extends EngineResult | MoveResult>(result: R): SessionState {
  if (!result.ok) throw new Error(`engine refused: ${result.reason}`);
  return result.state;
}

function room(players: number, capacity: Capacity): SessionState {
  let state = createSession('LOAD', { id: playerId(0), name: playerName(0) }, T0);
  state = ok(updateSettings(state, playerId(0), { ...state.settings, capacity }, rng));
  for (let i = 1; i < players; i += 1)
    state = ok(addPlayer(state, { id: playerId(i), name: playerName(i) }, T0 + i, rng));
  return state;
}

/** Ids as long as the server's own, so a view weighs what it does in a real room. */
function playerId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function playerName(index: number): string {
  return `Pemain nomor ${String(index + 1).padStart(3, '0')}`;
}

/** A round in play: everyone a few steps in, every third player already at the target. */
function playing(lobby: SessionState): SessionState {
  let state = tick(ok(startRound(lobby, lobby.hostId, PAIR, T0, rng)), T0 + INTRO_MS);
  const now = T0 + INTRO_MS + 30_000;
  state.round?.participants.forEach((id, index) => {
    const stops = STOPS.slice(0, 1 + (index % STOPS.length));
    for (const title of index % 3 === 0 ? [...stops, PAIR.target] : stops)
      state = ok(applyMove(state, id, { via: 'link', toTitle: title }, now + index));
  });
  return state;
}

/** The round over: whoever is still underway is cut off by the clock. */
function finished(state: SessionState): SessionState {
  return tick(state, (state.round?.endsAt ?? T0) + 1);
}

function viewBytes(state: SessionState, viewerId: string): number {
  return Buffer.byteLength(JSON.stringify(selectView(state, viewerId, T0)));
}

/** The median time to build and serialise one view for every member of the room. */
function fanOutMs(state: SessionState): number {
  const runs: number[] = [];
  for (let run = 0; run < FAN_OUT_RUNS; run += 1) {
    const before = performance.now();
    for (const player of state.players) JSON.stringify(selectView(state, player.id, T0 + run));
    runs.push(performance.now() - before);
  }
  runs.sort((x, y) => x - y);
  return runs[Math.floor(runs.length / 2)] ?? 0;
}

const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

for (const capacity of CAPACITY_OPTIONS) {
  const lobby = room(capacity, capacity);
  const round = playing(lobby);
  const result = finished(round);
  const racer = playerId(1);
  console.log(
    [
      `${String(capacity).padStart(3)} pemain`,
      `view lobi ${kb(viewBytes(lobby, racer))}`,
      `view main ${kb(viewBytes(round, racer))}`,
      `view hasil ronde ${kb(viewBytes(result, racer))}`,
      `satu siaran saat main ${fanOutMs(round).toFixed(2)} ms`,
      `satu siaran hasil ronde ${fanOutMs(result).toFixed(2)} ms`,
      `total siaran saat main ${kb(viewBytes(round, racer) * capacity)}`,
    ].join(' | '),
  );
}
