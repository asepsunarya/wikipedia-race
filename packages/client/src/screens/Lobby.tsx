import { useEffect, useState } from 'react';
import { MAX_PLAYERS } from '@wiki-sprint/shared';
import type { ClientView, PlayerView, RoundConfigView } from '@wiki-sprint/shared';
import { inviteUrl } from '../state/invite';
import { useSession } from '../state/store';
import { t } from '../text/id';

const COPIED_MS = 2_000;

function minutes(totalSec: number): string {
  const sec = totalSec % 60;
  return `${Math.floor(totalSec / 60)}:${String(sec).padStart(2, '0')}`;
}

function RoomPanel({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const link = inviteUrl(code, document.baseURI);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      setCopyFailed(false);
      setCopied(true);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <section aria-labelledby="room-heading">
      <h2 id="room-heading" className="label">
        {t.lobby.roomLabel}
      </h2>
      <p className="room-code mt-3" data-testid="room-code">
        {code}
      </p>
      <div className="mt-6 flex items-center gap-4">
        <button type="button" className="btn btn-secondary" onClick={() => void copy()}>
          {t.lobby.copy}
        </button>
        <p className="text-sm font-medium text-go" aria-live="polite">
          {copied ? t.lobby.copied : ''}
        </p>
      </div>
      <p className="mt-4">
        <span className="label block">{t.lobby.inviteLabel}</span>
        <span className="num mt-1 block text-sm break-all text-muted" data-testid="invite-url">
          {link}
        </span>
      </p>
      {copyFailed && (
        <p role="alert" className="notice mt-4">
          {t.notice.copyFailed}
        </p>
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

function PlayersPanel({ view }: { view: ClientView }) {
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
    </section>
  );
}

function articleText(round: RoundConfigView): string {
  if (round.pairKind === 'random') return t.lobby.randomPair;
  return round.pair === null ? t.lobby.hostPair : `${round.pair.start} → ${round.pair.target}`;
}

function SettingsPanel({ view }: { view: ClientView }) {
  const { settings } = view;
  const rounds = settings.perRound ? settings.rounds : settings.rounds.slice(0, 1);
  const summary: [string, string][] = [
    [t.lobby.mode, t.modes[settings.mode]],
    [t.lobby.roundCount, String(settings.roundCount)],
  ];
  if (settings.mode === 'estafet')
    summary.push([t.lobby.turnSec, t.lobby.seconds(settings.turnSec)]);
  return (
    <section aria-labelledby="settings-heading">
      <h2 id="settings-heading" className="label">
        {t.lobby.settingsHeading}
      </h2>
      <p className="hint mt-1">{t.lobby.settingsHint}</p>
      <dl className="mt-3 border-t border-ink">
        {summary.map(([term, value]) => (
          <div
            key={term}
            className="flex min-h-13 items-center justify-between gap-4 border-b border-line py-1"
          >
            <dt className="text-muted">{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <table className="ruled mt-8">
        <thead>
          <tr>
            <th scope="col">{t.lobby.roundColumn}</th>
            <th scope="col">{t.lobby.difficultyColumn}</th>
            <th scope="col">{t.lobby.timerColumn}</th>
            <th scope="col">{t.lobby.articleColumn}</th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((round, index) => (
            <tr key={index}>
              <td className={settings.perRound ? 'num' : undefined}>
                {settings.perRound ? index + 1 : t.lobby.allRounds}
              </td>
              <td>{t.difficulties[round.difficulty]}</td>
              <td className="num">{minutes(round.effectiveTimerSec)}</td>
              <td className="break-words">{articleText(round)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function StartPanel({ view }: { view: ClientView }) {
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
      <div className="flex flex-col gap-12 md:col-span-5">
        <RoomPanel code={view.code} />
        <PlayersPanel view={view} />
      </div>
      <div className="flex flex-col gap-10 md:col-span-6 md:col-start-7">
        <SettingsPanel view={view} />
        <StartPanel view={view} />
      </div>
    </div>
  );
}
