import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { selectView } from '@wiki-sprint/shared';
import { T0, lobby } from '@wiki-sprint/shared/testkit';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { PresenterChoice } from './PresenterChoice';

const mounted: (() => void)[] = [];

describe('PresenterChoice', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  it('keeps showing the choice the server accepted until the view that reflects it arrives', async () => {
    const original = useSession.getState().send;
    useSession.setState({ send: async () => ({ ok: true }) });
    mounted.push(() => useSession.setState({ send: original }));
    const playing = selectView(lobby(['Rani', 'Bimo']), 'rani', T0);
    const container = document.createElement('div');
    document.body.append(container);
    let root: Root;
    act(() => {
      root = createRoot(container);
      root.render(<PresenterChoice view={playing} />);
    });
    mounted.push(() => {
      act(() => root.unmount());
      container.remove();
    });
    const present = () =>
      [...container.querySelectorAll('label')]
        .find((l) => l.textContent === t.lobby.presenterMode)!
        .querySelector('input')!;
    await act(async () => present().click());
    expect(present().checked).toBe(true);

    const presenting = { ...playing, you: { ...playing.you, role: 'presenter' as const } };
    act(() => root.render(<PresenterChoice view={presenting} />));
    expect(present().checked).toBe(true);
    expect(present().disabled).toBe(false);
  });
});
