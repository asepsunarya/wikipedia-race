import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeTitle } from '@wiki-sprint/shared';
import type { Journey, PlayerId, ScrollMessage } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import { articles } from '../components/reader';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { WatchPane } from '../watch/WatchPane';
import { journeySchedule } from './journey';
import type { JourneyEvent, JourneySchedule } from './journey';

/** Whose journey is replayed, as their lane of the route replay shows them. */
export type JourneyTraveller = { id: PlayerId; name: string; tone: number };

type Loaded = { journey: Journey; schedule: JourneySchedule };

/** The replay at one moment: how far through the schedule, and what the pane is given. */
type Playback = {
  /** The next event of the schedule. */
  cursor: number;
  /** The step of the article opened last: the counter and the trail follow it. */
  at: number;
  /** The article the pane is asked for; it marks the link on the way there. */
  pane: { step: number; title: string; back: boolean };
  reading: ScrollMessage | undefined;
  ended: boolean;
};

function started(journey: Journey): Playback {
  return {
    cursor: 0,
    at: 0,
    pane: { step: 0, title: journey.steps[0]!.title, back: false },
    reading: undefined,
    ended: false,
  };
}

function apply(playback: Playback, event: JourneyEvent): Playback {
  const next = { ...playback, cursor: playback.cursor + 1 };
  switch (event.kind) {
    case 'open':
      return {
        ...next,
        at: event.step,
        pane: { step: event.step, title: event.title, back: event.back },
      };
    case 'scroll':
      return { ...next, reading: { step: event.step, block: event.block, offset: event.offset } };
    case 'click':
      return { ...next, pane: { step: event.step + 1, title: event.title, back: false } };
    case 'end':
      return { ...next, ended: true };
  }
}

/**
 * Every event that is due `elapsedMs` into the replay, and always the next one. It stops after
 * an article opens, so the replay can wait there until that article has loaded.
 */
function advance(playback: Playback, events: JourneyEvent[], elapsedMs: number): Playback {
  let next = playback;
  for (;;) {
    const event = events[next.cursor];
    if (event === undefined || (next !== playback && event.atMs > elapsedMs)) return next;
    next = apply(next, event);
    if (event.kind === 'open') return next;
  }
}

/**
 * Plays a loaded journey: the pane is the one live watching uses, fed from the schedule instead
 * of from the player. The clock stops while the article just opened is still loading, and the
 * article after it is fetched ahead. `onProblem` is told when an article cannot be loaded.
 */
function Player({
  traveller,
  loaded: { journey, schedule },
  onClose,
  onProblem,
}: {
  traveller: JourneyTraveller;
  loaded: Loaded;
  onClose: () => void;
  onProblem: () => void;
}) {
  const { events } = schedule;
  const [playback, setPlayback] = useState(() => started(journey));
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  /** Counts the times the replay was started, so each start gets a pane of its own, at the top. */
  const [run, setRun] = useState(0);
  /** When the replay began on the page's clock, moved on by every wait for an article. */
  const origin = useRef<number | null>(null);
  const trail = useRef<HTMLOListElement>(null);
  const total = journey.steps.length - 1;
  const openTitle = journey.steps[playback.at]!.title;
  const nextTitle = journey.steps[playback.at + 1]?.title;
  const waiting = !ready.has(normalizeTitle(openTitle));

  useEffect(() => {
    let live = true;
    const mark = (title: string) =>
      setReady((known) => (known.has(title) ? known : new Set(known).add(title)));
    articles.get(openTitle).then(
      () => live && mark(normalizeTitle(openTitle)),
      () => live && onProblem(),
    );
    if (nextTitle !== undefined)
      articles.get(nextTitle).then(
        () => live && mark(normalizeTitle(nextTitle)),
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [openTitle, nextTitle, onProblem]);

  useEffect(() => {
    const next = events[playback.cursor];
    if (waiting || next === undefined) {
      origin.current = null;
      return;
    }
    origin.current ??= performance.now() - (events[playback.cursor - 1]?.atMs ?? 0);
    const began = origin.current;
    const timer = setTimeout(
      () => setPlayback((now) => advance(now, events, performance.now() - began)),
      Math.max(began + next.atMs - performance.now(), 0),
    );
    return () => clearTimeout(timer);
  }, [events, playback.cursor, waiting]);

  useEffect(() => {
    const list = trail.current;
    if (list !== null) list.scrollTop = list.scrollHeight;
  }, [playback.at]);

  const restart = () => {
    origin.current = null;
    setPlayback(started(journey));
    setRun((count) => count + 1);
  };

  return (
    <div className="journey-stage">
      <WatchPane
        key={run}
        label={t.journey.pane(traveller.name)}
        title={playback.pane.title}
        step={playback.pane.step}
        reading={playback.reading}
        back={playback.pane.back}
      />
      <div className="journey-side">
        <Who traveller={traveller} />
        <p className="p-sub journey-progress" data-testid="journey-progress">
          {t.replay.progress(playback.at, total)}
        </p>
        <div className="journey-actions">
          <button type="button" className="btn btn-secondary btn-small" onClick={restart}>
            {t.replay.restart}
          </button>
          <CloseButton onClose={onClose} />
        </div>
        <ol
          className="replay-track journey-trail"
          aria-label={t.watch.route}
          data-testid="journey-trail"
          ref={trail}
        >
          {journey.steps.slice(0, playback.at + 1).map((step, index) => (
            <li key={index} className="replay-step">
              <span className="replay-chip" title={step.title} data-testid="journey-stop">
                {step.title}
              </span>
            </li>
          ))}
        </ol>
        <p className="sr-only" role="status">
          {playback.ended ? t.journey.done : ''}
        </p>
      </div>
    </div>
  );
}

function Who({ traveller }: { traveller: JourneyTraveller }) {
  return (
    <p className="journey-who">
      <Avatar name={traveller.name} tone={traveller.tone} />
      <span className="journey-name" data-testid="journey-name">
        {traveller.name}
      </span>
    </p>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="btn btn-secondary btn-small" onClick={onClose}>
      {t.journey.close}
    </button>
  );
}

/**
 * One player's whole round replayed on the big screen, in place of the route replay: each
 * article they opened, scrolled the way they scrolled it, the link they took marked before the
 * next article opens. The journey is asked of the server when this opens; if it cannot be had,
 * or an article cannot be loaded, a short message stands in its place with the way back.
 */
export function JourneyReplay({
  traveller,
  onClose,
}: {
  traveller: JourneyTraveller;
  onClose: () => void;
}) {
  const journeyOf = useSession((s) => s.journeyOf);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    void journeyOf(traveller.id).then((journey) => {
      if (!live) return;
      if (journey === null || journey.steps.length < 2) setProblem(t.journey.failed);
      else setLoaded({ journey, schedule: journeySchedule(journey) });
    });
    return () => {
      live = false;
    };
  }, [journeyOf, traveller.id]);

  useEffect(() => {
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const articleFailed = useCallback(() => setProblem(t.journey.articleFailed), []);

  return (
    <section
      className="panel journey"
      aria-labelledby="journey-heading"
      data-testid="journey"
      tabIndex={-1}
      ref={section}
    >
      <h2 id="journey-heading" className="panel-tag">
        {t.journey.heading}
      </h2>
      {problem !== null ? (
        <div className="journey-note">
          <Who traveller={traveller} />
          <p role="alert" className="notice" data-testid="journey-problem">
            {problem}
          </p>
          <CloseButton onClose={onClose} />
        </div>
      ) : loaded === null ? (
        <div className="journey-note">
          <Who traveller={traveller} />
          <p className="p-sub" role="status">
            {t.journey.loading}
          </p>
          <CloseButton onClose={onClose} />
        </div>
      ) : (
        <Player traveller={traveller} loaded={loaded} onClose={onClose} onProblem={articleFailed} />
      )}
    </section>
  );
}
