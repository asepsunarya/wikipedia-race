import type { TeamId, TeamRelayView } from '@wiki-sprint/shared';
import { t } from '../text/id';
import { CheckIcon } from './icons';
import { TeamMarker } from './Team';

/** "Tim B · 3 langkah", with the arrival mark once the team stands on the target. */
export function TeamSteps({ relay }: { relay: TeamRelayView }) {
  return (
    <span className="team-steps" data-testid={`team-steps-${relay.team}`}>
      <TeamMarker team={relay.team} />
      <span className="team-steps-text">
        {t.teams.steps(t.teams.names[relay.team], relay.steps)}
      </span>
      {relay.arrived && (
        <span className="team-steps-arrived">
          <CheckIcon />
          {t.board.arrived}
        </span>
      )}
    </span>
  );
}

/**
 * The team relay on a player's phone, above their own team's turn: which team is theirs, and
 * how far the rival has come. The rival's article is never sent, so there is none to show.
 */
export function RivalStrip({ relays, own }: { relays: TeamRelayView[]; own: TeamId }) {
  return (
    <dl className="rival-strip" data-testid="rival-strip">
      <div>
        <dt className="label">{t.teams.yours}</dt>
        <dd className="team-steps" data-testid="own-team">
          <TeamMarker team={own} />
          <span className="team-steps-text">{t.teams.names[own]}</span>
        </dd>
      </div>
      {relays
        .filter((relay) => relay.team !== own)
        .map((relay) => (
          <div key={relay.team}>
            <dt className="label">{t.teams.rival}</dt>
            <dd>
              <TeamSteps relay={relay} />
            </dd>
          </div>
        ))}
    </dl>
  );
}

/** Both teams' steps for someone who belongs to neither. */
export function TeamProgress({ relays }: { relays: TeamRelayView[] }) {
  return (
    <section aria-labelledby="team-progress-heading" data-testid="team-progress">
      <h2 id="team-progress-heading" className="panel-tag">
        {t.teams.progress}
      </h2>
      <p className="hint">{t.teams.watchingRelay}</p>
      <ul className="team-progress">
        {relays.map((relay) => (
          <li key={relay.team}>
            <TeamSteps relay={relay} />
          </li>
        ))}
      </ul>
    </section>
  );
}
