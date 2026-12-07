import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { selectView, takeHint } from '@wiki-sprint/shared';
import { NOW, link, ok, playing } from '@wiki-sprint/shared/testkit';
import { t } from '../text/id';
import { PresenterBoard } from './PresenterBoard';

const mounted: (() => void)[] = [];

describe('PresenterBoard', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  it('tags the players who took the hint, and says nothing of the link', () => {
    const state = link(
      ok(takeHint(playing(['Ana', 'Budi', 'Citra']), 'budi', NOW)).state,
      'budi',
      'Gama',
    );
    const view = selectView(state, 'penonton', NOW);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        <PresenterBoard rows={view.round!.board} players={view.players} showArticles={false} />,
      ),
    );
    mounted.push(() => {
      act(() => root.unmount());
      container.remove();
    });
    const rows = [...container.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.querySelector('[data-testid="hint-tag"]')?.textContent)).toEqual([
      undefined,
      t.hint.tag,
      undefined,
    ]);
    expect(container.textContent).not.toContain('Gama');
  });
});
