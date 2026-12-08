import { useCallback, useState } from 'react';
import type { ClientView, PlayerId, PlayerView, TeamId } from '@wiki-sprint/shared';
import { FoldFoot, SCREEN_ROWS, foldRows } from '../../components/Crowd';
import { ScreenToggle, canSetScreen } from '../../components/ScreenToggle';
import { TEAMS, TeamHead } from '../../components/Team';
import { WatchToggle, canSetWatching } from '../../components/WatchToggle';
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
  const self = player.id === view.you.id;
  const lobby = view.phase === 'lobby';
  const to = t.teams.names[otherTeam(team)];
  // The engine lets a player move themselves in the lobby, and the host move anyone in the
  // lobby and between rounds. Between rounds, watching has its own list on the result screen.
  const moveSelf = self && lobby;
  const moveOther = !moveSelf && view.you.isHost && (lobby || view.phase === 'round-result');
  const watch = lobby && canSetWatching(view, player);
  const screen = lobby && canSetScreen(view, player);
  if (!moveSelf && !moveOther && !watch && !screen) return null;
  return (
    <div className="team-actions">
      {watch && <WatchToggle player={player} />}
      {screen && <ScreenToggle player={player} />}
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
 * room), each with its players and, where the engine allows a move, the control for it. In a
 * crowd a phone folds each team, the viewer's own row first; a presenter screen with more than
 * eight players shows `screenRows` of each team, four unless the place has less room, and counts
 * the rest.
 */
export function TeamColumns({
  view,
  onSetTeam,
  screenRows = SCREEN_ROWS / TEAMS.length,
}: {
  view: ClientView;
  onSetTeam: (targetId: PlayerId, team: TeamId) => void;
  screenRows?: number;
}) {
  const players = view.players.filter((p) => p.role === 'player');
  const [unfolded, setUnfolded] = useState(false);
  const screen = view.you.role === 'presenter' && players.length > SCREEN_ROWS;
  const folds = TEAMS.map((team) =>
    foldRows(
      players.filter((p) => p.team === team),
      unfolded,
      {
        screen,
        screenRows,
        isOwn: (player) => player.id === view.you.id,
        pinOwn: 'first',
      },
    ),
  );
  return (
    <div className="team-columns">
      <div className="team-grid">
        {TEAMS.map((team, index) => {
          const members = players.filter((p) => p.team === team);
          const fold = folds[index]!;
          return (
            <section key={team} data-testid={`team-${team}`}>
              <h3>
                <TeamHead team={team} aside={t.teams.members(members.length)} />
              </h3>
              {members.length === 0 ? (
                <p className="team-empty hint">{t.teams.empty}</p>
              ) : (
                <ul>
                  {fold.shown.map((player) => (
                    <li
                      key={player.id}
                      className={`team-row${fold.crowd && player.id === view.you.id ? ' is-own' : ''}`}
                      data-testid="team-player"
                    >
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
              {screen && fold.rest > 0 && (
                <p className="crowd-rest" data-testid="crowd-rest">
                  {t.crowd.others(fold.rest)}
                </p>
              )}
            </section>
          );
        })}
      </div>
      <FoldFoot
        className="mt-3"
        fold={{
          shown: [],
          rest: 0,
          foldable: folds.some((fold) => fold.foldable),
          crowd: folds.some((fold) => fold.crowd),
          open: unfolded,
          total: players.length,
          toggle: () => setUnfolded(!unfolded),
        }}
      />
    </div>
  );
}
