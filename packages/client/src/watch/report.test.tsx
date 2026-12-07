import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '../state/store';
import { REPORT_INTERVAL_MS, useReportReading } from './report';

function Page({ step, active }: { step: number; active: boolean }) {
  const column = useRef<HTMLDivElement>(null);
  useReportReading(column, step, active);
  return (
    <div ref={column}>
      <div className="wiki-body">
        <p />
        <p />
        <p />
      </div>
    </div>
  );
}

describe('useReportReading', () => {
  const report = vi.fn();
  let scrolledBy = 0;
  let container: HTMLElement;
  let root: Root;

  const draw = (step: number, active = true) =>
    act(async () => root.render(<Page step={step} active={active} />));
  const scrollTo = (y: number): void => {
    scrolledBy = y;
    window.dispatchEvent(new Event('scroll'));
  };
  const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    vi.useFakeTimers();
    scrolledBy = 0;
    // Paragraphs of 100 each, moving up as the page scrolls.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const index = this.tagName === 'P' ? [...this.parentElement!.children].indexOf(this) : -1;
      return index === -1 ? new DOMRect() : new DOMRect(0, index * 100 - scrolledBy, 300, 100);
    });
    useSession.setState({ reportReading: report });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    report.mockClear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports where the article opens, with the step it belongs to', async () => {
    await draw(4);
    await wait(0);
    expect(report.mock.calls).toEqual([[{ step: 4, block: 0, offset: 0 }]]);
  });

  it('reports a new anchor after a scroll, at most once per interval, with the latest one', async () => {
    await draw(0);
    await wait(0);
    report.mockClear();
    scrollTo(30);
    scrollTo(80);
    await wait(REPORT_INTERVAL_MS - 1);
    expect(report).not.toHaveBeenCalled();
    scrollTo(150);
    await wait(1);
    expect(report.mock.calls).toEqual([[{ step: 0, block: 1, offset: 0.5 }]]);
    scrollTo(260);
    await wait(REPORT_INTERVAL_MS - 1);
    expect(report).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(report).toHaveBeenLastCalledWith({ step: 0, block: 2, offset: 0.6 });
  });

  it('stays quiet when a scroll event leaves the anchor where it was', async () => {
    await draw(0);
    await wait(0);
    scrollTo(0);
    await wait(REPORT_INTERVAL_MS * 2);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('reports again for the next step, and nothing while the article is not settled', async () => {
    await draw(0);
    await wait(0);
    await draw(1, false);
    scrollTo(120);
    await wait(REPORT_INTERVAL_MS * 2);
    expect(report).toHaveBeenCalledTimes(1);
    await draw(1);
    await wait(REPORT_INTERVAL_MS);
    expect(report).toHaveBeenLastCalledWith({ step: 1, block: 1, offset: 0.2 });
  });
});
