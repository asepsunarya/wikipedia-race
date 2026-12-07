import { useState } from 'react';
import type { ReactNode } from 'react';
import type { BoardRow, PlayerView } from '@wiki-sprint/shared';
import { t } from '../text/id';
import { CheckIcon } from './icons';

export function playerName(players: PlayerView[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? '';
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
 * The players' board: steps and arrival only. Docked, it collapses into a bar
 * at the bottom of small screens and sits in the side column on wide ones.
 */
export function Board({
  rows,
  players,
  youId,
  docked = false,
  children,
}: {
  rows: BoardRow[];
  players: PlayerView[];
  youId: string;
  docked?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const name = (id: string): string => playerName(players, id);
  return (
    <section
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
            {rows.map((row) => (
              <span key={row.playerId} className={row.arrived ? 'text-go' : undefined}>
                {name(row.playerId)} <span className="num">{row.steps}</span>
              </span>
            ))}
          </span>
          <span className="text-sm font-medium underline">
            {open ? t.board.hide : t.board.show}
          </span>
        </button>
      )}
      <div className="board-body">
        <h2 className="label board-heading">{t.board.heading}</h2>
        <table className="ruled mt-3">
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
            {rows.map((row) => (
              <tr key={row.playerId}>
                <td className="w-full break-all">
                  <span className="font-medium">{name(row.playerId)}</span>
                  {row.playerId === youId && <span className="text-muted"> {t.lobby.youTag}</span>}
                </td>
                <td className="num pr-4 text-right" data-testid="board-steps">
                  {row.steps}
                </td>
                <td className="whitespace-nowrap">
                  <BoardStatus row={row} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {children}
      </div>
    </section>
  );
}
