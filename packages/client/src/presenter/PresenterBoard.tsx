import type { BoardRow, PlayerView } from '@wiki-sprint/shared';
import { BoardArticle, BoardStatus, playerName } from '../components/Board';
import { t } from '../text/id';

// More rows than this split into two columns, so a full room fits one screen.
const ROWS_PER_COLUMN = 4;

function columns(rows: BoardRow[]): BoardRow[][] {
  if (rows.length <= ROWS_PER_COLUMN) return [rows];
  const half = Math.ceil(rows.length / 2);
  return [rows.slice(0, half), rows.slice(half)];
}

/** The board for the big screen, in large ruled rows: steps and arrival, plus each article in a cooperative mode. */
export function PresenterBoard({
  rows,
  players,
  showArticles,
}: {
  rows: BoardRow[];
  players: PlayerView[];
  showArticles: boolean;
}) {
  return (
    <div className="p-board" data-testid="presenter-board">
      {columns(rows).map((column, index) => (
        <table key={index} className="ruled">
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
            {column.map((row) => (
              <tr key={row.playerId}>
                <td className={showArticles ? 'board-name-cell w-full' : 'w-full'}>
                  <span className="p-name" data-testid="presenter-name">
                    {playerName(players, row.playerId)}
                  </span>
                  {showArticles && <BoardArticle row={row} />}
                </td>
                <td className="num p-steps pr-4 text-right">{row.steps}</td>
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
