import type { ClientView, Phase, PlayerView } from '@wiki-sprint/shared';
import { useSession } from '../state/store';
import { screenNoticeText, t } from '../text/id';

const SCREEN_PHASES: readonly Phase[] = ['lobby', 'round-result', 'final'];

/**
 * Only the host says which other devices are a presenter screen, and only outside a round. Their
 * own device has the switch "Perangkat ini". A guest's screen can be seated again from any
 * layout of the host's; making one is offered on the host's player layout, where the list has
 * the room for it.
 */
export function canSetScreen(view: ClientView, player: PlayerView): boolean {
  return (
    view.you.isHost &&
    player.id !== view.you.id &&
    SCREEN_PHASES.includes(view.phase) &&
    (player.role === 'presenter' || (view.you.role === 'player' && player.connected))
  );
}

/** Makes a member's device a presenter screen, or seats that member as a player again. */
export function ScreenToggle({ player }: { player: PlayerView }) {
  const send = useSession((s) => s.send);
  const capacity = useSession((s) => s.view?.settings.capacity);
  const shown = player.role === 'presenter';
  return (
    <button
      type="button"
      className="btn btn-secondary btn-small"
      aria-label={shown ? t.lobby.unmakeScreenOf(player.name) : t.lobby.makeScreenOf(player.name)}
      onClick={() =>
        void send(
          'host:presenter',
          { targetId: player.id, on: !shown },
          { explain: (reason) => screenNoticeText(reason, capacity) },
        )
      }
    >
      {shown ? t.lobby.unmakeScreen : t.lobby.makeScreen}
    </button>
  );
}

/**
 * The devices that are a presenter screen, shown apart from the players: they take no seat.
 * Everyone sees which they are; the host can seat a guest's device as a player again. `big` is
 * the list as a presenter screen shows it.
 */
export function ScreenList({ view, big = false }: { view: ClientView; big?: boolean }) {
  // The big screen has no line to spare for itself: it lists the other screens only.
  const screens = view.players.filter(
    (p) => p.role === 'presenter' && !(big && p.id === view.you.id),
  );
  if (screens.length === 0) return null;
  return (
    <ul className={big ? 'screen-list p-screen-list' : 'screen-list'} data-testid="presenter-note">
      {screens.map((screen) => (
        <li key={screen.id} data-testid="screen">
          <span className="screen-who">
            <span className="label screen-tag">{t.lobby.presenterMode}</span>
            <span className={big ? 'p-name' : 'font-medium wrap-anywhere'}>{screen.name}</span>
            <span className="text-muted">
              {screen.isHost && ` ${t.lobby.hostTag}`}
              {screen.id === view.you.id && ` ${t.lobby.youTag}`}
            </span>
            {!screen.connected && <span className="text-stop"> {t.lobby.disconnectedTag}</span>}
          </span>
          {canSetScreen(view, screen) && <ScreenToggle player={screen} />}
        </li>
      ))}
    </ul>
  );
}
