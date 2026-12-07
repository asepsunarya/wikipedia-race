import type { FastifyBaseLogger } from 'fastify';
import { effectiveRoundConfig, sessionResult } from '@wiki-sprint/shared';
import type { PlayerId, RoundOutcome, SessionState } from '@wiki-sprint/shared';
import type { Database } from '../storage/database.js';
import { inTransaction } from '../storage/database.js';

export const HISTORY_LIMIT = 20;

export type HistoryDeps = { now: () => number; newId: () => string; log: FastifyBaseLogger };

/** Which signed-in user sits in a seat, if any. */
export type UserOf = (playerId: PlayerId) => string | null;

type Recording = { sessionId: string; rounds: number; ended: boolean } | 'failed';

export type SessionSummary = {
  id: string;
  roomCode: string;
  startedAt: number;
  endedAt: number | null;
  mode: string;
  teamPlay: string;
  themeId: string | null;
  roundCount: number;
  roundsPlayed: number;
  players: number;
};

/**
 * Writes what a room has finished to the database: a row when a session starts, one per round
 * as it ends, and the result when the session reaches its final screen. It is told the room's
 * state after every change and works out what is new. A write that fails is logged once and the
 * rest of that session is left unrecorded; the game never hears of it.
 */
export class HistoryRecorder {
  private readonly rooms = new Map<string, Recording>();

  constructor(
    private readonly db: Database,
    private readonly deps: HistoryDeps,
  ) {}

  record(state: SessionState, userOf: UserOf): void {
    const recording = this.rooms.get(state.code);
    if (state.phase === 'lobby') {
      // Back in the lobby: whatever is played next is a new session.
      if (recording !== undefined) this.rooms.delete(state.code);
      return;
    }
    if (recording === 'failed') return;
    const upToDate =
      recording !== undefined &&
      recording.rounds === state.history.length &&
      (recording.ended || state.phase !== 'final');
    if (upToDate) return;
    try {
      this.rooms.set(
        state.code,
        inTransaction(this.db, () => this.write(state, recording, userOf)),
      );
    } catch (error) {
      this.rooms.set(state.code, 'failed');
      this.deps.log.error({ err: error, code: state.code }, 'history.failed');
    }
  }

  /** The room is gone; a session it left unfinished keeps its rounds and no end. */
  forget(code: string): void {
    this.rooms.delete(code);
  }

  private write(
    state: SessionState,
    recording: Exclude<Recording, 'failed'> | undefined,
    userOf: UserOf,
  ): Exclude<Recording, 'failed'> {
    const now = this.deps.now();
    const { settings } = state;
    const sessionId = recording?.sessionId ?? this.deps.newId();
    if (recording === undefined)
      this.db
        .prepare(
          `INSERT INTO game_sessions
             (id, room_code, started_at, mode, team_play, theme_id, hints, round_count, host_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          sessionId,
          state.code,
          now,
          settings.mode,
          settings.teamPlay,
          settings.theme,
          settings.hints ? 1 : 0,
          settings.roundCount,
          userOf(state.hostId),
        );
    for (const outcome of state.history.slice(recording?.rounds ?? 0))
      this.writeRound(sessionId, state, outcome, now);
    this.writePlayers(sessionId, state, userOf);
    const ended = state.phase === 'final';
    // The host may change the theme, the hints and the round count between rounds.
    this.db
      .prepare(
        `UPDATE game_sessions SET theme_id = ?, hints = ?, round_count = ?, ended_at = ?, final_result = ?
         WHERE id = ?`,
      )
      .run(
        settings.theme,
        settings.hints ? 1 : 0,
        settings.roundCount,
        ended ? now : null,
        ended ? JSON.stringify(sessionResult(state)) : null,
        sessionId,
      );
    return { sessionId, rounds: state.history.length, ended };
  }

  private writeRound(
    sessionId: string,
    state: SessionState,
    outcome: RoundOutcome,
    now: number,
  ): void {
    const timerSec =
      state.round?.index === outcome.index
        ? state.round.timerSec
        : effectiveRoundConfig(state.settings, outcome.index).timerSec;
    this.db
      .prepare(
        `INSERT INTO game_rounds
           (session_id, round_index, start_title, target_title, difficulty, timer_sec, ended_at, outcome)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionId,
        outcome.index,
        outcome.pair.start,
        outcome.pair.target,
        outcome.difficulty,
        timerSec,
        now,
        JSON.stringify(outcome),
      );
  }

  private writePlayers(sessionId: string, state: SessionState, userOf: UserOf): void {
    const upsert = this.db.prepare(
      `INSERT INTO game_players (session_id, player_id, display_name, user_id) VALUES (?, ?, ?, ?)
       ON CONFLICT (session_id, player_id) DO UPDATE SET
         display_name = excluded.display_name,
         user_id = coalesce(excluded.user_id, game_players.user_id)`,
    );
    for (const player of state.players)
      if (player.role === 'player')
        upsert.run(sessionId, player.id, player.name, userOf(player.id));
  }
}

/** The sessions a user hosted, newest first: enough to list them, not the rounds themselves. */
export function hostedSessions(db: Database, userId: string): SessionSummary[] {
  const rows = db
    .prepare(
      `SELECT s.id, s.room_code, s.started_at, s.ended_at, s.mode, s.team_play, s.theme_id,
              s.round_count,
              (SELECT count(*) FROM game_rounds r WHERE r.session_id = s.id) AS rounds_played,
              (SELECT count(*) FROM game_players p WHERE p.session_id = s.id) AS players
       FROM game_sessions s WHERE s.host_user_id = ?
       ORDER BY s.started_at DESC, s.rowid DESC LIMIT ?`,
    )
    .all(userId, HISTORY_LIMIT);
  return rows.map((row) => ({
    id: String(row.id),
    roomCode: String(row.room_code),
    startedAt: Number(row.started_at),
    endedAt: row.ended_at === null ? null : Number(row.ended_at),
    mode: String(row.mode),
    teamPlay: String(row.team_play),
    themeId: row.theme_id === null ? null : String(row.theme_id),
    roundCount: Number(row.round_count),
    roundsPlayed: Number(row.rounds_played),
    players: Number(row.players),
  }));
}
