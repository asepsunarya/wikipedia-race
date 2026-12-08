import type { ReactNode } from 'react';
import type {
  ClientView,
  PlayerView,
  RoundOutcome,
  SessionResult,
  StandingRow,
} from '@wiki-sprint/shared';
import { playerName } from '../components/Board';
import { FoldFoot, useFold } from '../components/Crowd';
import { TEAMS, TeamLabel, TeamMarker } from '../components/Team';
import { formatClock } from '../state/clock';
import { useSession } from '../state/store';
import { t } from '../text/id';

/** Players a verdict line names before it counts the rest. */
const NAMED_WINNERS = 3;

/**
 * Standings as a ruled table; `full` adds the tie-breaker columns. A long table is folded: a
 * presenter screen (`screen`) shows the top rows and counts the rest, a phone in a crowd shows
 * the top rows and, with its rank, the row of the viewer (`youId`), until all are asked for.
 */
export function StandingsTable({
  rows,
  players,
  full = false,
  youId,
  screen = false,
}: {
  rows: StandingRow[];
  players: PlayerView[];
  full?: boolean;
  youId?: string;
  screen?: boolean;
}) {
  const fold = useFold(rows, { screen, isOwn: (row) => row.playerId === youId });
  const rowClass = (row: StandingRow): string | undefined =>
    [
      ...(row.rank === 1 && row.points > 0 ? ['is-first'] : []),
      ...(fold.crowd && row.playerId === youId ? ['is-own'] : []),
    ].join(' ') || undefined;
  return (
    <>
      <table className="ruled" data-testid="standings">
        <thead>
          <tr>
            <th scope="col" className="w-12 sm:w-24">
              <span className="sm:hidden" aria-hidden="true">
                {t.final.rankShort}
              </span>
              <span className="max-sm:sr-only">{t.final.rank}</span>
            </th>
            <th scope="col">{t.final.player}</th>
            {full && (
              <>
                <th scope="col" className="pr-4 text-right">
                  {t.final.rounds}
                </th>
                <th scope="col" className="pr-4 text-right">
                  {t.final.steps}
                </th>
              </>
            )}
            <th scope="col" className="text-right">
              {t.final.points}
            </th>
          </tr>
        </thead>
        <tbody>
          {fold.shown.map((row) => (
            <tr key={row.playerId} className={rowClass(row)}>
              <td>
                <span className="num rank-badge">{row.rank}</span>
              </td>
              <td className="w-full font-medium wrap-anywhere">
                {playerName(players, row.playerId)}
              </td>
              {full && (
                <>
                  <td className="num pr-4 text-right">{row.roundsCompleted}</td>
                  <td className="num pr-4 text-right">{row.totalSteps}</td>
                </>
              )}
              <td className="text-right" data-testid="points">
                <span className="num points-pill">{row.points}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <FoldFoot fold={fold} className="mt-3" />
    </>
  );
}

type TeamResult = Extract<SessionResult, { mode: 'tim-lawan-tim' }>;

/** Rounds won by each team, and the draws. */
export function TeamScore({ result }: { result: TeamResult }) {
  return (
    <table className="ruled" data-testid="team-score">
      <thead>
        <tr>
          <th scope="col">{t.final.team}</th>
          <th scope="col" className="text-right">
            {t.final.wins}
          </th>
        </tr>
      </thead>
      <tbody>
        {TEAMS.map((team) => (
          <tr key={team}>
            <th scope="row" className="team-cell w-full">
              <TeamLabel team={team} />
            </th>
            <td className="text-right" data-testid={`score-${team}`}>
              <span className="num points-pill">{result.wins[team]}</span>
            </td>
          </tr>
        ))}
        <tr>
          <th scope="row" className="team-cell w-full">
            {t.final.draws}
          </th>
          <td className="text-right" data-testid="score-draws">
            <span className="num points-pill">{result.draws}</span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** The session's outcome in one line, as large as the screen allows. */
function Verdict({ children }: { children: ReactNode }) {
  return <p className="final-verdict">{children}</p>;
}

/** The two-team session: the winner or a draw, the score, and who took each round. */
function TeamSummary({ view, result }: { view: ClientView; result: TeamResult }) {
  return (
    <>
      <Verdict>
        <span className="target-sign inline-flex items-center gap-[0.3em]">
          {result.winner !== 'draw' && <TeamMarker team={result.winner} />}
          <span data-testid="team-winner">
            {result.winner === 'draw'
              ? t.final.draw
              : t.final.teamWinner(t.teams.names[result.winner])}
          </span>
        </span>
      </Verdict>
      <div className="result-table final-table mt-8 grid items-start gap-10 md:grid-cols-2">
        <TeamScore result={result} />
        <table className="ruled" data-testid="rounds">
          <thead>
            <tr>
              <th scope="col" className="w-24 whitespace-nowrap">
                {t.final.round}
              </th>
              <th scope="col">{t.final.outcome}</th>
            </tr>
          </thead>
          <tbody>
            {view.outcomes.map((outcome) => (
              <tr key={outcome.index}>
                <td className="num">{outcome.index + 1}</td>
                <td className="w-full font-medium">
                  {outcome.winner === 'a' || outcome.winner === 'b' ? (
                    <TeamLabel team={outcome.winner} />
                  ) : (
                    t.result.draw
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** What a cooperative session adds up besides the rounds won, in total and per round. */
type CoopTally = {
  label: string;
  total: string;
  testId: string;
  column: string;
  cell(outcome: RoundOutcome): ReactNode;
};

const NO_TIME_LEFT = (
  <>
    <span aria-hidden="true">–</span>
    <span className="sr-only">{t.final.noTimeLeft}</span>
  </>
);

function timeLeftTally(result: Extract<SessionResult, { mode: 'tim-lawan-waktu' }>): CoopTally {
  return {
    label: t.final.totalTimeLeft,
    total: formatClock(result.timeLeftMs),
    testId: 'total-time-left',
    column: t.final.timeLeft,
    cell: (outcome) => (outcome.success ? formatClock(outcome.timeLeftMs) : NO_TIME_LEFT),
  };
}

function stepsTally(result: Extract<SessionResult, { mode: 'estafet' }>): CoopTally {
  return {
    label: t.relay.totalSteps,
    total: String(result.totalSteps),
    testId: 'total-steps',
    column: t.final.steps,
    cell: (outcome) => outcome.relayRoute?.steps ?? 0,
  };
}

/**
 * The cooperative session (Tim Lawan Waktu, Estafet): how many rounds the room won, the tally
 * (time left, or steps), and each round.
 */
function CoopSummary({
  view,
  successes,
  rounds,
  tally,
}: {
  view: ClientView;
  successes: number;
  rounds: number;
  tally: CoopTally;
}) {
  return (
    <>
      <div className="final-coop" data-testid="coop-result">
        <Verdict>
          <span className={successes > 0 ? 'text-go' : undefined}>
            {t.final.coopResult(successes, rounds)}
          </span>
        </Verdict>
        <p className="final-tally">
          <span className="label">{tally.label}</span>
          <span className="num" data-testid={tally.testId}>
            {tally.total}
          </span>
        </p>
      </div>
      <div className="result-table final-table mt-8">
        <table className="ruled" data-testid="rounds">
          <thead>
            <tr>
              <th scope="col" className="w-24 whitespace-nowrap">
                {t.final.round}
              </th>
              <th scope="col">{t.final.outcome}</th>
              <th scope="col" className="text-right whitespace-nowrap">
                {tally.column}
              </th>
            </tr>
          </thead>
          <tbody>
            {view.outcomes.map((outcome) => (
              <tr key={outcome.index}>
                <td className="num">{outcome.index + 1}</td>
                <td className={`w-full font-medium ${outcome.success ? 'text-go' : 'text-stop'}`}>
                  {outcome.success ? t.result.success : t.result.failure}
                </td>
                <td className="num text-right">{tally.cell(outcome)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function FinalResult({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  const notice = useSession((s) => s.notice);
  const session = view.session;
  const cooperative =
    session.mode === 'tim-lawan-waktu'
      ? { ...session, tally: timeLeftTally(session) }
      : session.mode === 'estafet'
        ? { ...session, tally: stepsTally(session) }
        : null;
  const teams = session.mode === 'tim-lawan-tim' ? session : null;
  const rows = session.mode === 'balapan' ? session.standings : [];
  // With no points at all there is no champion, only a shared last place.
  const winners = rows
    .filter((row) => row.rank === 1 && row.points > 0)
    .map((row) => playerName(view.players, row.playerId));
  return (
    <div className="shell result-screen">
      <section className="panel final-panel" aria-labelledby="final-heading">
        <h1 id="final-heading" className="panel-tag">
          {t.final.heading}
        </h1>
        {winners.length > 0 && (
          <Verdict>
            <span className="target-sign">
              {t.final.winner(
                winners.length > NAMED_WINNERS
                  ? t.crowd.winners(
                      winners.slice(0, NAMED_WINNERS).join(', '),
                      winners.length - NAMED_WINNERS,
                    )
                  : winners.join(', '),
              )}
            </span>
          </Verdict>
        )}
        {notice !== null && (
          <p role="alert" className="notice mt-6">
            {notice}
          </p>
        )}
        {teams !== null ? (
          <TeamSummary view={view} result={teams} />
        ) : cooperative !== null ? (
          <CoopSummary
            view={view}
            successes={cooperative.successes}
            rounds={cooperative.rounds}
            tally={cooperative.tally}
          />
        ) : (
          <div className="result-table final-table mt-8">
            <StandingsTable
              rows={rows}
              players={view.players}
              full
              youId={view.you.id}
              screen={view.you.role === 'presenter'}
            />
          </div>
        )}
      </section>
      <div className="panel start-panel">
        {view.you.isHost ? (
          <button
            type="button"
            className="btn btn-primary btn-large w-full sm:w-auto sm:min-w-48"
            onClick={() => void send('host:again', {})}
          >
            {t.final.again}
          </button>
        ) : (
          <p className="wait-note">{t.final.waitForHost}</p>
        )}
      </div>
    </div>
  );
}
