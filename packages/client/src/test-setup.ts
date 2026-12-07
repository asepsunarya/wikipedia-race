/**
 * jsdom knows the dialog element but not how it opens as a modal. The tests get the part of
 * that behaviour the app relies on: the `open` attribute, the focus moving inside, and the
 * `close` event. Keeping the focus inside and closing on Escape are the browser's own work and
 * are checked in the end-to-end tests.
 */
const dialog = globalThis.HTMLDialogElement?.prototype;

if (dialog !== undefined && typeof dialog.showModal !== 'function') {
  dialog.showModal = function showModal(this: HTMLDialogElement): void {
    this.setAttribute('open', '');
    this.querySelector<HTMLElement>('button, input, [tabindex="0"]')?.focus();
  };
  dialog.close = function close(this: HTMLDialogElement): void {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
