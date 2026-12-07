import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { SessionSettings } from '@wiki-sprint/shared';
import { endRoundNow, finishSession, selectView } from '@wiki-sprint/shared';
import { NOW, ok, playing } from '@wiki-sprint/shared/testkit';
import { t } from '../text/id';
import { FinalResult } from './FinalResult';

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

/** A one-round session in which nobody reached the target. */
function finalWithoutArrivals(settings: Partial<SessionSettings>) {
  const ended = ok(endRoundNow(playing(['Ana', 'Budi'], { settings }), 'ana', NOW)).state;
  return selectView(ok(finishSession(ended, 'ana')).state, 'ana', NOW);
}

describe('FinalResult', () => {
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

  it('names no champion when everybody scored zero', () => {
    const page = render(<FinalResult view={finalWithoutArrivals({ mode: 'balapan' })} />);
    expect(page.textContent).not.toContain(t.final.winner(''));
  });

  it('does not show a team that never succeeded in the success colour', () => {
    const page = render(<FinalResult view={finalWithoutArrivals({ mode: 'tim-lawan-waktu' })} />);
    const line = page.querySelector('[data-testid="coop-result"] span');
    expect(line?.textContent).toBe(t.final.coopResult(0, 1));
    expect(line?.classList.contains('text-go')).toBe(false);
  });
});
