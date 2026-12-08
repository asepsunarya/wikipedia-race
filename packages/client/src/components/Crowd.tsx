import { useState } from 'react';
import type { BoardRow } from '@wiki-sprint/shared';
import { t } from '../text/id';

/** A room with more players than this is a crowd: a phone folds its lists and sums them up. */
export const CROWD_MIN_PLAYERS = 20;
/** Rows a folded list on a phone shows before the rest is asked for. */
export const FOLDED_ROWS = 10;
/**
 * Rows of players a presenter screen shows in one list. It never scrolls and its names stay
 * large, so this is what a room of eight took; the rest becomes one summary line.
 */
export const SCREEN_ROWS = 8;
/** Names the presenter lobby shows as chips, in two columns. */
export const SCREEN_CHIPS = 16;

export function isCrowd(players: number): boolean {
  return players > CROWD_MIN_PLAYERS;
}

export type FoldOptions<T> = {
  /** A presenter screen: the top rows and a count of the rest, with nothing to open. */
  screen: boolean;
  /** The viewer's own row, which a folded list on a phone never hides. */
  isOwn?: (row: T) => boolean;
  /** Where the own row goes in a crowd: before all others, or after the top rows when folded. */
  pinOwn?: 'first' | 'after';
  /** Rows a presenter screen shows; `SCREEN_ROWS` unless the place has room for another count. */
  screenRows?: number;
};

export type Folded<T> = {
  shown: T[];
  /** How many rows are not shown. */
  rest: number;
  /** The list is long enough for a phone to fold it. */
  foldable: boolean;
  /** The list is a crowd's: the own row is marked, wherever it stands. */
  crowd: boolean;
};

/**
 * The rows of a list of players as one screen shows them. Up to eight on a presenter screen and
 * up to twenty on a phone, that is every row in its own order, as before rooms grew.
 */
export function foldRows<T>(rows: T[], open: boolean, options: FoldOptions<T>): Folded<T> {
  const { screen, isOwn, pinOwn = 'after', screenRows = SCREEN_ROWS } = options;
  if (screen) {
    const shown = rows.slice(0, screenRows);
    return { shown, rest: rows.length - shown.length, foldable: false, crowd: false };
  }
  if (!isCrowd(rows.length)) return { shown: rows, rest: 0, foldable: false, crowd: false };
  const own = isOwn === undefined ? undefined : rows.find(isOwn);
  const ordered =
    own !== undefined && pinOwn === 'first' ? [own, ...rows.filter((row) => row !== own)] : rows;
  if (open) return { shown: ordered, rest: 0, foldable: true, crowd: true };
  const top = ordered.slice(0, FOLDED_ROWS);
  const shown = own !== undefined && !top.includes(own) ? [...top, own] : top;
  return { shown, rest: rows.length - shown.length, foldable: true, crowd: true };
}

export type Fold<T> = Folded<T> & { open: boolean; total: number; toggle(): void };

/** `foldRows` with the open state a phone keeps for the list. */
export function useFold<T>(rows: T[], options: FoldOptions<T>): Fold<T> {
  const [open, setOpen] = useState(false);
  return {
    ...foldRows(rows, open, options),
    open,
    total: rows.length,
    toggle: () => setOpen(!open),
  };
}

/**
 * What stands under a folded list: on a presenter screen how many players it leaves out, on a
 * phone the button that opens the whole list or folds it again. Nothing under a list shown whole.
 */
export function FoldFoot<T>({ fold, className = '' }: { fold: Fold<T>; className?: string }) {
  if (fold.foldable)
    return (
      <button
        type="button"
        className={`btn btn-secondary btn-small crowd-toggle ${className}`}
        aria-expanded={fold.open}
        data-testid="crowd-toggle"
        onClick={fold.toggle}
      >
        {fold.open ? t.crowd.showLess : t.crowd.showAll(fold.total)}
      </button>
    );
  if (fold.rest === 0) return null;
  return (
    <p className={`crowd-rest ${className}`} data-testid="crowd-rest">
      {t.crowd.others(fold.rest)}
    </p>
  );
}

/** A round under way in three counts: arrived, still racing, and dropped when anyone is. */
export function boardCounts(rows: BoardRow[]): string {
  const arrived = rows.filter((row) => row.arrived).length;
  const dropped = rows.filter((row) => row.dropped && !row.arrived).length;
  return [
    t.crowd.arrived(arrived, rows.length),
    t.crowd.underway(rows.length - arrived - dropped),
    ...(dropped > 0 ? [t.crowd.dropped(dropped)] : []),
  ].join(' · ');
}

/**
 * The board in the order a crowd reads it: arrivals first, in the order they arrived, then who
 * is still underway, then who dropped out; within each, the order of the board.
 */
export function rankedBoard(rows: BoardRow[]): BoardRow[] {
  const group = (row: BoardRow): number => (row.arrived ? 0 : row.dropped ? 2 : 1);
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (x, y) =>
        group(x.row) - group(y.row) || (x.row.place ?? 0) - (y.row.place ?? 0) || x.index - y.index,
    )
    .map(({ row }) => row);
}
