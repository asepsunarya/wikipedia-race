import type { ClientView, PlayerView, StandingRow } from '@wiki-sprint/shared';
import { playerName } from '../components/Board';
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

export function FinalResult({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  const notice = useSession((s) => s.notice);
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
      <div className="result-table mt-8 max-w-3xl">
        <StandingsTable rows={rows} players={view.players} full />
      </div>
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
