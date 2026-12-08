import { useEffect, useRef, useState } from 'react';
import { articleUrl } from '@wiki-sprint/shared';
import type { ClientView, PlayerId, RoundOutcome, RoundScore, TeamId } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import { HintTag, playerName } from '../components/Board';
import { FoldFoot, SCREEN_ROWS, foldRows, useFold } from '../components/Crowd';
import type { FoldOptions } from '../components/Crowd';
import { PresenterChoice } from '../components/PresenterChoice';
import { ScreenList, ScreenToggle, canSetScreen } from '../components/ScreenToggle';
import { TEAMS, TeamHead, TeamMarker } from '../components/Team';
import { WatchToggle, canSetWatching } from '../components/WatchToggle';
import { useScrollClearance } from '../components/scroll-clearance';
import { formatClock, useRemainingMs } from '../state/clock';
import type { FailureReason } from '../state/connection';
import { useSession } from '../state/store';
import { noticeText, t } from '../text/id';
import { StandingsTable, TeamScore } from './FinalResult';
import { SettingsPanel } from './lobby/SettingsPanel';
import { TeamColumns, useSetTeam } from './lobby/TeamColumns';

/** Arrivals in order, then everyone else in the order they joined the round. */
function finishOrder(outcome: RoundOutcome): PlayerId[] {
  const rest = outcome.participants.filter((id) => !outcome.arrivals.includes(id));
  return [...outcome.arrivals, ...rest];
}

/**
 * Balapan: the highest round score first, a tie in the order of arrival, then everyone who did
 * not arrive in the order they joined the round. Arrivals with the same score share a place, as
 * equal totals do in the standings; who did not arrive has none.
 */
function scoreOrder(outcome: RoundOutcome): { id: PlayerId; place: number | null }[] {
  const score = (id: PlayerId): number => outcome.scores[id]?.total ?? 0;
  const arrived = [...outcome.arrivals].sort((x, y) => score(y) - score(x));
  let place = 0;
  return [
    ...arrived.map((id, index) => {
      if (index === 0 || score(arrived[index - 1]!) !== score(id)) place = index + 1;
      return { id, place };
    }),
    ...outcome.participants
      .filter((id) => !outcome.arrivals.includes(id))
      .map((id) => ({ id, place: null })),
  ];
}

/** How a list of this round's players folds on the viewer's screen, their own row kept in sight. */
function playerFold(view: ClientView): FoldOptions<PlayerId> {
  return { screen: view.you.role === 'presenter', isOwn: (id) => id === view.you.id };
}

/** How many of the round's players arrived, said once over a list that does not show them all. */
function ArrivedLine({ outcome }: { outcome: RoundOutcome }) {
  return (
    <p className="hint crowd-counts" data-testid="result-counts">
      {t.crowd.arrived(outcome.arrivals.length, outcome.participants.length)}
    </p>
  );
}

/** The three parts of a round score, as they add up to it; on the last round, that it doubles. */
function ScoreParts({ score, doubled }: { score: RoundScore; doubled: boolean }) {
  return (
    <p className="score-parts" data-testid="score-parts">
      <span>{t.result.parts.steps(score.steps)}</span>
      <span>{t.result.parts.time(score.time)}</span>
      {score.penalty > 0 && <span>{t.result.parts.hint(score.penalty)}</span>}
      {doubled && (
        <span className="num score-doubled" title={t.result.doubledLabel}>
          {t.result.doubled}
        </span>
      )}
    </p>
  );
}

/**
 * The Balapan round: steps, the time each arrival took, and the points with the parts they are
 * made of on a line of their own under the row, so the table fits a phone.
 */
function PointsTable({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  const fold = useFold(scoreOrder(outcome), {
    screen: view.you.role === 'presenter',
    isOwn: (row) => row.id === view.you.id,
  });
  return (
    <>
      {(fold.crowd || fold.rest > 0) && <ArrivedLine outcome={outcome} />}
      <table className="ruled score-table" data-testid="round-scores">
        <thead>
          <tr>
            <th scope="col" className="w-12 sm:w-20">
              <span className="sm:hidden" aria-hidden="true">
                {t.final.rankShort}
              </span>
              <span className="max-sm:sr-only">{t.result.place}</span>
            </th>
            <th scope="col">{t.result.player}</th>
            <th scope="col" className="pr-3 text-right">
              {t.result.steps}
            </th>
            <th scope="col" className="pr-3 text-right">
              {t.result.time}
            </th>
            <th scope="col" className="text-right">
              {t.result.points}
            </th>
          </tr>
        </thead>
        {fold.shown.map(({ id, place }) => {
          const score = outcome.scores[id];
          const arrived = score !== undefined && place !== null;
          return (
            <tbody key={id} className={fold.crowd && id === view.you.id ? 'is-own' : undefined}>
              <tr className={place === 1 ? 'is-first' : undefined} data-testid="score-row">
                <td>
                  <span className="num rank-badge">{place ?? '–'}</span>
                </td>
                <td className="w-full wrap-anywhere">
                  <span className="score-name font-medium">{playerName(view.players, id)}</span>
                  {outcome.hinted.includes(id) && <HintTag />}
                  {!arrived && (
                    <span className="result-note text-muted"> {t.result.notArrived}</span>
                  )}
                </td>
                <td className="num pr-3 text-right">{outcome.routes[id]?.steps ?? 0}</td>
                <td className="num pr-3 text-right" data-testid="score-time">
                  {score?.tookMs == null ? (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">{t.result.noTime}</span>
                    </>
                  ) : (
                    formatClock(score.tookMs)
                  )}
                </td>
                <td className="text-right">
                  <span className="num points-pill" data-testid="round-points">
                    {outcome.points[id] ?? 0}
                  </span>
                </td>
              </tr>
              {arrived && (
                <tr className="score-parts-row">
                  <td colSpan={5}>
                    <ScoreParts score={score} doubled={outcome.multiplier === 2} />
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
      <FoldFoot fold={fold} className="mt-3" />
    </>
  );
}

/** The cooperative round: who arrived and in how many steps; there are no places or points. */
function ArrivalTable({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  const fold = useFold(finishOrder(outcome), playerFold(view));
  return (
    <>
      {(fold.crowd || fold.rest > 0) && <ArrivedLine outcome={outcome} />}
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
          {fold.shown.map((id) => {
            const arrived = outcome.arrivals.includes(id);
            return (
              <tr key={id} className={fold.crowd && id === view.you.id ? 'is-own' : undefined}>
                <td className="w-full font-medium wrap-anywhere">{playerName(view.players, id)}</td>
                <td className="num pr-4 text-right">{outcome.routes[id]?.steps ?? 0}</td>
                <td
                  className={`whitespace-nowrap ${arrived ? 'font-medium text-go' : 'text-muted'}`}
                >
                  {arrived ? t.board.arrived : t.result.notArrived}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <FoldFoot fold={fold} className="mt-3" />
    </>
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
  const [unfolded, setUnfolded] = useState(false);
  // A presenter screen with more than eight players shows four routes of each team.
  const screen = view.you.role === 'presenter' && order.length > SCREEN_ROWS;
  const folds = TEAMS.map((team) =>
    foldRows(
      order.filter((id) => outcome.teams?.[id] === team),
      unfolded,
      { ...playerFold(view), screen, screenRows: SCREEN_ROWS / TEAMS.length },
    ),
  );
  return (
    <section className="panel" aria-label={t.result.routesHeading}>
      <h2 className="panel-tag">{t.result.routesHeading}</h2>
      <p className="hint">{t.result.routeHint}</p>
      <div className="team-columns mt-4" data-testid="routes">
        <div className="team-grid">
          {TEAMS.map((team, index) => {
            const members = order.filter((id) => outcome.teams?.[id] === team);
            const arrived = members.filter((id) => outcome.arrivals.includes(id)).length;
            const fold = folds[index]!;
            return (
              <section key={team} data-testid={`routes-team-${team}`}>
                <h3>
                  <TeamHead team={team} aside={t.teams.arrived(arrived, members.length)} />
                </h3>
                <ul>
                  {fold.shown.map((id) => {
                    const record = outcome.routes[id];
                    const done = outcome.arrivals.includes(id);
                    return (
                      <li
                        key={id}
                        className={`route-item${fold.crowd && id === view.you.id ? ' is-own' : ''}`}
                      >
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
                {screen && fold.rest > 0 && (
                  <p className="crowd-rest" data-testid="crowd-rest">
                    {t.crowd.others(fold.rest)}
                  </p>
                )}
              </section>
            );
          })}
        </div>
        <FoldFoot
          className="mt-3"
          fold={{
            shown: [],
            rest: 0,
            foldable: folds.some((fold) => fold.foldable),
            crowd: folds.some((fold) => fold.crowd),
            open: unfolded,
            total: order.length,
            toggle: () => setUnfolded(!unfolded),
          }}
        />
      </div>
    </section>
  );
}

function Routes({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  const fold = useFold(finishOrder(outcome), playerFold(view));
  return (
    <section className="panel" aria-label={t.result.routesHeading}>
      <h2 className="panel-tag">{t.result.routesHeading}</h2>
      <p className="hint">{t.result.routeHint}</p>
      <ul className="route-list mt-3" data-testid="routes">
        {fold.shown.map((id) => (
          <li key={id} className={`route-item${fold.crowd && id === view.you.id ? ' is-own' : ''}`}>
            <p className="font-medium wrap-anywhere">{playerName(view.players, id)}</p>
            <RouteTitles route={outcome.routes[id]?.route ?? []} />
          </li>
        ))}
      </ul>
      <FoldFoot fold={fold} className="mt-3" />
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

/** How long until the session moves on by itself, said for what comes next. */
function AdvanceCountdown({ at, last }: { at: number; last: boolean }) {
  const clock = formatClock(useRemainingMs(at));
  return (
    <p className="auto-advance-line" role="timer" data-testid="auto-countdown">
      {last ? t.result.autoFinal(clock) : t.result.autoNext(clock)}
    </p>
  );
}

/**
 * "Lanjut otomatis" at a round's result: the countdown everyone sees, or that it is paused. The
 * host can pause it and start it afresh, and reads why an automatic start was refused.
 */
function AutoAdvance({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  const advance = view.advance;
  if (advance === null) return null;
  const paused = advance.at === null;
  return (
    <div className="auto-advance" data-testid="auto-advance">
      {advance.at === null ? (
        <p className="auto-advance-line" data-testid="auto-paused">
          {t.result.autoPaused}
        </p>
      ) : (
        <AdvanceCountdown at={advance.at} last={view.outcomes.length >= view.settings.roundCount} />
      )}
      {view.you.isHost && (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => void send('host:advance', { paused: !paused })}
        >
          {paused ? t.result.autoResume : t.result.autoPause}
        </button>
      )}
      {view.you.isHost && advance.refused !== null && (
        <p role="alert" className="notice auto-advance-refused" data-testid="auto-refused">
          {t.lobby.blocked[advance.refused] ?? noticeText(advance.refused)}
        </p>
      )}
    </div>
  );
}

/**
 * Why "Ronde berikutnya" was refused. Pressed just as the countdown of "Lanjut otomatis" ran
 * out, the session has already moved on: that is what the host wanted, so nothing is said.
 */
function nextNoticeText(reason: FailureReason): string | null {
  return reason === 'wrong-phase' ? null : noticeText(reason);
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
        onClick={() => void send('host:next', {}, { explain: nextNoticeText })}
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
  const screens = view.players.filter((p) => p.role === 'presenter');
  const fold = useFold(rows, {
    screen: view.you.role === 'presenter',
    isOwn: (player) => player.id === view.you.id,
    pinOwn: 'first',
  });
  if (rows.length === 0 && !screens.some((p) => canSetScreen(view, p))) return null;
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
          {fold.shown.map((player) => (
            <tr
              key={player.id}
              data-testid="next-player"
              className={fold.crowd && player.id === view.you.id ? 'is-own' : undefined}
            >
              <td className="w-full">
                <Avatar name={player.name} tone={rows.indexOf(player)} />
                <span className="p-name font-medium wrap-anywhere">{player.name}</span>
                <span className="text-muted">
                  {player.id === view.you.id && ` ${t.lobby.youTag}`}
                  {player.watching && ` ${t.lobby.watchingTag}`}
                </span>
                {!player.connected && <span className="text-stop"> {t.lobby.disconnectedTag}</span>}
              </td>
              <td>
                <div className="row-actions">
                  <WatchToggle player={player} />
                  {canSetScreen(view, player) && <ScreenToggle player={player} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <FoldFoot fold={fold} className="mt-3" />
      <ScreenList view={view} />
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
        <AutoAdvance view={view} />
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
              <StandingsTable
                rows={standings}
                players={view.players}
                youId={view.you.id}
                screen={presenting}
              />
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
