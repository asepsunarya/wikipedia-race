import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

type DialogProps = {
  title: string;
  closeLabel: string;
  /** Asked for by the close button and by Escape; whoever opened the dialog takes it away. */
  onClose: () => void;
  children: ReactNode;
};

/** What Tab stops at; a tab that is not the chosen one is reached with the arrow keys instead. */
const TAB_STOPS = 'button, input, select, textarea, a[href], [tabindex="0"]';

/**
 * A modal dialog, shown for as long as it is mounted. The browser's own dialog makes the page
 * behind it inert and asks to close on Escape; here Tab also turns round at either end instead
 * of leaving for the browser's own controls, and Escape closes from a search box too, which
 * would otherwise only be emptied by it.
 */
export function Dialog({ title, closeLabel, onClose, children }: DialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const stops = [...dialog.current!.querySelectorAll<HTMLElement>(TAB_STOPS)].filter(
      (stop) => stop.tabIndex >= 0 && !stop.hasAttribute('disabled'),
    );
    const from = event.shiftKey ? stops[0] : stops.at(-1);
    const to = event.shiftKey ? stops.at(-1) : stops[0];
    if (document.activeElement !== from && dialog.current!.contains(document.activeElement)) return;
    event.preventDefault();
    to?.focus();
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby={`${id}-title`}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={`${id}-title`} className="modal-title">
          {title}
        </h2>
        <button type="button" className="btn btn-secondary btn-small" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
      {children}
    </dialog>
  );
}
