import type { ClientView } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import { CopyLink } from '../components/CopyLink';
import { SCREEN_CHIPS, SCREEN_ROWS } from '../components/Crowd';
import { InviteAddress } from '../components/InviteAddress';
import { PresenterChoice } from '../components/PresenterChoice';
import { QrCode } from '../components/QrCode';
import { ScreenList } from '../components/ScreenToggle';
import { WatchToggle, canSetWatching } from '../components/WatchToggle';
import { StartPanel } from '../screens/Lobby';
import { SettingsPanel } from '../screens/lobby/SettingsPanel';
import { TeamColumns, useSetTeam } from '../screens/lobby/TeamColumns';
import { inviteUrl } from '../state/invite';
import { t } from '../text/id';
import { PresenterNotice } from './PresenterNotice';

// The lobby's teams stand one under the other in a narrow panel: two names each fit a screen.
const LOBBY_TEAM_ROWS = 2;

/** The lobby on the big screen: how to join, who is in, and the host's controls. */
export function PresenterLobby({ view }: { view: ClientView }) {
  const setTeam = useSetTeam();
  const link = inviteUrl(view.code, document.baseURI);
  const players = view.players.filter((p) => p.role === 'player');
  // More than eight names do not fit as rows: the newest to join show as chips, the rest as a count.
  const chips = players.length > SCREEN_ROWS ? players.slice(-SCREEN_CHIPS) : null;
  return (
    <div className="shell p-lobby">
      <h1 className="sr-only">
        {t.lobby.roomLabel} {view.code}
      </h1>
      <PresenterNotice className="p-wide" />
      {/* Joining and starting share the first column, so Mulai stays in view in a full room. */}
      <div className="p-left">
        <section className="p-join" aria-labelledby="presenter-room">
          <div className="p-qr">
            <QrCode url={link} size={320} />
          </div>
          <div className="min-w-0">
            <h2 id="presenter-room" className="pill-heading">
              {t.lobby.roomLabel}
            </h2>
            <p className="num p-code" data-testid="presenter-code">
              {view.code}
            </p>
            <p className="p-hint">{t.presenter.joinHint}</p>
          </div>
          <div className="p-invite">
            <p className="label">{t.lobby.inviteLabel}</p>
            <p className="num p-link" data-testid="invite-url">
              <InviteAddress url={link} />
            </p>
            <CopyLink link={link} />
          </div>
        </section>
        <div className="p-controls">
          <PresenterChoice view={view} />
          <StartPanel view={view} />
        </div>
      </div>
      <section className="panel p-players" aria-labelledby="presenter-players">
        <div className="p-list-head">
          <h2 id="presenter-players" className="p-players-title">
            {t.lobby.playersHeading}
          </h2>
          <p className="num p-count" data-testid="player-count">
            {players.length}/{view.settings.capacity}
          </p>
        </div>
        {view.settings.mode === 'tim-lawan-tim' ? (
          <TeamColumns view={view} onSetTeam={setTeam} screenRows={LOBBY_TEAM_ROWS} />
        ) : players.length === 0 ? (
          <p className="p-hint">{t.presenter.noPlayers}</p>
        ) : chips !== null ? (
          <>
            {players.length > chips.length && (
              <p className="label p-chips-label">{t.crowd.latest}</p>
            )}
            <ul className="p-chips" data-testid="player-chips">
              {chips.map((player) => (
                <li key={player.id} data-testid="player" title={player.name}>
                  <span
                    className={`p-name p-chip-name${player.connected ? '' : ' is-away'}`}
                    data-testid="presenter-name"
                  >
                    {player.name}
                  </span>
                </li>
              ))}
            </ul>
            {players.length > chips.length && (
              <p className="crowd-rest" data-testid="crowd-rest">
                {t.crowd.others(players.length - chips.length)}
              </p>
            )}
          </>
        ) : (
          <ul className="p-list">
            {players.map((player, index) => (
              <li key={player.id} data-testid="player">
                <Avatar name={player.name} tone={index} />
                <span className="p-name" data-testid="presenter-name">
                  {player.name}
                </span>
                {player.isHost && <span className="p-tag">{t.lobby.hostTag}</span>}
                {player.watching && <span className="p-tag">{t.lobby.watchingTag}</span>}
                {!player.connected && (
                  <span className="p-tag text-stop">{t.lobby.disconnectedTag}</span>
                )}
                {canSetWatching(view, player) && (
                  <span className="p-row-action">
                    <WatchToggle player={player} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <ScreenList view={view} big />
      </section>
      <div className="p-settings">
        <SettingsPanel view={view} />
      </div>
    </div>
  );
}
