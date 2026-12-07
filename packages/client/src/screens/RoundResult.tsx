import { articleUrl } from '@wiki-sprint/shared';
import type { ClientView, PlayerId, RoundOutcome } from '@wiki-sprint/shared';
import { playerName } from '../components/Board';
import { PresenterChoice } from '../components/PresenterChoice';
import { formatClock } from '../state/clock';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { StandingsTable } from './FinalResult';
import { SettingsPanel } from './lobby/SettingsPanel';

/** Arrivals in order, then everyone else in the order they joined the round. */
function finishOrder(outcome: RoundOutcome): PlayerId[] {
  const rest = outcome.participants.filter((id) => !outcome.arrivals.includes(id));
  return [...outcome.arrivals, ...rest];
}

function PointsTable({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  return (
    <table className="ruled">
      <thead>
        <tr>
          <th scope="col" className="w-24">
            {t.result.place}
          </th>
          <th scope="col">{t.result.player}</th>
          <th scope="col" className="pr-4 text-right">
            {t.result.steps}
          </th>
          <th scope="col" className="text-right">
            {t.result.points}
          </th>
        </tr>
      </thead>
      <tbody>
        {finishOrder(outcome).map((id) => {
          const place = outcome.arrivals.indexOf(id);
          return (
            <tr key={id}>
              <td className="num">{place === -1 ? '–' : place + 1}</td>
              <td className="w-full break-all">
                <span className="font-medium">{playerName(view.players, id)}</span>
                {place === -1 && (
                  <span className="result-note text-muted"> {t.result.notArrived}</span>
                )}
              </td>
              <td className="num pr-4 text-right">{outcome.routes[id]?.steps ?? 0}</td>
              <td className="num text-right text-lg">{outcome.points[id] ?? 0}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The cooperative round: who arrived and in how many steps; there are no places or points. */
function ArrivalTable({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  return (
    <table className="ruled">
      <thead>
        <tr>
          <th scope="col">{t.result.player}</th>
          <th scope="col" className="pr-4 text-right">
            {t.result.steps}
          </th>
          <th scope="col">{t.result.status}</th>
        </tr>
      </thead>
      <tbody>
        {finishOrder(outcome).map((id) => {
          const arrived = outcome.arrivals.includes(id);
          return (
            <tr key={id}>
              <td className="w-full font-medium break-all">{playerName(view.players, id)}</td>
              <td className="num pr-4 text-right">{outcome.routes[id]?.steps ?? 0}</td>
              <td className={`whitespace-nowrap ${arrived ? 'font-medium text-go' : 'text-muted'}`}>
                {arrived ? t.board.arrived : t.result.notArrived}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** "Berhasil" or "Belum berhasil", with the time that was left. */
function Verdict({ outcome }: { outcome: RoundOutcome }) {
  const success = outcome.success === true;
  return (
    <p className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1" data-testid="verdict">
      <span className={`text-2xl font-semibold ${success ? 'text-go' : 'text-stop'}`}>
        {success ? t.result.success : t.result.failure}
      </span>
      {success && (
        <span className="text-muted" data-testid="time-left">
          {t.result.timeLeft}{' '}
          <span className="num text-ink">{formatClock(outcome.timeLeftMs)}</span>
        </span>
      )}
    </p>
  );
}

function Routes({ outcome, view }: { outcome: RoundOutcome; view: ClientView }) {
  return (
    <section aria-label={t.result.routesHeading}>
      <h2 className="label">{t.result.routesHeading}</h2>
      <p className="hint mt-1">{t.result.routeHint}</p>
      <ul className="mt-3 border-t border-ink" data-testid="routes">
        {finishOrder(outcome).map((id) => (
          <li key={id} className="border-b border-line py-3">
            <p className="font-medium break-all">{playerName(view.players, id)}</p>
            <ol className="route mt-1">
              {(outcome.routes[id]?.route ?? []).map((title, index) => (
                <li key={index}>
                  <a href={articleUrl(title)} target="_blank" rel="noopener">
                    {title}
                  </a>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HostActions({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  if (!view.you.isHost) return <p className="text-muted">{t.result.waitForHost}</p>;
  const last = view.outcomes.length >= view.settings.roundCount;
  return (
    <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
      <button
        type="button"
        className="btn btn-primary sm:min-w-40"
        disabled={!last && view.startBlocked !== null}
        onClick={() => void send('host:next', {})}
      >
        {last ? t.result.toFinal : t.result.next}
      </button>
      {!last && (
        <button type="button" className="btn btn-stop" onClick={() => void send('host:finish', {})}>
          {t.result.finish}
        </button>
      )}
    </div>
  );
}

export function RoundResult({ view }: { view: ClientView }) {
  const notice = useSession((s) => s.notice);
  const outcome = view.outcomes.at(-1);
  if (outcome === undefined) return null;
  const standings = view.session?.mode === 'balapan' ? view.session.standings : [];
  const cooperative = outcome.mode === 'tim-lawan-waktu';
  // On the big screen the host moves the session on from the top, without scrolling.
  const presenting = view.you.role === 'presenter';
  return (
    <div className="shell pt-8 md:pt-12">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-6">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-3xl font-semibold">{t.result.heading(outcome.index + 1)}</h1>
            <p className="text-muted">{t.result.endedBy[outcome.endedBy]}</p>
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-medium">{outcome.pair.start}</span>
            <span aria-hidden="true" className="text-muted">
              →
            </span>
            <span className="target-sign">{outcome.pair.target}</span>
          </p>
          {cooperative && <Verdict outcome={outcome} />}
        </div>
        {presenting && <HostActions view={view} />}
      </div>
      {notice !== null && (
        <p role="alert" className="notice mt-6">
          {notice}
        </p>
      )}
      <div className="mt-10 grid gap-x-8 gap-y-12 lg:grid-cols-12">
        <div className="flex flex-col gap-12 lg:col-span-7">
          {cooperative ? (
            <ArrivalTable outcome={outcome} view={view} />
          ) : (
            <PointsTable outcome={outcome} view={view} />
          )}
          <Routes outcome={outcome} view={view} />
        </div>
        <div className="flex flex-col gap-10 lg:col-span-5">
          {!cooperative && (
            <section aria-label={t.result.standingsHeading}>
              <h2 className="label mb-3">{t.result.standingsHeading}</h2>
              <StandingsTable rows={standings} players={view.players} />
            </section>
          )}
          <PresenterChoice view={view} />
          {view.you.isHost && <SettingsPanel view={view} />}
          {!presenting && <HostActions view={view} />}
        </div>
      </div>
      <p className="attribution mt-12">{t.attribution}</p>
    </div>
  );
}
