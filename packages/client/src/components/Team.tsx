import type { BoardRow, PlayerView, TeamId } from '@wiki-sprint/shared';
import { t } from '../text/id';

export const TEAMS: readonly TeamId[] = ['a', 'b'];

/** The team's colour as a small square; the name beside it always says which team it is. */
export function TeamMarker({ team }: { team: TeamId }) {
  return <span className={`team-marker team-marker-${team}`} aria-hidden="true" />;
}

/** "Tim A" or "Tim B" with its marker. */
export function TeamLabel({ team }: { team: TeamId }) {
  return (
    <span className="team-label">
      <TeamMarker team={team} />
      {t.teams.names[team]}
    </span>
  );
}

/** A team's name over its list, on a rule in the team's colour; `aside` sits on the right. */
export function TeamHead({ team, aside }: { team: TeamId; aside: string }) {
  return (
    <span className={`team-head team-rule-${team}`}>
      <TeamLabel team={team} />
      <span className="team-aside">{aside}</span>
    </span>
  );
}

/** The board rows of one team's players, in board order. */
export function teamRows(rows: BoardRow[], players: PlayerView[], team: TeamId): BoardRow[] {
  return rows.filter((row) => players.find((p) => p.id === row.playerId)?.team === team);
}

export function arrivedText(rows: BoardRow[]): string {
  return t.teams.arrived(rows.filter((row) => row.arrived).length, rows.length);
}
