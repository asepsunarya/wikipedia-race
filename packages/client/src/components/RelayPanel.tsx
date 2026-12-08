import { useId } from 'react';
import type { ClientView, PlayerId, PlayerView, RelayView } from '@wiki-sprint/shared';
import { remainingMs, useLocalNow } from '../state/clock';
import { t } from '../text/id';
import { playerName } from './Board';
import { SCREEN_ROWS } from './Crowd';

// From here on the turn's seconds show in the stop colour.
const LAST_TURN_SECONDS = 5;

/**
 * What this viewer may do in the relay: the holder moves the team, another player in the turn
 * order suggests, and anyone else (a watcher, a late joiner, the presenter) only looks on.
 */
export type RelayRole = 'holder' | 'suggester' | 'onlooker';

export function relayRole(you: ClientView['you'], relay: RelayView): RelayRole {
  if (you.role !== 'player' || !relay.turnOrder.includes(you.id)) return 'onlooker';
  return relay.turnPlayerId === you.id ? 'holder' : 'suggester';
}

/** The holder picks a suggestion through `onPick`; nobody else gets a handler. */
export type RelayAccess =
  { role: 'holder'; onPick(title: string): void } | { role: 'suggester' | 'onlooker' };

/**
 * Whose turn it is, like a platform sign: the holder's name large and the seconds left in mono.
 * The holder reads "Giliranmu" on a signal plate; the name and label change are announced.
 */
export function TurnSign({
  relay,
  players,
  yours,
  clockOffsetMs,
}: {
  relay: Pick<RelayView, 'turnPlayerId' | 'turnEndsAt'>;
  players: PlayerView[];
  yours: boolean;
  clockOffsetMs: number;
}) {
  const now = useLocalNow();
  const holder = relay.turnPlayerId;
  const seconds = Math.ceil(remainingMs(relay.turnEndsAt, clockOffsetMs, now) / 1000);
  return (
    <div className={`turn-sign${yours ? ' is-yours' : ''}`} data-testid="turn">
      <div className="min-w-0" aria-live="polite" aria-atomic="true">
        <p className="turn-label">{yours ? t.relay.yourTurn : t.relay.turn}</p>
        <p className="turn-name" data-testid="turn-name">
          {playerName(players, holder)}
        </p>
      </div>
      <p className="turn-clock" role="timer">
        <span
          className={`num turn-seconds${seconds <= LAST_TURN_SECONDS ? ' is-stop' : ''}`}
          data-testid="turn-seconds"
        >
          {seconds}
        </span>
        <span className="turn-unit">{t.relay.seconds}</span>
      </p>
    </div>
  );
}

const HINTS: Record<RelayRole, string | null> = {
  holder: t.relay.pickHint,
  suggester: t.relay.suggestHint,
  onlooker: null,
};

/**
 * The relay beside the shared article: the turn, the suggestions and the turn order. Only the
 * holder can pick a suggestion; everyone else sees the list as it stands. `nameTestId` marks
 * the players' names, for screens that check their size. A presenter screen (`screen`) with more
 * than eight in the relay shows the eight whose turns come next, the holder first, and the
 * eight newest suggestions, and counts the rest.
 */
export function RelayPanel({
  relay,
  players,
  youId,
  clockOffsetMs,
  access,
  nameTestId,
  screen = false,
}: {
  relay: RelayView;
  players: PlayerView[];
  youId: PlayerId;
  clockOffsetMs: number;
  access: RelayAccess;
  nameTestId?: string;
  screen?: boolean;
}) {
  const id = useId();
  const hint = HINTS[access.role];
  const folded = screen && relay.turnOrder.length > SCREEN_ROWS;
  const from = Math.max(0, relay.turnOrder.indexOf(relay.turnPlayerId));
  const order = folded
    ? [...relay.turnOrder.slice(from), ...relay.turnOrder.slice(0, from)].slice(0, SCREEN_ROWS)
    : relay.turnOrder;
  const suggestions = folded ? relay.suggestions.slice(-SCREEN_ROWS) : relay.suggestions;
  const unseen = relay.suggestions.length - suggestions.length;
  return (
    <div className="relay-panel">
      <TurnSign
        relay={relay}
        players={players}
        yours={access.role === 'holder'}
        clockOffsetMs={clockOffsetMs}
      />
      <section aria-labelledby={`${id}-suggestions`}>
        <h2 id={`${id}-suggestions`} className="label">
          {t.relay.suggestions}
        </h2>
        {hint !== null && <p className="hint mt-1">{hint}</p>}
        <ul className="relay-suggestions" data-testid="suggestions">
          {suggestions.map((suggestion) => {
            const own = suggestion.playerId === youId;
            const name = playerName(players, suggestion.playerId);
            const by = (
              <span className="relay-by">
                <span className="relay-name" data-testid={nameTestId}>
                  {name}
                </span>
                {own && <span className="relay-mine">{t.relay.yourSuggestion}</span>}
              </span>
            );
            return (
              <li key={suggestion.playerId}>
                {access.role === 'holder' ? (
                  <button
                    type="button"
                    className="relay-pick"
                    aria-label={
                      own ? t.relay.pickOwn(suggestion.title) : t.relay.pick(suggestion.title, name)
                    }
                    onClick={() => access.onPick(suggestion.title)}
                  >
                    <span className="relay-title">{suggestion.title}</span>
                    {by}
                  </button>
                ) : (
                  <p className="relay-row">
                    <span className="relay-title">{suggestion.title}</span>
                    {by}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {relay.suggestions.length === 0 && (
          <p className="relay-empty text-muted">{t.relay.noSuggestions}</p>
        )}
        {unseen > 0 && <p className="crowd-rest">{t.crowd.moreSuggestions(unseen)}</p>}
      </section>
      <section aria-labelledby={`${id}-order`}>
        <h2 id={`${id}-order`} className="label">
          {t.relay.order}
        </h2>
        <ol className="relay-order">
          {order.map((playerId) => (
            <li key={playerId} aria-current={playerId === relay.turnPlayerId ? 'step' : undefined}>
              <span className="relay-name" data-testid={nameTestId}>
                {playerName(players, playerId)}
              </span>
              {playerId === youId && <span className="relay-you"> {t.lobby.youTag}</span>}
            </li>
          ))}
        </ol>
        {folded && (
          <p className="crowd-rest" data-testid="crowd-rest">
            {t.crowd.others(relay.turnOrder.length - order.length)}
          </p>
        )}
      </section>
    </div>
  );
}
