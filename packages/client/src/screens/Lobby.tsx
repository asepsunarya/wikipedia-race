import { useState } from 'react';
import { MAX_PLAYERS } from '@wiki-sprint/shared';
import type { ClientView, PlayerView } from '@wiki-sprint/shared';
import { CopyLink } from '../components/CopyLink';
import { InviteAddress } from '../components/InviteAddress';
import { PresenterChoice } from '../components/PresenterChoice';
import { QrCode } from '../components/QrCode';
import { Avatar } from '../components/Avatar';
import { QrIcon } from '../components/icons';
import { WatchToggle, canSetWatching } from '../components/WatchToggle';
import { inviteUrl } from '../state/invite';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { SettingsPanel } from './lobby/SettingsPanel';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

function RoomPanel({ code }: { code: string }) {
  const [qrOpen, setQrOpen] = useState(false);
  const link = inviteUrl(code, document.baseURI);
  return (
    <section className="panel room-card" aria-labelledby="room-heading">
      <div className="room-card-inner">
        <h2 id="room-heading" className="pill-heading">
          {t.lobby.roomLabel}
        </h2>
        <p className="room-code mt-2" data-testid="room-code">
          {code}
        </p>
        <p className="room-card-row">
          <span className="label block">{t.lobby.inviteLabel}</span>
          <span className="num invite-url" data-testid="invite-url">
            <InviteAddress url={link} />
          </span>
        </p>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <CopyLink link={link} />
          <button
            type="button"
            className="btn btn-secondary gap-2"
            aria-expanded={qrOpen}
            onClick={() => setQrOpen(!qrOpen)}
          >
            <QrIcon />
            {qrOpen ? t.lobby.hideQr : t.lobby.showQr}
          </button>
        </div>
        {qrOpen && (
          <figure className="qr-figure mt-5">
            <QrCode url={link} size={240} />
            <figcaption className="hint mt-3">{t.lobby.qrHint}</figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}

function PlayerRow({ player, view, tone }: { player: PlayerView; view: ClientView; tone: number }) {
  const self = player.id === view.you.id;
  return (
    <tr data-testid="player">
      <td className="w-full">
        <Avatar name={player.name} tone={tone} />
        <span className="font-medium wrap-anywhere">{player.name}</span>
        <span className="text-muted">
          {player.isHost && ` ${t.lobby.hostTag}`}
          {self && ` ${t.lobby.youTag}`}
          {player.watching && ` ${t.lobby.watchingTag}`}
        </span>
        {!player.connected && <span className="text-stop"> {t.lobby.disconnectedTag}</span>}
      </td>
      <td className="text-right">
        {canSetWatching(view, player) && <WatchToggle player={player} />}
      </td>
    </tr>
  );
}

/** The host's device when it is the room's big screen: shown apart, it takes no seat. */
function PresenterNote({ view }: { view: ClientView }) {
  const presenter = view.players.find((p) => p.role === 'presenter');
  if (presenter === undefined) return null;
  return (
    <p className="mt-4 flex flex-wrap items-baseline gap-x-2" data-testid="presenter-note">
      <span className="label">{t.lobby.presenterMode}</span>
      <span className="font-medium wrap-anywhere">{presenter.name}</span>
      {presenter.isHost && <span className="text-muted">{t.lobby.hostTag}</span>}
    </p>
  );
}

function PlayersPanel({ view }: { view: ClientView }) {
  const setTeam = useSetTeam();
  const players = view.players.filter((p) => p.role === 'player');
  return (
    <section className="panel" aria-labelledby="players-heading">
      <h2 id="players-heading" className="panel-tag">
        {t.lobby.playersHeading}
      </h2>
      <p className="num count-pill panel-corner" data-testid="player-count">
        {players.length}/{MAX_PLAYERS}
      </p>
      {view.settings.mode === 'tim-lawan-tim' ? (
        <TeamColumns view={view} onSetTeam={setTeam} />
      ) : (
        <table className="ruled player-table">
          <thead className="sr-only">
            <tr>
              <th scope="col">{t.lobby.playerColumn}</th>
              <th scope="col">{t.lobby.actionColumn}</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player, index) => (
              <PlayerRow key={player.id} player={player} view={view} tone={index} />
            ))}
          </tbody>
        </table>
      )}
      <PresenterNote view={view} />
    </section>
  );
}

export function StartPanel({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  if (!view.you.isHost) return <p className="wait-note">{t.lobby.waitForHost}</p>;
  const blocked = view.startBlocked;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
      {blocked !== null && (
        <p id="start-blocked" className="text-muted">
          {t.lobby.blocked[blocked] ?? t.notice.generic}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary btn-large w-full sm:w-auto sm:min-w-48"
        disabled={blocked !== null}
        aria-describedby={blocked !== null ? 'start-blocked' : undefined}
        onClick={() => void send('host:start', {})}
      >
        {t.lobby.start}
      </button>
    </div>
  );
}

export function Lobby({ view }: { view: ClientView }) {
  const notice = useSession((s) => s.notice);
  // Two team columns need more room than one list of players.
  const teams = view.settings.mode === 'tim-lawan-tim';
  return (
    <div className="shell screen-grid md:grid-cols-12">
      <h1 className="sr-only">
        {t.lobby.roomLabel} {view.code}
      </h1>
      {notice !== null && (
        <p role="alert" className="notice md:col-span-12">
          {notice}
        </p>
      )}
      <div className={`panel-stack ${teams ? 'md:col-span-6' : 'md:col-span-5'}`}>
        <RoomPanel code={view.code} />
        <PlayersPanel view={view} />
      </div>
      <div className="panel-stack md:col-span-6 md:col-start-7">
        {view.you.isHost && (
          <div className="panel">
            <PresenterChoice view={view} />
          </div>
        )}
        <SettingsPanel view={view} />
        <div className="panel start-panel">
          <StartPanel view={view} />
        </div>
      </div>
    </div>
  );
}
