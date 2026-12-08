import { useEffect } from 'react';
import { useSession } from '../state/store';
import { t } from '../text/id';

/** The notice about a blocked find shortcut shows at most once in this long. */
export const FIND_NOTICE_GAP_MS = 2_000;
/** How long that notice stays when nothing else replaces it. */
export const FIND_NOTICE_SHOW_MS = 4_000;

/** Whether the key press lands in something the player types into. */
function inField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable ||
    target.closest('[contenteditable]:not([contenteditable="false"])') !== null
  );
}

/**
 * Whether the key press opens the browser's find-in-page: Ctrl+F and Cmd+F, F3 with or without
 * Shift, Ctrl+G and Cmd+G with or without Shift, and the quick-find keys "/" and "'" pressed
 * outside a field.
 */
export function isFindShortcut(event: KeyboardEvent): boolean {
  if (event.altKey) return false;
  if (typeof event.key !== 'string') return false;
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  if (key === 'f3') return true;
  if (command) return key === 'g' || (key === 'f' && !event.shiftKey);
  return (key === '/' || key === "'") && !inField(event.target);
}

/**
 * While `forbidden`, the shortcuts that open the browser's find-in-page do nothing on this
 * screen and a notice says why. It is an aid to a house rule, not a lock: the browser's own menu
 * and a phone's "find in page" cannot be reached from a page. The listener is only there while
 * such a round is played.
 */
export function useFindBlock(forbidden: boolean): void {
  useEffect(() => {
    if (!forbidden) return;
    let shownAt: number | null = null;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const clear = (): void => {
      if (useSession.getState().notice === t.play.findBlocked)
        useSession.setState({ notice: null });
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isFindShortcut(event)) return;
      event.preventDefault();
      const at = Date.now();
      if (shownAt !== null && at - shownAt < FIND_NOTICE_GAP_MS) return;
      shownAt = at;
      useSession.setState({ notice: t.play.findBlocked });
      clearTimeout(hide);
      hide = setTimeout(clear, FIND_NOTICE_SHOW_MS);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      clearTimeout(hide);
      clear();
    };
  }, [forbidden]);
}
