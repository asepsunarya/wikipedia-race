import type { ClientView, PlayerView } from '@wiki-sprint/shared';
import { useSession } from '../state/store';
import { t } from '../text/id';

/** A player may mark themselves as watching; the host may mark anyone, from any screen. */
export function canSetWatching(view: ClientView, player: PlayerView): boolean {
  return player.role === 'player' && (player.id === view.you.id || view.you.isHost);
}

/** Marks a player as watching, or brings them back into play. */
export function WatchToggle({ player }: { player: PlayerView }) {
  const send = useSession((s) => s.send);
  return (
    <button
      type="button"
      className="btn btn-secondary btn-small"
      onClick={() => void send('player:watch', { targetId: player.id, watching: !player.watching })}
    >
      {player.watching ? t.lobby.unwatch : t.lobby.watch}
    </button>
  );
}
