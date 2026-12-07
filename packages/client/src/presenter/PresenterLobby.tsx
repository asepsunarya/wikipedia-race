import { MAX_PLAYERS } from '@wiki-sprint/shared';
import type { ClientView } from '@wiki-sprint/shared';
import { CopyLink } from '../components/CopyLink';
import { PresenterChoice } from '../components/PresenterChoice';
import { QrCode } from '../components/QrCode';
import { StartPanel } from '../screens/Lobby';
import { SettingsPanel } from '../screens/lobby/SettingsPanel';
import { inviteUrl } from '../state/invite';
import { useSession } from '../state/store';
import { t } from '../text/id';

/** The lobby on the big screen: how to join, who is in, and the host's controls. */
export function PresenterLobby({ view }: { view: ClientView }) {
  const notice = useSession((s) => s.notice);
  const link = inviteUrl(view.code, document.baseURI);
  const players = view.players.filter((p) => p.role === 'player');
  return (
    <div className="shell p-lobby">
      <h1 className="sr-only">
        {t.lobby.roomLabel} {view.code}
      </h1>
      {notice !== null && (
        <p role="alert" className="notice p-wide">
          {notice}
        </p>
      )}
      <section className="p-join" aria-labelledby="presenter-room">
        <div className="p-qr">
          <QrCode url={link} size={320} />
        </div>
        <div>
          <h2 id="presenter-room" className="label">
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
            {link}
          </p>
          <CopyLink link={link} />
        </div>
      </section>
      <section aria-labelledby="presenter-players">
        <div className="p-list-head">
          <h2 id="presenter-players" className="label">
            {t.lobby.playersHeading}
          </h2>
          <p className="num p-count" data-testid="player-count">
            {players.length}/{MAX_PLAYERS}
          </p>
        </div>
        {players.length === 0 ? (
          <p className="p-hint">{t.presenter.noPlayers}</p>
        ) : (
          <ul className="p-list">
            {players.map((player) => (
              <li key={player.id} data-testid="player">
                <span className="p-name" data-testid="presenter-name">
                  {player.name}
                </span>
                {player.isHost && <span className="p-tag">{t.lobby.hostTag}</span>}
                {player.watching && <span className="p-tag">{t.lobby.watchingTag}</span>}
                {!player.connected && (
                  <span className="p-tag text-stop">{t.lobby.disconnectedTag}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="p-controls">
        <PresenterChoice view={view} />
        <StartPanel view={view} />
      </div>
      <div className="p-settings">
        <SettingsPanel view={view} />
      </div>
    </div>
  );
}
