import type { BoardRow, PlayerView, TeamId } from '@wiki-sprint/shared';
import { BoardArticle, BoardStatus, HintTag, playerName } from '../components/Board';
import { TEAMS, TeamHead, arrivedText, teamRows } from '../components/Team';
import { t } from '../text/id';

// More rows than this split into two columns, so a full room fits one screen.
const ROWS_PER_COLUMN = 4;

type Column = { team: TeamId | null; rows: BoardRow[] };

function columns(rows: BoardRow[], players: PlayerView[], byTeam: boolean): Column[] {
  if (byTeam) return TEAMS.map((team) => ({ team, rows: teamRows(rows, players, team) }));
  if (rows.length <= ROWS_PER_COLUMN) return [{ team: null, rows }];
  const half = Math.ceil(rows.length / 2);
  return [
    { team: null, rows: rows.slice(0, half) },
    { team: null, rows: rows.slice(half) },
  ];
}

/**
 * The board for the big screen, in large ruled rows: steps and arrival, each article where the
 * view gives it, and with `byTeam` one column per team under its name and arrived count.
 */
export function PresenterBoard({
  rows,
  players,
  showArticles,
  byTeam = false,
}: {
  rows: BoardRow[];
  players: PlayerView[];
  showArticles: boolean;
  byTeam?: boolean;
}) {
  return (
    <div className="p-board" data-testid="presenter-board">
      {columns(rows, players, byTeam).map((column, index) => (
        <table
          key={index}
          className="ruled"
          data-testid={column.team === null ? undefined : `board-team-${column.team}`}
        >
          {column.team !== null && (
            <caption className="p-team-caption">
              <TeamHead team={column.team} aside={arrivedText(column.rows)} />
            </caption>
          )}
          <thead>
            <tr>
              <th scope="col">{t.board.player}</th>
              <th scope="col" className="pr-4 text-right">
                {t.board.steps}
              </th>
              <th scope="col">{t.board.status}</th>
            </tr>
          </thead>
          <tbody>
            {column.rows.map((row) => (
              <tr key={row.playerId}>
                <td className={showArticles ? 'board-name-cell w-full' : 'w-full'}>
                  <span className="p-name" data-testid="presenter-name">
                    {playerName(players, row.playerId)}
                  </span>
                  {row.hinted && <HintTag />}
                  {showArticles && <BoardArticle row={row} />}
                </td>
                <td className="p-steps pr-4 text-right">
                  <span className="num step-badge">{row.steps}</span>
                </td>
                <td className="p-status whitespace-nowrap">
                  <BoardStatus row={row} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}
