import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { ClientView } from '@wiki-sprint/shared';
import { FinalResult } from './screens/FinalResult';
import { Home } from './screens/Home';
import { Intro } from './screens/Intro';
import { Lobby } from './screens/Lobby';
import { Playing } from './screens/Playing';
import { RoundResult } from './screens/RoundResult';
import { PresenterScreen } from './presenter/PresenterScreen';
import { useSession } from './state/store';
import { t } from './text/id';

function Header({ code }: { code: string | null }) {
  return (
    <header className="band">
      <div className="shell flex h-14 items-center justify-between gap-4">
        <p className="wordmark">{t.wordmark}</p>
        {code !== null && (
          <p className="flex items-baseline gap-2">
            <span className="label">{t.lobby.roomLabel}</span>
            <span className="num text-base tracking-[0.08em]">{code}</span>
          </p>
        )}
      </div>
    </header>
  );
}

function ConnectionBanner() {
  const online = useSession((s) => s.online);
  const unreachable = useSession((s) => s.unreachable);
  const status = useSession((s) => s.status);
  if (online || (status !== 'in-room' && !unreachable)) return null;
  return (
    <div className="bg-signal text-ink" role="status" data-testid="connection-banner">
      <p className="shell py-2 text-sm font-medium">
        {unreachable ? t.connection.unreachable : t.connection.reconnecting}
      </p>
    </div>
  );
}

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="shell">
      <div className="max-w-xl py-10" role="status">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function Replaced() {
  const resume = useSession((s) => s.resume);
  return (
    <Message title={t.replaced.title}>
      <p className="mt-3 text-muted">{t.replaced.body}</p>
      <button type="button" className="btn btn-primary mt-6" onClick={() => void resume()}>
        {t.replaced.takeOver}
      </button>
    </Message>
  );
}

function Room({ view }: { view: ClientView }) {
  switch (view.phase) {
    case 'lobby':
      return <Lobby view={view} />;
    case 'intro':
      return view.round && <Intro view={view} round={view.round} />;
    case 'playing':
      return view.round && <Playing view={view} round={view.round} />;
    case 'round-result':
      return <RoundResult view={view} />;
    case 'final':
      return <FinalResult view={view} />;
  }
}

export function App() {
  const status = useSession((s) => s.status);
  const view = useSession((s) => s.view);
  const inRoom = status === 'in-room' && view !== null;
  const presenting = inRoom && view.you.role === 'presenter';
  const phase = inRoom ? view.phase : null;
  // Every screen opens at its top, not where the one before it was scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [status, phase]);
  return (
    <div className="flex min-h-dvh flex-col">
      {!presenting && <Header code={inRoom && view.phase !== 'lobby' ? view.code : null} />}
      <ConnectionBanner />
      <main
        className={
          presenting ? 'flex flex-1 flex-col' : 'flex-1 pb-16 max-lg:has-[.relay-aside]:pb-0'
        }
        data-phase={inRoom ? view.phase : undefined}
      >
        {status === 'home' && <Home />}
        {status === 'connecting' && <Message title={t.connecting} />}
        {status === 'replaced' && <Replaced />}
        {inRoom && (presenting ? <PresenterScreen view={view} /> : <Room view={view} />)}
      </main>
    </div>
  );
}
