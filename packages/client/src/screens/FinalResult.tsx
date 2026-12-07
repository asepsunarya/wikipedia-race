import type { ClientView, PlayerView, SessionResult, StandingRow } from '@wiki-sprint/shared';
import { playerName } from '../components/Board';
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

/** The cooperative session: how many rounds the room won, the time that was left, and each round. */
function CoopSummary({
  view,
  result,
}: {
  view: ClientView;
  result: Extract<SessionResult, { mode: 'tim-lawan-waktu' }>;
}) {
  return (
    <>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1" data-testid="coop-result">
        <span className="text-2xl font-semibold text-go">
          {t.final.coopResult(result.successes, result.rounds)}
        </span>
        <span className="text-muted">
          {t.final.totalTimeLeft}{' '}
          <span className="num text-ink" data-testid="total-time-left">
            {formatClock(result.timeLeftMs)}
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
                {t.final.timeLeft}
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
                <td className="num text-right">
                  {outcome.success ? (
                    formatClock(outcome.timeLeftMs)
                  ) : (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">{t.final.noTimeLeft}</span>
                    </>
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

export function FinalResult({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  const notice = useSession((s) => s.notice);
  const cooperative = view.session?.mode === 'tim-lawan-waktu' ? view.session : null;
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
      {cooperative === null ? (
        <div className="result-table mt-8 max-w-3xl">
          <StandingsTable rows={rows} players={view.players} full />
        </div>
      ) : (
        <CoopSummary view={view} result={cooperative} />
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
