import { Component } from 'react';
import type { ReactNode } from 'react';
import { t } from '../text/id';

type State = { failed: boolean };

/** A screen that fails to draw shows a short message and a way out, never a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="shell">
        <div className="max-w-xl py-10" role="alert">
          <h1 className="text-2xl font-semibold">{t.crash.title}</h1>
          <p className="mt-3 text-muted">{t.crash.body}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              {t.crash.reload}
            </button>
            {/* If the same screen fails again after a reload, the home page has no room to enter. */}
            <a className="btn btn-secondary" href={new URL('./', document.baseURI).href}>
              {t.crash.home}
            </a>
          </div>
        </div>
      </div>
    );
  }
}
