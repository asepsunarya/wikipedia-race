import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { ClientView, PlayerId, RoundView } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import { SCREEN_ROWS } from '../components/Crowd';
import { BannedLine, FindLine } from '../components/reader';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { WatchPane } from '../watch/WatchPane';
import { GAP, knownRoute, wentBack } from '../watch/target';
import type { Sighting } from '../watch/target';

export { CLICK_SHOW_MS } from '../watch/WatchPane';

const NO_ROUTE: Sighting[] = [];

/**
 * Live watching, for someone with nothing left to do in the round: the article of one player
 * still racing, scrolled where they are, beside who it is, their way so far and the board.
 * On a wide screen the article takes the main area; on a narrow one everything is one column.
 */
export function Watching({
  view,
  round,
  targetId,
  onSwitch,
  candidates,
  onPick,
  clock,
  children,
}: {
  view: ClientView;
  round: RoundView;
  targetId: PlayerId;
  /** Moves to another player; null when there is nobody else to watch. */
  onSwitch: (() => void) | null;
  /** Everyone this screen may watch; with more than eight, one is picked by name from a list. */
  candidates: PlayerId[];
  onPick: (playerId: PlayerId) => void;
  clock: ReactNode;
  children: ReactNode;
}) {
  const route = useSession((s) => s.seen.routes[targetId]) ?? NO_ROUTE;
  const reading = useSession((s) => s.reading[targetId]);
  const follow = useSession((s) => s.follow);
  // The server passes on the reading positions of the one player this screen shows.
  useEffect(() => {
    follow(targetId);
    return () => follow(null);
  }, [follow, targetId]);
  const seat = view.players.findIndex((p) => p.id === targetId);
  const name = view.players[seat]?.name ?? '';
  const row = round.board.find((r) => r.playerId === targetId);
  if (row === undefined || row.current === null) return null;
  const here = { step: row.steps, title: row.current };
  return (
    <div className="shell watch">
      <section className="watch-who" aria-label={t.watch.heading} data-testid="watch-who">
        <Avatar name={name} tone={seat} />
        <div className="watch-id" aria-live="polite">
          <p className="watch-name" data-testid="watch-name">
            {name}
          </p>
          <p className="tag">{t.watch.nowWatching}</p>
        </div>
        {onSwitch !== null && (
          <button type="button" className="btn btn-secondary btn-small" onClick={onSwitch}>
            {t.watch.switch}
          </button>
        )}
        {candidates.length > SCREEN_ROWS && (
          <label className="watch-pick">
            <span className="label">{t.watch.choose}</span>
            <select
              className="field"
              value={targetId}
              data-testid="watch-pick"
              onChange={(event) => onPick(event.target.value)}
            >
              {candidates.map((id) => (
                <option key={id} value={id}>
                  {view.players.find((p) => p.id === id)?.name ?? ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="watch-goal">
          <p className="watch-target">
            <span className="label">{t.play.target}</span>{' '}
            <span className="target-sign" data-testid="target">
              {round.pair.target}
            </span>
          </p>
          <p className="stat-pill">
            <span className="stat-label">{t.play.steps}</span>
            <span className="num stat-value" data-testid="watch-steps">
              {row.steps}
            </span>
          </p>
          {clock}
        </div>
      </section>
      <WatchPane
        key={targetId}
        label={t.watch.pane(name)}
        title={row.current}
        step={row.steps}
        reading={reading}
        back={wentBack(round.pair.start, route, row.steps, row.current)}
      />
      <div className="watch-side">
        <div className="panel">
          <h2 className="panel-tag">{t.watch.route}</h2>
          <ol className="route" data-testid="watch-route">
            {knownRoute(round.pair.start, [...route, here]).map((title, index) =>
              title === GAP ? (
                <li key={index}>
                  <span aria-hidden="true">…</span>
                  <span className="sr-only">{t.watch.unseen}</span>
                </li>
              ) : (
                <li key={index}>{title}</li>
              ),
            )}
          </ol>
          <p className="hint mt-3">{t.watch.readOnly}</p>
          <BannedLine banned={round.banned} className="banned-line mt-3" />
          <FindLine allowed={round.findAllowed} className="banned-line mt-3" />
        </div>
        {children}
      </div>
    </div>
  );
}
