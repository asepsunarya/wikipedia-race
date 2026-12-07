import { useEffect, useRef, useState } from 'react';
import { articleUrl } from '@wiki-sprint/shared';
import type { ClientView, PlayerId, RoundOutcome, TeamId } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import { playerName } from '../components/Board';
import { PresenterChoice } from '../components/PresenterChoice';
import { TEAMS, TeamHead, TeamMarker } from '../components/Team';
import { WatchToggle, canSetWatching } from '../components/WatchToggle';
import { useScrollClearance } from '../components/scroll-clearance';
import { formatClock } from '../state/clock';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { StandingsTable, TeamScore } from './FinalResult';
import { SettingsPanel } from './lobby/SettingsPanel';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

/** Arrivals in order, then everyone else in the order they joined the round. */
function finishOrder(outcome: RoundOutcome): PlayerId[] {
  const rest = outcome.participants.filter((id) => !outcome.arrivals.includes(id));
  return [...outcome.arrivals, ...rest];
}

function PointsTable({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  return (
    <table className="ruled">
      <thead>
        <tr>
          <th scope="col" className="w-20">
            {t.result.place}
          </th>
          <th scope="col">{t.result.player}</th>
          <th scope="col" className="pr-4 text-right">
            {t.result.steps}
          </th>
          <th scope="col" className="text-right">
            {t.result.points}
          </th>
        </tr>
      </thead>
      <tbody>
        {finishOrder(outcome).map((id) => {
          const place = outcome.arrivals.indexOf(id);
          return (
            <tr key={id} className={place === 0 ? 'is-first' : undefined}>
              <td>
                <span className="num rank-badge">{place === -1 ? '–' : place + 1}</span>
              </td>
              <td className="w-full wrap-anywhere">
                <span className="font-medium">{playerName(view.players, id)}</span>
                {place === -1 && (
                  <span className="result-note text-muted"> {t.result.notArrived}</span>
                )}
              </td>
              <td className="num pr-4 text-right">{outcome.routes[id]?.steps ?? 0}</td>
              <td className="text-right">
                <span className="num points-pill">{outcome.points[id] ?? 0}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The cooperative round: who arrived and in how many steps; there are no places or points. */
function ArrivalTable({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  return (
    <table className="ruled">
      <thead>
        <tr>
          <th scope="col">{t.result.player}</th>
          <th scope="col" className="pr-4 text-right">
            {t.result.steps}
          </th>
          <th scope="col">{t.result.status}</th>
        </tr>
      </thead>
      <tbody>
        {finishOrder(outcome).map((id) => {
          const arrived = outcome.arrivals.includes(id);
          return (
            <tr key={id}>
              <td className="w-full font-medium wrap-anywhere">{playerName(view.players, id)}</td>
              <td className="num pr-4 text-right">{outcome.routes[id]?.steps ?? 0}</td>
              <td className={`whitespace-nowrap ${arrived ? 'font-medium text-go' : 'text-muted'}`}>
                {arrived ? t.board.arrived : t.result.notArrived}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** "Berhasil" or "Belum berhasil", with the time that was left, or the relay's steps. */
function Verdict({ outcome }: { outcome: RoundOutcome }) {
  const success = outcome.success === true;
  return (
    <p className="verdict-line" data-testid="verdict">
      <span className={`verdict-word ${success ? 'text-go' : 'text-stop'}`}>
        {success ? t.result.success : t.result.failure}
      </span>
      {outcome.relayRoute !== null && (
        <span className="text-muted" data-testid="relay-steps">
          {t.result.steps} <span className="num text-ink">{outcome.relayRoute.steps}</span>
        </span>
      )}
      {success && outcome.relayRoute === null && (
        <span className="text-muted" data-testid="time-left">
          {t.result.timeLeft}{' '}
          <span className="num text-ink">{formatClock(outcome.timeLeftMs)}</span>
        </span>
      )}
    </p>
  );
}

/** The team that took the round, or "Seri". */
function TeamVerdict({ winner }: { winner: TeamId | 'draw' }) {
  return (
    <p className="verdict-line">
      {winner !== 'draw' && <TeamMarker team={winner} />}
      <span className="verdict-word" data-testid="team-verdict">
        {winner === 'draw' ? t.result.draw : t.result.teamWon(t.teams.names[winner])}
      </span>
    </p>
  );
}

function RouteTitles({ route }: { route: string[] }) {
  return (
    <ol className="route mt-1">
      {route.map((title, index) => (
        <li key={index}>
          <a href={articleUrl(title)} target="_blank" rel="noopener">
            {title}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Every player's route under their team, as the teams stood in this round. */
function TeamRoutes({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  const order = finishOrder(outcome);
  return (
    <section className="panel" aria-label={t.result.routesHeading}>
      <h2 className="panel-tag">{t.result.routesHeading}</h2>
      <p className="hint">{t.result.routeHint}</p>
      <div className="team-columns mt-4" data-testid="routes">
        <div className="team-grid">
          {TEAMS.map((team) => {
            const members = order.filter((id) => outcome.teams?.[id] === team);
            const arrived = members.filter((id) => outcome.arrivals.includes(id)).length;
            return (
              <section key={team} data-testid={`routes-team-${team}`}>
                <h3>
                  <TeamHead team={team} aside={t.teams.arrived(arrived, members.length)} />
                </h3>
                <ul>
                  {members.map((id) => {
                    const record = outcome.routes[id];
                    const done = outcome.arrivals.includes(id);
                    return (
                      <li key={id} className="route-item">
                        <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                          <span className="font-medium wrap-anywhere">
                            {playerName(view.players, id)}
                          </span>
                          <span className="whitespace-nowrap text-muted">
                            <span className="num text-ink">{record?.steps ?? 0}</span>{' '}
                            {t.result.stepsUnit}
                            {' · '}
                            <span className={done ? 'font-medium text-go' : undefined}>
                              {done ? t.board.arrived : t.result.notArrived}
                            </span>
                          </span>
                        </p>
                        <RouteTitles route={record?.route ?? []} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Routes({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  return (
    <section className="panel" aria-label={t.result.routesHeading}>
      <h2 className="panel-tag">{t.result.routesHeading}</h2>
      <p className="hint">{t.result.routeHint}</p>
      <ul className="route-list mt-3" data-testid="routes">
        {finishOrder(outcome).map((id) => (
          <li key={id} className="route-item">
            <p className="font-medium wrap-anywhere">{playerName(view.players, id)}</p>
            <RouteTitles route={outcome.routes[id]?.route ?? []} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The team relay: each team's one route under its name, with who took the turns. */
function TeamRelayRoutes({
  outcome,
  teamRoutes,
  view,
}: {
  outcome: RoundOutcome;
  teamRoutes: NonNullable<RoundOutcome['teamRoutes']>;
  view: ClientView;
}) {
  return (
    <section className="panel" aria-label={t.relay.teamRoutes}>
      <h2 className="panel-tag">{t.relay.teamRoutes}</h2>
      <p className="hint">{t.result.routeHint}</p>
      <div className="team-columns mt-4" data-testid="routes">
        <div className="team-grid">
          {TEAMS.map((team) => {
            const record = teamRoutes[team];
            const members = outcome.participants.filter((id) => outcome.teams?.[id] === team);
            return (
              <section key={team} data-testid={`routes-team-${team}`}>
                <h3>
                  <TeamHead team={team} aside={t.teams.stepCount(record.steps)} />
                </h3>
                <div className="route-item">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="text-muted wrap-anywhere">
                      {members.map((id) => playerName(view.players, id)).join(', ')}
                    </span>
                    <span
                      className={
                        record.arrived ? 'whitespace-nowrap font-medium text-go' : 'text-muted'
                      }
                      data-testid={`team-arrival-${team}`}
                    >
                      {record.arrived ? t.board.arrived : t.result.notArrived}
                    </span>
                  </p>
                  <RouteTitles route={record.route} />
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** The one route the team took together; the verdict above already gives its steps. */
function RelayRoute({ route }: { route: string[] }) {
  return (
    <section className="panel" aria-label={t.relay.teamRoute}>
      <h2 className="panel-tag">{t.relay.teamRoute}</h2>
      <p className="hint">{t.result.routeHint}</p>
      <div className="route-list mt-3" data-testid="routes">
        <RouteTitles route={route} />
      </div>
    </section>
  );
}

/** "Akhiri sesi" ends the session for everyone, so it asks once, in place, before it acts. */
function FinishSession() {
  const send = useSession((s) => s.send);
  const [asking, setAsking] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) cancel.current?.focus();
  }, [asking]);
  if (!asking)
    return (
      <button type="button" className="btn btn-stop" onClick={() => setAsking(true)}>
        {t.result.finish}
      </button>
    );
  return (
    <div
      className="flex flex-wrap items-center gap-3"
      role="group"
      aria-labelledby="finish-question"
      data-testid="finish-confirm"
    >
      <p id="finish-question" className="font-medium">
        {t.result.finishQuestion}
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        ref={cancel}
        onClick={() => setAsking(false)}
      >
        {t.result.finishCancel}
      </button>
      <button type="button" className="btn btn-stop" onClick={() => void send('host:finish', {})}>
        {t.result.finishConfirm}
      </button>
    </div>
  );
}

function HostActions({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  if (!view.you.isHost) return <p className="wait-note">{t.result.waitForHost}</p>;
  const last = view.outcomes.length >= view.settings.roundCount;
  const blocked = last ? null : view.startBlocked;
  return (
    <div className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-start">
      <button
        type="button"
        className="btn btn-primary sm:min-w-40"
        disabled={blocked !== null}
        aria-describedby={blocked !== null ? 'next-blocked' : undefined}
        onClick={() => void send('host:next', {})}
      >
        {last ? t.result.toFinal : t.result.next}
      </button>
      {!last && <FinishSession />}
      {blocked !== null && (
        <p id="next-blocked" className="text-muted sm:text-right">
          {t.lobby.blocked[blocked] ?? t.notice.generic}
        </p>
      )}
    </div>
  );
}

/**
 * Who plays the next round: the host may mark anyone as watching, a player only themselves, so a
 * player sees just their own row.
 */
function NextRoundPlayers({ view }: { view: ClientView }) {
  const rows = view.players.filter((p) => canSetWatching(view, p));
  if (rows.length === 0) return null;
  return (
    <section className="panel" aria-labelledby="next-players-heading" data-testid="next-players">
      <h2 id="next-players-heading" className="panel-tag">
        {t.result.nextPlayersHeading}
      </h2>
      <p className="hint mb-2">{t.result.nextPlayersHint}</p>
      <table className="ruled player-table">
        <thead className="sr-only">
          <tr>
            <th scope="col">{t.lobby.playerColumn}</th>
            <th scope="col">{t.lobby.actionColumn}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((player, index) => (
            <tr key={player.id} data-testid="next-player">
              <td className="w-full">
                <Avatar name={player.name} tone={index} />
                <span className="p-name font-medium wrap-anywhere">{player.name}</span>
                <span className="text-muted">
                  {player.id === view.you.id && ` ${t.lobby.youTag}`}
                  {player.watching && ` ${t.lobby.watchingTag}`}
                </span>
                {!player.connected && <span className="text-stop"> {t.lobby.disconnectedTag}</span>}
              </td>
              <td className="text-right">
                <WatchToggle player={player} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The host's say over the teams before the next round. */
function Lineup({ view }: { view: ClientView }) {
  const setTeam = useSetTeam();
  return (
    <section className="panel" aria-labelledby="lineup-heading">
      <h2 id="lineup-heading" className="panel-tag">
        {t.teams.lineup}
      </h2>
      <p className="hint mb-3">{t.teams.lineupHint}</p>
      <TeamColumns view={view} onSetTeam={setTeam} />
    </section>
  );
}

export function RoundResult({ view }: { view: ClientView }) {
  const notice = useSession((s) => s.notice);
  const head = useRef<HTMLDivElement>(null);
  useScrollClearance(head);
  const outcome = view.outcomes.at(-1);
  if (outcome === undefined) return null;
  const standings = view.session.mode === 'balapan' ? view.session.standings : [];
  const cooperative = outcome.mode === 'tim-lawan-waktu';
  const teams = view.session.mode === 'tim-lawan-tim' ? view.session : null;
  const relayRoute = outcome.relayRoute;
  const endedBy =
    outcome.endedBy !== 'complete'
      ? t.result.endedBy[outcome.endedBy]
      : teams !== null
        ? outcome.teamRoutes !== null
          ? t.result.teamArrived
          : outcome.winner === 'draw'
            ? t.result.nobodyLeft
            : t.result.teamComplete
        : relayRoute !== null
          ? t.relay.complete
          : t.result.endedBy.complete;
  // On the big screen the host moves the session on from the top, without scrolling.
  const presenting = view.you.role === 'presenter';
  return (
    <div className="shell result-screen">
      {/* On the big screen the heading row with the host's actions stays put while the page scrolls. */}
      <div
        className={`result-head${presenting ? ' p-result-head' : ''}`}
        data-testid="result-head"
        ref={head}
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="screen-title">{t.result.heading(outcome.index + 1)}</h1>
          <p className="text-muted">{endedBy}</p>
        </div>
        {presenting && <HostActions view={view} />}
      </div>
      <div className="panel panel-tail result-pair">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-medium">{outcome.pair.start}</span>
          <span aria-hidden="true" className="text-muted">
            →
          </span>
          <span className="target-sign">{outcome.pair.target}</span>
        </p>
        {(cooperative || relayRoute !== null) && <Verdict outcome={outcome} />}
        {outcome.winner !== null && <TeamVerdict winner={outcome.winner} />}
      </div>
      {notice !== null && (
        <p role="alert" className="notice mt-6">
          {notice}
        </p>
      )}
      <div className="screen-grid lg:grid-cols-12">
        <div className="panel-stack lg:col-span-7">
          {outcome.teamRoutes !== null ? (
            <TeamRelayRoutes outcome={outcome} teamRoutes={outcome.teamRoutes} view={view} />
          ) : teams !== null ? (
            <TeamRoutes outcome={outcome} view={view} />
          ) : relayRoute !== null ? (
            <RelayRoute route={relayRoute.route} />
          ) : (
            <>
              <div className="panel">
                {cooperative ? (
                  <ArrivalTable outcome={outcome} view={view} />
                ) : (
                  <PointsTable outcome={outcome} view={view} />
                )}
              </div>
              <Routes outcome={outcome} view={view} />
            </>
          )}
        </div>
        <div className="panel-stack lg:col-span-5">
          {teams !== null && (
            <section className="panel" aria-labelledby="team-score-heading">
              <h2 id="team-score-heading" className="panel-tag">
                {t.result.teamScore}
              </h2>
              <TeamScore result={teams} />
            </section>
          )}
          {teams !== null && view.you.isHost && <Lineup view={view} />}
          {!cooperative && teams === null && relayRoute === null && (
            <section className="panel" aria-label={t.result.standingsHeading}>
              <h2 className="panel-tag">{t.result.standingsHeading}</h2>
              <StandingsTable rows={standings} players={view.players} />
            </section>
          )}
          {view.outcomes.length < view.settings.roundCount && <NextRoundPlayers view={view} />}
          {view.you.isHost && (
            <div className="panel">
              <PresenterChoice view={view} />
            </div>
          )}
          {view.you.isHost && <SettingsPanel view={view} />}
          {!presenting && (
            <div className="panel start-panel">
              <HostActions view={view} />
            </div>
          )}
        </div>
      </div>
      <p className="attribution attribution-free">{t.attribution}</p>
    </div>
  );
}
