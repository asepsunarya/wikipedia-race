import { useCallback } from 'react';
import type { ClientView, PlayerId, PlayerView, TeamId } from '@wiki-sprint/shared';
import { TEAMS, TeamHead } from '../../components/Team';
import { useSession } from '../../state/store';
import { t, teamNoticeText } from '../../text/id';

/** Sends a team move; a refusal shows as the screen's notice. */
export function useSetTeam(): (targetId: PlayerId, team: TeamId) => void {
  const send = useSession((s) => s.send);
  return useCallback(
    (targetId, team) => void send('team:set', { targetId, team }, { explain: teamNoticeText }),
    [send],
  );
}

const otherTeam = (team: TeamId): TeamId => (team === 'a' ? 'b' : 'a');

function MemberActions({
  player,
  team,
  view,
  onSetTeam,
}: {
  player: PlayerView;
  team: TeamId;
  view: ClientView;
  onSetTeam: (targetId: PlayerId, team: TeamId) => void;
}) {
  const send = useSession((s) => s.send);
  const self = player.id === view.you.id;
  const lobby = view.phase === 'lobby';
  const to = t.teams.names[otherTeam(team)];
  // The engine lets a player move themselves in the lobby, and the host move anyone in the
  // lobby and between rounds; the big screen keeps the lobby's watch toggle off, as before.
  const moveSelf = self && lobby;
  const moveOther = !moveSelf && view.you.isHost && (lobby || view.phase === 'round-result');
  const watch = lobby && view.you.role === 'player' && (self || view.you.isHost);
  if (!moveSelf && !moveOther && !watch) return null;
  return (
    <div className="team-actions">
      {watch && (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() =>
            void send('player:watch', { targetId: player.id, watching: !player.watching })
          }
        >
          {player.watching ? t.lobby.unwatch : t.lobby.watch}
        </button>
      )}
      {(moveSelf || moveOther) && (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          aria-label={moveSelf ? t.teams.switchSelfTo(to) : t.teams.moveLabel(player.name, to)}
          onClick={() => onSetTeam(player.id, otherTeam(team))}
        >
          {moveSelf ? t.teams.switchSelf : t.teams.moveTo(to)}
        </button>
      )}
    </div>
  );
}

/**
 * The two teams side by side like two platforms on a station board (stacked when there is no
 * room), each with its players and, where the engine allows a move, the control for it.
 */
export function TeamColumns({
  view,
  onSetTeam,
}: {
  view: ClientView;
  onSetTeam: (targetId: PlayerId, team: TeamId) => void;
}) {
  const players = view.players.filter((p) => p.role === 'player');
  return (
    <div className="team-columns">
      <div className="team-grid">
        {TEAMS.map((team) => {
          const members = players.filter((p) => p.team === team);
          return (
            <section key={team} data-testid={`team-${team}`}>
              <h3>
                <TeamHead team={team} aside={t.teams.members(members.length)} />
              </h3>
              {members.length === 0 ? (
                <p className="team-empty hint">{t.teams.empty}</p>
              ) : (
                <ul>
                  {members.map((player) => (
                    <li key={player.id} className="team-row" data-testid="team-player">
                      <p className="team-who">
                        <span className="team-player-name" data-testid="team-player-name">
                          {player.name}
                        </span>
                        <span className="team-tags">
                          {player.isHost && ` ${t.lobby.hostTag}`}
                          {player.id === view.you.id && ` ${t.lobby.youTag}`}
                          {player.watching && ` ${t.lobby.watchingTag}`}
                        </span>
                        {!player.connected && (
                          <span className="team-tags text-stop"> {t.lobby.disconnectedTag}</span>
                        )}
                      </p>
                      <MemberActions
                        player={player}
                        team={team}
                        view={view}
                        onSetTeam={onSetTeam}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
