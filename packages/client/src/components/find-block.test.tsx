import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { FIND_NOTICE_GAP_MS, FIND_NOTICE_SHOW_MS, useFindBlock } from './find-block';

type Keys = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
};

const cleanups: (() => void)[] = [];

function Probe({ forbidden }: { forbidden: boolean }) {
  useFindBlock(forbidden);
  return (
    <div>
      <p data-testid="text">Artikel</p>
      <input data-testid="input" />
      <textarea data-testid="textarea" />
      <select data-testid="select">
        <option>satu</option>
      </select>
      <div data-testid="editable" contentEditable suppressContentEditableWarning>
        <span data-testid="inside-editable">catatan</span>
      </div>
    </div>
  );
}

function mount(forbidden: boolean) {
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    root.render(<Probe forbidden={forbidden} />);
  });
  let mounted = true;
  const unmount = (): void => {
    if (!mounted) return;
    mounted = false;
    act(() => root.unmount());
    container.remove();
  };
  cleanups.push(unmount);
  return {
    /** Presses the keys on the element; true when the page stopped the browser's own action. */
    press(keys: Keys, on = 'text'): boolean {
      const target = container.querySelector(`[data-testid="${on}"]`)!;
      const event = new KeyboardEvent('keydown', { ...keys, bubbles: true, cancelable: true });
      act(() => void target.dispatchEvent(event));
      return event.defaultPrevented;
    },
    set: (next: boolean) => act(() => root.render(<Probe forbidden={next} />)),
    unmount,
  };
}

const notice = (): string | null => useSession.getState().notice;

const SHORTCUTS: [string, Keys][] = [
  ['Ctrl+F', { key: 'f', ctrlKey: true }],
  ['Cmd+F', { key: 'f', metaKey: true }],
  ['Ctrl+F with Caps Lock', { key: 'F', ctrlKey: true }],
  ['F3', { key: 'F3' }],
  ['Shift+F3', { key: 'F3', shiftKey: true }],
  ['Ctrl+G', { key: 'g', ctrlKey: true }],
  ['Cmd+G', { key: 'g', metaKey: true }],
  ['Cmd+Shift+G', { key: 'G', metaKey: true, shiftKey: true }],
  ['/', { key: '/' }],
  ["'", { key: "'" }],
];

describe('blocking find-in-page', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    useSession.setState({ notice: null });
    vi.useRealTimers();
  });

  it.each(SHORTCUTS)('stops %s in a round that forbids it, and says why', (_name, keys) => {
    const screen = mount(true);
    expect(screen.press(keys)).toBe(true);
    expect(notice()).toBe('Mencari di halaman dilarang di ronde ini.');
  });

  it.each(SHORTCUTS)('leaves %s alone in a round that allows it', (_name, keys) => {
    const screen = mount(false);
    expect(screen.press(keys)).toBe(false);
    expect(notice()).toBeNull();
  });

  it('leaves every other key alone', () => {
    const screen = mount(true);
    const others: Keys[] = [
      { key: 'f' },
      { key: 'g' },
      { key: 'F', shiftKey: true },
      { key: 'f', ctrlKey: true, shiftKey: true },
      { key: 'f', ctrlKey: true, altKey: true },
      { key: 'f', altKey: true },
      { key: 'F5' },
      { key: 'r', ctrlKey: true },
      { key: 'Enter' },
      { key: ' ' },
      { key: 'Tab' },
      { key: '?', shiftKey: true },
    ];
    for (const keys of others) expect(screen.press(keys), JSON.stringify(keys)).toBe(false);
    expect(notice()).toBeNull();
  });

  it('lets the quick-find characters be typed into a field', () => {
    const screen = mount(true);
    for (const field of ['input', 'textarea', 'select', 'editable', 'inside-editable'])
      for (const key of ['/', "'"])
        expect(screen.press({ key }, field), `${key} in ${field}`).toBe(false);
    expect(notice()).toBeNull();
  });

  it('still stops the shortcuts with a modifier inside a field', () => {
    const screen = mount(true);
    expect(screen.press({ key: 'f', ctrlKey: true }, 'input')).toBe(true);
    expect(screen.press({ key: 'F3' }, 'textarea')).toBe(true);
    expect(screen.press({ key: 'g', metaKey: true }, 'editable')).toBe(true);
  });

  it('listens before the page does, on the window', () => {
    const screen = mount(true);
    const seen: boolean[] = [];
    const listener = (event: Event): void => void seen.push(event.defaultPrevented);
    document.addEventListener('keydown', listener);
    cleanups.push(() => document.removeEventListener('keydown', listener));
    screen.press({ key: 'f', ctrlKey: true });
    expect(seen).toEqual([true]);
  });

  it('shows the notice at most once in two seconds, and still stops every press', () => {
    vi.useFakeTimers();
    const screen = mount(true);
    expect(screen.press({ key: 'f', ctrlKey: true })).toBe(true);
    expect(notice()).toBe(t.play.findBlocked);
    useSession.setState({ notice: null });
    vi.advanceTimersByTime(FIND_NOTICE_GAP_MS - 1);
    expect(screen.press({ key: 'f', ctrlKey: true })).toBe(true);
    expect(screen.press({ key: 'F3' })).toBe(true);
    expect(notice()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(screen.press({ key: 'g', ctrlKey: true })).toBe(true);
    expect(notice()).toBe(t.play.findBlocked);
  });

  it('takes the notice away after a few seconds, but never another notice', () => {
    vi.useFakeTimers();
    const screen = mount(true);
    screen.press({ key: 'f', ctrlKey: true });
    vi.advanceTimersByTime(FIND_NOTICE_SHOW_MS - 1);
    expect(notice()).toBe(t.play.findBlocked);
    vi.advanceTimersByTime(1);
    expect(notice()).toBeNull();
    screen.press({ key: 'f', ctrlKey: true });
    useSession.setState({ notice: t.play.bannedMove });
    vi.advanceTimersByTime(FIND_NOTICE_SHOW_MS);
    expect(notice()).toBe(t.play.bannedMove);
  });

  it('stops listening when the round is over, and takes its notice along', () => {
    const screen = mount(true);
    expect(screen.press({ key: 'f', ctrlKey: true })).toBe(true);
    screen.set(false);
    expect(notice()).toBeNull();
    for (const [, keys] of SHORTCUTS) expect(screen.press(keys)).toBe(false);
    expect(notice()).toBeNull();
    screen.set(true);
    expect(screen.press({ key: 'f', ctrlKey: true })).toBe(true);
  });

  it('leaves no listener behind when the screen goes away', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    cleanups.push(() => {
      added.mockRestore();
      removed.mockRestore();
    });
    const screen = mount(true);
    const keydown = added.mock.calls.filter(([type]) => type === 'keydown');
    expect(keydown).toHaveLength(1);
    expect(keydown[0]![2]).toBe(true);
    screen.unmount();
    expect(removed.mock.calls.filter(([type]) => type === 'keydown')).toEqual([
      ['keydown', keydown[0]![1], true],
    ]);
    const event = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('adds no listener in a round that allows finding', () => {
    const added = vi.spyOn(window, 'addEventListener');
    cleanups.push(() => added.mockRestore());
    mount(false);
    expect(added.mock.calls.filter(([type]) => type === 'keydown')).toEqual([]);
  });
});
