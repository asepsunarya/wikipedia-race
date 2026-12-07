import type { ReactNode } from 'react';
import type {
  ClientView,
  PlayerView,
  RoundOutcome,
  SessionResult,
  StandingRow,
} from '@wiki-sprint/shared';
import { playerName } from '../components/Board';
import { TEAMS, TeamLabel, TeamMarker } from '../components/Team';
import { formatClock } from '../state/clock';
import { useSession } from '../state/store';
import { t } from '../text/id';

/** Standings as a ruled table; `full` adds the tie-breaker columns. */
export function StandingsTable({
  rows,
  players,
  full = false,
}: {
  rows: StandingRow[];
  players: PlayerView[];
  full?: boolean;
}) {
  return (
    <table className="ruled" data-testid="standings">
      <thead>
        <tr>
          <th scope="col" className="w-24">
            {t.final.rank}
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
        {rows.map((row) => (
          <tr key={row.playerId}>
            <td className="num">{row.rank}</td>
            <td className="w-full font-medium break-all">{playerName(players, row.playerId)}</td>
            {full && (
              <>
                <td className="num pr-4 text-right">{row.roundsCompleted}</td>
                <td className="num pr-4 text-right">{row.totalSteps}</td>
              </>
            )}
            <td className="num text-right text-lg" data-testid="points">
              {row.points}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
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
            <td className="num text-right text-lg" data-testid={`score-${team}`}>
              {result.wins[team]}
            </td>
          </tr>
        ))}
        <tr>
          <th scope="row" className="team-cell w-full">
            {t.final.draws}
          </th>
          <td className="num text-right text-lg" data-testid="score-draws">
            {result.draws}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** The two-team session: the winner or a draw, the score, and who took each round. */
function TeamSummary({ view, result }: { view: ClientView; result: TeamResult }) {
  return (
    <>
      <p className="mt-4">
        <span className="target-sign inline-flex items-center gap-2 text-xl">
          {result.winner !== 'draw' && <TeamMarker team={result.winner} />}
          <span data-testid="team-winner">
            {result.winner === 'draw'
              ? t.final.draw
              : t.final.teamWinner(t.teams.names[result.winner])}
          </span>
        </span>
      </p>
      <div className="result-table mt-8 grid max-w-3xl items-start gap-10 md:grid-cols-2">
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
      <p className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1" data-testid="coop-result">
        <span className="text-2xl font-semibold text-go">
          {t.final.coopResult(successes, rounds)}
        </span>
        <span className="text-muted">
          {tally.label}{' '}
          <span className="num text-ink" data-testid={tally.testId}>
            {tally.total}
          </span>
        </span>
      </p>
      <div className="result-table mt-8 max-w-3xl">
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
  const teams = view.session?.mode === 'tim-lawan-tim' ? view.session : null;
  const rows = view.session?.mode === 'balapan' ? view.session.standings : [];
  const winners = rows
    .filter((row) => row.rank === 1)
    .map((row) => playerName(view.players, row.playerId));
  return (
    <div className="shell pt-8 md:pt-12">
      <h1 className="text-3xl font-semibold">{t.final.heading}</h1>
      {winners.length > 0 && (
        <p className="mt-4">
          <span className="target-sign text-xl">{t.final.winner(winners.join(', '))}</span>
        </p>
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
        <div className="result-table mt-8 max-w-3xl">
          <StandingsTable rows={rows} players={view.players} full />
        </div>
      )}
      <div className="mt-10 max-w-3xl">
        {view.you.isHost ? (
          <button
            type="button"
            className="btn btn-primary w-full sm:w-auto sm:min-w-40"
            onClick={() => void send('host:again', {})}
          >
            {t.final.again}
          </button>
        ) : (
          <p className="text-muted">{t.final.waitForHost}</p>
        )}
      </div>
    </div>
  );
}
