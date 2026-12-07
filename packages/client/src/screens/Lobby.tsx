import { useState } from 'react';
import { MAX_PLAYERS } from '@wiki-sprint/shared';
import type { ClientView, PlayerView } from '@wiki-sprint/shared';
import { CopyLink } from '../components/CopyLink';
import { PresenterChoice } from '../components/PresenterChoice';
import { QrCode } from '../components/QrCode';
import { QrIcon } from '../components/icons';
import { inviteUrl } from '../state/invite';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { SettingsPanel } from './lobby/SettingsPanel';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

function RoomPanel({ code }: { code: string }) {
  const [qrOpen, setQrOpen] = useState(false);
  const link = inviteUrl(code, document.baseURI);
  return (
    <section aria-labelledby="room-heading">
      <h2 id="room-heading" className="label">
        {t.lobby.roomLabel}
      </h2>
      <p className="room-code mt-3" data-testid="room-code">
        {code}
      </p>
      <p className="mt-6">
        <span className="label block">{t.lobby.inviteLabel}</span>
        <span className="num mt-1 block text-sm break-all text-muted" data-testid="invite-url">
          {link}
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
        <figure className="mt-4">
          <QrCode url={link} size={240} />
          <figcaption className="hint mt-2">{t.lobby.qrHint}</figcaption>
        </figure>
      )}
    </section>
  );
}

function PlayerRow({ player, view }: { player: PlayerView; view: ClientView }) {
  const send = useSession((s) => s.send);
  const self = player.id === view.you.id;
  const canToggle = self || view.you.isHost;
  return (
    <tr data-testid="player">
      <td className="w-full">
        <span className="font-medium break-all">{player.name}</span>
        <span className="text-muted">
          {player.isHost && ` ${t.lobby.hostTag}`}
          {self && ` ${t.lobby.youTag}`}
          {player.watching && ` ${t.lobby.watchingTag}`}
        </span>
        {!player.connected && <span className="text-stop"> {t.lobby.disconnectedTag}</span>}
      </td>
      <td className="text-right">
        {canToggle && (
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
      <span className="font-medium break-all">{presenter.name}</span>
      {presenter.isHost && <span className="text-muted">{t.lobby.hostTag}</span>}
    </p>
  );
}

function PlayersPanel({ view }: { view: ClientView }) {
  const setTeam = useSetTeam();
  const players = view.players.filter((p) => p.role === 'player');
  return (
    <section aria-labelledby="players-heading">
      <div className="flex items-baseline justify-between">
        <h2 id="players-heading" className="label">
          {t.lobby.playersHeading}
        </h2>
        <p className="num text-sm" data-testid="player-count">
          {players.length}/{MAX_PLAYERS}
        </p>
      </div>
      {view.settings.mode === 'tim-lawan-tim' ? (
        <div className="mt-3">
          <TeamColumns view={view} onSetTeam={setTeam} />
        </div>
      ) : (
        <table className="ruled mt-3">
          <thead className="sr-only">
            <tr>
              <th scope="col">{t.lobby.playerColumn}</th>
              <th scope="col">{t.lobby.actionColumn}</th>
            </tr>
          </thead>
          <tbody className="border-t border-ink">
            {players.map((player) => (
              <PlayerRow key={player.id} player={player} view={view} />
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
  if (!view.you.isHost) return <p className="text-muted">{t.lobby.waitForHost}</p>;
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
        className="btn btn-primary w-full sm:w-auto sm:min-w-40"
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
    <div className="shell grid gap-x-8 gap-y-12 pt-8 md:grid-cols-12 md:pt-12">
      <h1 className="sr-only">
        {t.lobby.roomLabel} {view.code}
      </h1>
      {notice !== null && (
        <p role="alert" className="notice md:col-span-12">
          {notice}
        </p>
      )}
      <div className={`flex flex-col gap-12 ${teams ? 'md:col-span-6' : 'md:col-span-5'}`}>
        <RoomPanel code={view.code} />
        <PlayersPanel view={view} />
      </div>
      <div className="flex flex-col gap-10 md:col-span-6 md:col-start-7">
        <PresenterChoice view={view} />
        <SettingsPanel view={view} />
        <StartPanel view={view} />
      </div>
    </div>
  );
}
