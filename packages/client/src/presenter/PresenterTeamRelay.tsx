import type { PlayerView, TeamRelayStage, TeamRelayView } from '@wiki-sprint/shared';
import { TurnSign } from '../components/RelayPanel';
import { TeamHead } from '../components/Team';
import { CheckIcon } from '../components/icons';
import { t } from '../text/id';

function TeamColumn({
  relay,
  stage,
  players,
  clockOffsetMs,
}: {
  relay: TeamRelayView;
  stage: TeamRelayStage;
  players: PlayerView[];
  clockOffsetMs: number;
}) {
  const earlier = stage.route.slice(0, -1);
  return (
    <section
      className="p-team-relay"
      aria-label={t.teams.names[relay.team]}
      data-testid={`team-relay-${relay.team}`}
    >
      <h3>
        <TeamHead team={relay.team} aside={t.teams.stepCount(relay.steps)} />
      </h3>
      <div>
        <p className="label">{t.presenter.currentArticle}</p>
        <p className="p-team-title" data-testid="team-relay-title">
          {stage.current}
          {relay.arrived && (
            <span className="p-team-arrived">
              <CheckIcon />
              {t.board.arrived}
            </span>
          )}
        </p>
      </div>
      <ol className="p-team-route" aria-label={t.replay.routeOf(t.teams.names[relay.team])}>
        {earlier.map((title, index) => (
          <li key={index} className="replay-step">
            <span className="replay-chip" title={title} data-testid="team-relay-chip">
              {title}
            </span>
          </li>
        ))}
      </ol>
      <TurnSign relay={stage} players={players} yours={false} clockOffsetMs={clockOffsetMs} />
      <p className="p-sub" data-testid="team-relay-suggestions">
        {t.presenter.suggestionCount(stage.suggestionCount)}
      </p>
    </section>
  );
}

/**
 * The team relay on the big screen: one column per team with the article it stands on, the way
 * it came, whose turn it is and its steps. No article body: two would not fit, and the room
 * would read the rival's page.
 */
export function PresenterTeamRelay({
  relays,
  players,
  clockOffsetMs,
}: {
  relays: TeamRelayView[];
  players: PlayerView[];
  clockOffsetMs: number;
}) {
  return (
    <div className="p-team-relays" data-testid="team-relays">
      {relays.map(
        (relay) =>
          relay.stage !== null && (
            <TeamColumn
              key={relay.team}
              relay={relay}
              stage={relay.stage}
              players={players}
              clockOffsetMs={clockOffsetMs}
            />
          ),
      )}
    </div>
  );
}
