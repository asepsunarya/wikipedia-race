import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { selectView } from '@wiki-sprint/shared';
import type { ClientView, SessionSettings } from '@wiki-sprint/shared';
import { T0, lobby } from '@wiki-sprint/shared/testkit';
import type { ClientAck } from '../../state/connection';
import { useSession } from '../../state/store';
import { t } from '../../text/id';
import { SettingsPanel } from './SettingsPanel';

const cleanups: (() => void)[] = [];

const viewWith = (settings: Partial<SessionSettings> = {}): ClientView =>
  selectView(lobby(['Rani', 'Bimo'], settings), 'rani', T0);

/** Records every settings message; each answer waits until the test gives it. */
function fakeServer() {
  const sent: SessionSettings[] = [];
  const answers: ((ack: ClientAck) => void)[] = [];
  const original = useSession.getState().send;
  useSession.setState({
    send: (async (_name: string, payload: { settings: SessionSettings }) => {
      sent.push(payload.settings);
      return new Promise<ClientAck>((resolve) => answers.push(resolve));
    }) as typeof original,
  });
  cleanups.push(() => useSession.setState({ send: original }));
  return {
    sent,
    answer: (ack: ClientAck) => act(async () => answers.shift()!(ack)),
  };
}

/** Article loads for the pair check wait until the test lets them through. */
function heldArticles() {
  const held: (() => void)[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    const page = new URL(url).searchParams.get('page');
    if (page === null) return Promise.resolve(new Response(JSON.stringify({ query: {} })));
    const body = JSON.stringify({ parse: { title: page, displaytitle: page, text: '<p></p>' } });
    return new Promise<Response>((resolve) => held.push(() => resolve(new Response(body))));
  });
  cleanups.push(() => vi.unstubAllGlobals());
  return { release: () => act(async () => held.splice(0).forEach((go) => go())) };
}

function mount(view: ClientView) {
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    root.render(<SettingsPanel view={view} />);
  });
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const radio = (label: string) =>
    [...container.querySelectorAll('label')]
      .find((l) => l.textContent === label)!
      .querySelector('input')!;
  const field = (label: string) => {
    const name = [...container.querySelectorAll('label')].find((l) => l.textContent === label)!;
    return container.querySelector<HTMLInputElement>(`#${CSS.escape(name.htmlFor)}`)!;
  };
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === label)!;
  return {
    radio,
    show: (next: ClientView) => act(() => root.render(<SettingsPanel view={next} />)),
    click: (element: HTMLElement) => act(async () => element.click()),
    type: (label: string, text: string) =>
      act(() => {
        const input = field(label);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          text,
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }),
    button,
  };
}

describe('SettingsPanel', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  it('builds a change on the accepted ones, and shows them all until a view confirms them', async () => {
    const server = fakeServer();
    const panel = mount(viewWith());
    await panel.click(panel.radio(t.modes['tim-lawan-tim']));
    await server.answer({ ok: true });
    await panel.click(panel.radio(t.settings.perRound));
    expect(server.sent[1]).toMatchObject({ mode: 'tim-lawan-tim', perRound: true });
    await server.answer({ ok: true });
    expect(panel.radio(t.modes['tim-lawan-tim']).checked).toBe(true);
    expect(panel.radio(t.settings.perRound).checked).toBe(true);
  });

  it('builds a pair checked across the view that confirms earlier changes on that view', async () => {
    const server = fakeServer();
    const articles = heldArticles();
    const panel = mount(viewWith());
    await panel.click(panel.radio(t.modes['tim-lawan-tim']));
    await server.answer({ ok: true });
    await panel.click(panel.radio(t.settings.perRound));
    await server.answer({ ok: true });
    await panel.click(panel.button(t.settings.choosePair));
    panel.type(t.settings.startArticle, 'Alfa');
    panel.type(t.settings.targetArticle, 'Zeta');
    await panel.click(panel.button(t.settings.usePair));

    // The view with both accepted changes arrives while the pair is being checked.
    panel.show(viewWith({ mode: 'tim-lawan-tim', perRound: true }));
    await articles.release();

    expect(server.sent).toHaveLength(3);
    expect(server.sent[2]).toMatchObject({ mode: 'tim-lawan-tim', perRound: true });
    expect(server.sent[2]!.rounds[0]!.pair).toEqual({ start: 'Alfa', target: 'Zeta' });
  });
});
