import type { ReactNode } from 'react';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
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
    <div className="max-w-xl py-10" role="status">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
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

export function App() {
  const status = useSession((s) => s.status);
  const view = useSession((s) => s.view);
  const inRoom = status === 'in-room' && view !== null;
  return (
    <div className="flex min-h-dvh flex-col">
      <Header code={inRoom && view.phase !== 'lobby' ? view.code : null} />
      <ConnectionBanner />
      <main className="shell flex-1 pb-16">
        {status === 'home' && <Home />}
        {status === 'connecting' && <Message title={t.connecting} />}
        {status === 'replaced' && <Replaced />}
        {inRoom && <Lobby view={view} />}
      </main>
    </div>
  );
}
