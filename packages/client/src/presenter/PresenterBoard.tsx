import type { BoardRow, PlayerView, TeamId } from '@wiki-sprint/shared';
import { BoardArticle, BoardStatus, HintTag, playerName } from '../components/Board';
import { SCREEN_ROWS, rankedBoard } from '../components/Crowd';
import { TEAMS, TeamHead, arrivedText, teamRows } from '../components/Team';
import { t } from '../text/id';

// More rows than this split into two columns, so a full room fits one screen.
const ROWS_PER_COLUMN = 4;
// A crowd's rows that also name an article are two lines high: one row fewer fits a column.
const CROWD_ARTICLE_ROWS = 3;

/** `all` is every row the column stands for; `rows` are the ones it shows. */
type Column = { team: TeamId | null; rows: BoardRow[]; all: BoardRow[] };

/**
 * Up to eight players, every row in board order, as a room of eight always was. More than that
 * do not fit a screen that never scrolls: the rows are ranked and only the top ones are shown,
 * four to a column, or three where each row also names an article.
 */
function columns(
  rows: BoardRow[],
  players: PlayerView[],
  byTeam: boolean,
  showArticles: boolean,
): Column[] {
  const many = rows.length > SCREEN_ROWS;
  const ordered = many ? rankedBoard(rows) : rows;
  const perColumn = many && showArticles ? CROWD_ARTICLE_ROWS : ROWS_PER_COLUMN;
  if (byTeam)
    return TEAMS.map((team) => {
      const all = teamRows(ordered, players, team);
      return { team, rows: many ? all.slice(0, perColumn) : all, all };
    });
  const top = ordered.slice(0, 2 * perColumn);
  if (top.length <= ROWS_PER_COLUMN) return [{ team: null, rows: top, all: rows }];
  const half = Math.ceil(top.length / 2);
  return [
    { team: null, rows: top.slice(0, half), all: rows },
    { team: null, rows: top.slice(half), all: rows },
  ];
}

/** Who a list leaves out, and of those how many are still underway or dropped. */
function restLine(all: BoardRow[], shown: BoardRow[]): string {
  const rest = all.filter((row) => !shown.includes(row));
  const dropped = rest.filter((row) => row.dropped && !row.arrived).length;
  const underway = rest.filter((row) => !row.arrived && !row.dropped).length;
  return [
    t.crowd.others(rest.length),
    ...(underway > 0 ? [t.crowd.underway(underway)] : []),
    ...(dropped > 0 ? [t.crowd.dropped(dropped)] : []),
  ].join(' · ');
}

/**
 * The board for the big screen, in large ruled rows: steps and arrival, each article where the
 * view gives it, and with `byTeam` one column per team under its name and arrived count. Past
 * eight players it shows the top rows and says in one line who it leaves out.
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
  const shownColumns = columns(rows, players, byTeam, showArticles);
  const shown = shownColumns.flatMap((column) => column.rows);
  return (
    <div
      className={`p-board${rows.length > SCREEN_ROWS ? ' is-crowd' : ''}`}
      data-testid="presenter-board"
    >
      {shownColumns.map((column, index) => (
        <table
          key={index}
          className="ruled"
          data-testid={column.team === null ? undefined : `board-team-${column.team}`}
        >
          {column.team !== null && (
            <caption className="p-team-caption">
              <TeamHead team={column.team} aside={arrivedText(column.all)} />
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
          {column.team !== null && column.all.length > column.rows.length && (
            <tfoot>
              <tr>
                <td colSpan={3} className="crowd-rest" data-testid="crowd-rest">
                  {restLine(column.all, column.rows)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      ))}
      {!byTeam && rows.length > shown.length && (
        <p className="crowd-rest p-board-rest" data-testid="crowd-rest">
          {restLine(rows, shown)}
        </p>
      )}
    </div>
  );
}
