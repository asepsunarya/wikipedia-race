import { useState } from 'react';
import type { ReactNode, Ref } from 'react';
import type { BoardRow, PlayerView } from '@wiki-sprint/shared';
import { t } from '../text/id';
import { FoldFoot, boardCounts, foldRows, isCrowd, rankedBoard } from './Crowd';
import { CheckIcon } from './icons';
import { TEAMS, TeamHead, TeamMarker, arrivedText, teamRows } from './Team';

const ROUTE_SEPARATOR = '\u203A';

export function playerName(players: PlayerView[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? '';
}

/** The small tag on a player who took the round's hint. */
export function HintTag() {
  return (
    <span className="hint-tag" data-testid="hint-tag">
      {t.hint.tag}
    </span>
  );
}

/** Arrived, dropped or still underway, as one short word. */
export function BoardStatus({ row }: { row: BoardRow }) {
  if (row.arrived)
    return (
      <span className="inline-flex items-center gap-1 font-medium text-go">
        <CheckIcon />
        {t.board.arrived}
      </span>
    );
  if (row.dropped) return <span className="text-stop">{t.board.dropped}</span>;
  return <span className="text-muted">{t.board.underway}</span>;
}

/**
 * The article a player has open, or the whole route once they arrived. `wrap` lets a route run
 * over several lines; otherwise it is one line, cut with an ellipsis and complete in the tooltip.
 * With a `label`, only the article of a player still underway is shown, after the label; an
 * arrived player has the arrival mark instead.
 */
export function BoardArticle({
  row,
  wrap = false,
  label,
}: {
  row: BoardRow;
  wrap?: boolean;
  label?: string;
}) {
  if (label !== undefined) {
    if (row.arrived || row.current === null) return null;
    return (
      <span className="board-article" title={row.current} data-testid="board-article">
        {label} <span className="board-article-title">{row.current}</span>
      </span>
    );
  }
  if (row.arrived && row.route !== null) {
    if (wrap)
      return (
        <ol className="route board-route" data-testid="board-article">
          {row.route.map((title, index) => (
            <li key={index}>{title}</li>
          ))}
        </ol>
      );
    const text = row.route.join(` ${ROUTE_SEPARATOR} `);
    return (
      <span className="board-article" title={text} data-testid="board-article">
        {text}
      </span>
    );
  }
  if (row.current === null) return null;
  return (
    <span className="board-article" title={row.current} data-testid="board-article">
      {row.current}
    </span>
  );
}

/**
 * The players' board: steps and arrival, and each player's article where the view gives it.
 * `articleLabel` shows, after that label, only where the players still underway are.
 * `byTeam` groups the rows under the two teams. Docked, it collapses into a bar at the bottom
 * of small screens and sits in the side column on wide ones. In a crowd the rows are ranked,
 * the viewer's own row comes first, the bar counts arrivals instead of naming everyone, and
 * the list is folded until it is asked for.
 */
export function Board({
  rows,
  players,
  youId,
  docked = false,
  showArticles = false,
  articleLabel,
  byTeam = false,
  ref,
  children,
}: {
  rows: BoardRow[];
  players: PlayerView[];
  youId: string;
  docked?: boolean;
  showArticles?: boolean;
  articleLabel?: string;
  byTeam?: boolean;
  ref?: Ref<HTMLElement>;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const name = (id: string): string => playerName(players, id);
  const [unfolded, setUnfolded] = useState(false);
  const crowd = isCrowd(rows.length);
  const ordered = crowd ? rankedBoard(rows) : rows;
  const fold = (teamRows: BoardRow[]) =>
    foldRows(teamRows, unfolded, {
      screen: false,
      isOwn: (row) => row.playerId === youId,
      pinOwn: 'first',
    });
  const groups = byTeam
    ? TEAMS.map((team) => ({ team, rows: teamRows(ordered, players, team) }))
    : [{ team: null, rows: ordered }];
  const folds = groups.map((group) => fold(group.rows));
  const boardRow = (row: BoardRow) => (
    <tr key={row.playerId} className={crowd && row.playerId === youId ? 'is-own' : undefined}>
      <td className={showArticles ? 'board-name-cell w-full' : 'w-full wrap-anywhere'}>
        <span className="font-medium wrap-anywhere">{name(row.playerId)}</span>
        {row.playerId === youId && <span className="text-muted"> {t.lobby.youTag}</span>}
        {row.hinted && <HintTag />}
        {showArticles && <BoardArticle row={row} wrap label={articleLabel} />}
      </td>
      <td className="num pr-4 text-right" data-testid="board-steps">
        {row.steps}
      </td>
      <td className="whitespace-nowrap">
        <BoardStatus row={row} />
      </td>
    </tr>
  );
  return (
    <section
      ref={ref}
      data-testid="board"
      aria-label={t.board.heading}
      className={docked ? `board-dock${open ? ' is-open' : ''}` : undefined}
    >
      {docked && (
        <button
          type="button"
          className="board-toggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="label">{t.board.heading}</span>
          <span className="board-summary">
            {byTeam
              ? groups.map((group) => (
                  <span key={group.team} className="inline-flex items-center gap-2">
                    {group.team !== null && (
                      <>
                        <TeamMarker team={group.team} />
                        <span className="font-semibold" aria-hidden="true">
                          {t.teams.short[group.team]}
                        </span>
                        <span className="sr-only">{t.teams.names[group.team]}</span>
                      </>
                    )}
                    <span className="num" aria-hidden="true">
                      {group.rows.filter((r) => r.arrived).length}/{group.rows.length}
                    </span>
                    <span className="sr-only">{arrivedText(group.rows)}</span>
                  </span>
                ))
              : crowd
                ? [
                    <span key="count" data-testid="summary-count">
                      <span className="num" aria-hidden="true">
                        {rows.filter((row) => row.arrived).length}/{rows.length}
                      </span>
                      <span className="sr-only">{arrivedText(rows)}</span>
                    </span>,
                  ]
                : rows.map((row) =>
                    row.arrived ? (
                      <span
                        key={row.playerId}
                        className="inline-flex items-center gap-1 text-go"
                        data-testid="summary-arrived"
                      >
                        <CheckIcon />
                        <span className="sr-only">{t.board.arrived}</span>
                        {name(row.playerId)} <span className="num">{row.steps}</span>
                      </span>
                    ) : (
                      <span key={row.playerId}>
                        {name(row.playerId)} <span className="num">{row.steps}</span>
                      </span>
                    ),
                  )}
          </span>
          <span className="text-sm font-medium underline">
            {open ? t.board.hide : t.board.show}
          </span>
        </button>
      )}
      <div className="board-body">
        <h2 className="panel-tag board-heading">{t.board.heading}</h2>
        {crowd && (
          <p className="hint crowd-counts" data-testid="board-counts">
            {boardCounts(rows)}
          </p>
        )}
        <table className="ruled">
          <thead>
            <tr>
              <th scope="col">{t.board.player}</th>
              <th scope="col" className="pr-4 text-right">
                {t.board.steps}
              </th>
              <th scope="col">{t.board.status}</th>
            </tr>
          </thead>
          {groups.map((group, index) =>
            group.team === null ? (
              <tbody key="all">{folds[index]!.shown.map(boardRow)}</tbody>
            ) : (
              <tbody key={group.team} data-testid={`board-team-${group.team}`}>
                <tr className="board-team-head">
                  <th scope="rowgroup" colSpan={3}>
                    <TeamHead team={group.team} aside={arrivedText(group.rows)} />
                  </th>
                </tr>
                {folds[index]!.shown.map(boardRow)}
              </tbody>
            ),
          )}
        </table>
        <FoldFoot
          className="mt-3"
          fold={{
            shown: [],
            rest: folds.reduce((sum, each) => sum + each.rest, 0),
            foldable: folds.some((each) => each.foldable),
            crowd,
            open: unfolded,
            total: rows.length,
            toggle: () => setUnfolded(!unfolded),
          }}
        />
        {children}
      </div>
    </section>
  );
}
