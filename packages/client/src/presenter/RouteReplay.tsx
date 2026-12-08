import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerId, PlayerView, RoundOutcome } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import { SCREEN_ROWS } from '../components/Crowd';
import { TeamHead, TeamMarker } from '../components/Team';
import { t } from '../text/id';
import { JourneyReplay } from './JourneyReplay';
import {
  journeyPlayer,
  lastTick,
  laneTags,
  replayGroups,
  replaySummary,
  visibleRoute,
} from './replay';
import type { LaneTag, ReplayLane } from './replay';

/** How long each step stays before the next one shows. */
export const REPLAY_TICK_MS = 900;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
}

function Lane({
  lane,
  tick,
  tag,
  onJourney,
}: {
  lane: ReplayLane;
  tick: number;
  tag: LaneTag | undefined;
  /** Opens the journey of the lane's player. */
  onJourney: (playerId: PlayerId) => void;
}) {
  const playerId = journeyPlayer(lane);
  const shown = visibleRoute(lane, tick);
  const done = shown.length === lane.route.length;
  const track = useRef<HTMLOListElement>(null);
  // The newest step stays in view; the style sheet decides whether the scroll glides.
  useEffect(() => {
    const element = track.current;
    if (element === null) return;
    const toNewest = () => {
      element.scrollTop = element.scrollHeight;
    };
    toNewest();
    window.addEventListener('resize', toNewest);
    return () => window.removeEventListener('resize', toNewest);
  }, [shown.length]);
  return (
    <li
      className="replay-lane"
      data-testid="replay-lane"
      data-team={lane.tone === null ? (lane.team ?? undefined) : undefined}
    >
      <div className={`replay-who${lane.tone === null && lane.team !== null ? ' is-team' : ''}`}>
        {lane.tone !== null && <Avatar name={lane.name} tone={lane.tone} />}
        {lane.tone === null && lane.team !== null && <TeamMarker team={lane.team} />}
        <span className="replay-label">
          <span className="replay-name">{lane.name}</span>
          <span className="num step-badge replay-steps">
            {shown.length - 1}
            <span className="sr-only"> {t.result.stepsUnit}</span>
          </span>
          {tag !== undefined && (
            <span className="tag replay-tag" data-testid="replay-tag">
              {t.replay[tag]}
            </span>
          )}
        </span>
        {playerId !== null && (
          <button
            type="button"
            className="btn btn-secondary btn-small replay-journey"
            aria-label={t.journey.watchOf(lane.name)}
            data-journey-of={playerId}
            onClick={() => onJourney(playerId)}
          >
            {t.journey.watch}
          </button>
        )}
      </div>
      <ol className="replay-track" aria-label={t.replay.routeOf(lane.name)} ref={track}>
        {shown.map((title, index) => {
          const isTarget = done && lane.arrived && index === shown.length - 1;
          return (
            <li key={index} className="replay-step">
              <span
                className={isTarget ? 'replay-chip target-sign' : 'replay-chip'}
                title={title}
                data-testid={isTarget ? 'replay-target' : 'replay-chip'}
              >
                {title}
              </span>
              {isTarget && <span className="replay-mark is-arrived">{t.board.arrived}</span>}
            </li>
          );
        })}
        {done && !lane.arrived && (
          <li className="replay-end">
            <span className="replay-mark">{t.result.notArrived}</span>
          </li>
        )}
      </ol>
    </li>
  );
}

/**
 * The round's routes replayed on the big screen, one step for every lane at a time, then the
 * shortest and the most winding route marked. With reduced motion everything shows at once.
 * A player's lane opens that player's journey, which takes the replay's place until it is closed.
 * With more than eight lanes the replay shows the first eight in finishing order, shared evenly
 * between the teams when there are teams, and counts the rest beneath.
 */
export function RouteReplay({
  outcome,
  players,
}: {
  outcome: RoundOutcome;
  players: PlayerView[];
}) {
  const reduced = usePrefersReducedMotion();
  const [tick, setTick] = useState(0);
  const restart = useRef<HTMLButtonElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [journeyOf, setJourneyOf] = useState<PlayerId | null>(null);
  const [closed, setClosed] = useState<PlayerId | null>(null);
  const every = replayGroups(outcome, players);
  const all = every.flatMap((group) => group.lanes);
  const perGroup = all.length > SCREEN_ROWS ? Math.floor(SCREEN_ROWS / every.length) : all.length;
  const groups = every.map((group) => ({ ...group, lanes: group.lanes.slice(0, perGroup) }));
  const lanes = groups.flatMap((group) => group.lanes);
  const total = (team: ReplayLane['team']) =>
    every.find((group) => group.team === team)?.lanes ?? [];
  const end = lastTick(lanes);
  const shownTick = reduced ? end : Math.min(tick, end);
  const finished = shownTick >= end;
  const watching = journeyOf !== null;
  useEffect(() => {
    if (reduced || finished || watching) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), REPLAY_TICK_MS);
    return () => window.clearInterval(timer);
  }, [reduced, finished, watching]);
  // Back from a journey, the keyboard is where it was: on the button that opened it.
  useEffect(() => {
    if (closed === null) return;
    const buttons = shell.current?.querySelectorAll<HTMLElement>('[data-journey-of]') ?? [];
    [...buttons].find((button) => button.dataset.journeyOf === closed)?.focus();
  }, [closed]);
  if (groups.length === 0) return null;
  const traveller = lanes.find((lane) => journeyOf !== null && journeyPlayer(lane) === journeyOf);
  if (traveller !== undefined && journeyOf !== null)
    return (
      <div className="shell p-replay">
        <JourneyReplay
          traveller={{ id: journeyOf, name: traveller.name, tone: traveller.tone ?? 0 }}
          onClose={() => {
            setJourneyOf(null);
            setClosed(journeyOf);
          }}
        />
      </div>
    );
  const openJourney = (playerId: PlayerId) => {
    setClosed(null);
    setJourneyOf(playerId);
  };
  const tags = finished ? laneTags(all) : {};
  const skip = () => {
    setTick(end);
    restart.current?.focus();
  };
  return (
    <div className="shell p-replay" ref={shell}>
      <section className="panel" aria-labelledby="replay-heading" data-testid="replay">
        <h2 id="replay-heading" className="panel-tag">
          {t.replay.heading}
        </h2>
        {!reduced && (
          <div className="replay-head">
            <p className="p-sub replay-progress" data-testid="replay-progress">
              {t.replay.progress(shownTick, end)}
            </p>
            {!finished && (
              <button type="button" className="btn btn-secondary btn-small" onClick={skip}>
                {t.replay.skip}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-small"
              ref={restart}
              onClick={() => setTick(0)}
            >
              {t.replay.restart}
            </button>
          </div>
        )}
        <div className="replay-groups">
          {groups.map((group) => (
            <div key={group.team ?? 'all'} className="replay-group">
              {group.team !== null && (
                <h3 className="replay-team">
                  <TeamHead
                    team={group.team}
                    aside={t.teams.arrived(
                      total(group.team).filter((lane) => lane.arrived).length,
                      total(group.team).length,
                    )}
                  />
                </h3>
              )}
              <ul className="replay-lanes">
                {group.lanes.map((lane) => (
                  <Lane
                    key={lane.key}
                    lane={lane}
                    tick={shownTick}
                    tag={tags[lane.key]}
                    onJourney={openJourney}
                  />
                ))}
              </ul>
              {total(group.team).length > group.lanes.length && (
                <p className="crowd-rest" data-testid="crowd-rest">
                  {t.crowd.others(total(group.team).length - group.lanes.length)}
                </p>
              )}
            </div>
          ))}
        </div>
        <p className="sr-only" role="status" data-testid="replay-summary">
          {finished ? replaySummary(all, tags) : ''}
        </p>
      </section>
    </div>
  );
}
