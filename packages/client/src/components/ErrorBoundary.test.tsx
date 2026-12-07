import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { t } from '../text/id';
import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
  throw new Error('render failed');
}

describe('ErrorBoundary', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('shows a short message and a reload button instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = document.createElement('div');
    document.body.append(container);
    act(() =>
      createRoot(container).render(
        <ErrorBoundary>
          <Broken />
        </ErrorBoundary>,
      ),
    );
    expect(container.querySelector('h1')?.textContent).toBe(t.crash.title);
    const button = container.querySelector('button');
    expect(button?.textContent).toBe(t.crash.reload);
  });

  it('also offers the way home, without the room in the address, for a fault that comes back', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    window.history.replaceState(null, '', '/play/sprint-wiki/?room=K7QM');
    const container = document.createElement('div');
    document.body.append(container);
    act(() =>
      createRoot(container).render(
        <ErrorBoundary>
          <Broken />
        </ErrorBoundary>,
      ),
    );
    const home = [...container.querySelectorAll('a')].find((a) => a.textContent === t.crash.home);
    expect(home?.href).toBe(`${window.location.origin}/play/sprint-wiki/`);
  });

  it('shows its children while nothing goes wrong', () => {
    const container = document.createElement('div');
    document.body.append(container);
    act(() =>
      createRoot(container).render(
        <ErrorBoundary>
          <p>Lobi</p>
        </ErrorBoundary>,
      ),
    );
    expect(container.textContent).toBe('Lobi');
  });
});
