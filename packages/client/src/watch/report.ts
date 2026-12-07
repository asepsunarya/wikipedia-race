import { useEffect } from 'react';
import type { RefObject } from 'react';
import { useSession } from '../state/store';
import { anchorAt, measureBlocks } from './anchor';

/** At most four reading positions a second. */
export const REPORT_INTERVAL_MS = 250;

const ARTICLE_BODY = '.wiki-body';
const STICKY_HEAD = '.play-sticky';

/** Where reading starts on this screen: just below the bar that stays at the top. */
function readingLine(): number {
  const head = document.querySelector(STICKY_HEAD);
  return Math.max(head?.getBoundingClientRect().bottom ?? 0, 0);
}

/**
 * While `active`, tells the server where the player is reading the article in `column`: when the
 * article opens and whenever the page has scrolled to another anchor, never more often than the
 * interval. `step` is the step count the open article belongs to.
 */
export function useReportReading(
  column: RefObject<HTMLElement | null>,
  step: number,
  active: boolean,
): void {
  const report = useSession((s) => s.reportReading);
  useEffect(() => {
    if (!active) return;
    let last: string | null = null;
    let sentAt = -Infinity;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const send = (): void => {
      timer = null;
      const body = column.current?.querySelector(ARTICLE_BODY);
      if (body == null) return;
      // The interval paces the measuring too, whether or not the anchor moved.
      sentAt = performance.now();
      const anchor = anchorAt(measureBlocks(body, 0), readingLine());
      const key = `${anchor.block}:${anchor.offset}`;
      if (key === last) return;
      last = key;
      report({ step, ...anchor });
    };
    const schedule = (): void => {
      timer ??= setTimeout(send, Math.max(sentAt + REPORT_INTERVAL_MS - performance.now(), 0));
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (timer !== null) clearTimeout(timer);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [column, step, active, report]);
}
