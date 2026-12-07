import type { Phase } from '@wiki-sprint/shared';
import { pathBetween } from '../fixtures/wiki';
import { expect } from './test';
import type { Page } from './test';

// The intro lasts five seconds; a phase change can take that long to show.
const PHASE_TIMEOUT_MS = 10_000;

export async function waitForPhase(page: Page, phase: Phase): Promise<void> {
  await expect(page.locator(`main[data-phase="${phase}"]`)).toBeVisible({
    timeout: PHASE_TIMEOUT_MS,
  });
}

/** The followable article link with exactly this text. */
export function articleLink(page: Page, name: string) {
  return page.getByTestId('article').getByRole('link', { name, exact: true });
}

/** Follows article links from the open article to `target`, one load at a time. */
export async function walkTo(page: Page, target: string): Promise<void> {
  const title = page.getByTestId('article-title');
  await expect(title).toBeVisible();
  for (const next of pathBetween(await title.innerText(), target)) {
    await articleLink(page, next).click();
    if (next !== target) await expect(title).toHaveText(next);
  }
}
