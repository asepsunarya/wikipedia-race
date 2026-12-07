import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { INTRO_MS, selectView, setWatching, startRound, tick } from '@wiki-sprint/shared';
import { NOW, PAIR, T0, lobby, ok, seqRng } from '@wiki-sprint/shared/testkit';
import { t } from '../text/id';
import { Playing } from './Playing';

const mounted: (() => void)[] = [];

function render(node: ReactNode): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

function roundWatchedByChoice() {
  const room = ok(setWatching(lobby(['Ana', 'Budi']), 'budi', 'budi', true)).state;
  const started = ok(startRound(room, 'ana', PAIR, T0, seqRng())).state;
  const view = selectView(tick(started, T0 + INTRO_MS), 'budi', NOW);
  if (view.round === null) throw new Error('expected a round');
  return { view, round: view.round };
}

describe('Playing', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    };
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  it('tells a player who chose to watch how to play again, not that they will', () => {
    const { view, round } = roundWatchedByChoice();
    const page = render(<Playing view={view} round={round} />);
    const status = page.querySelector('[role="status"]');
    expect(status?.textContent).toContain(t.play.watchingByChoice);
    expect(status?.textContent).not.toContain(t.play.watchingBody);
  });
});
