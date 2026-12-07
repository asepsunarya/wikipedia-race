import { expect } from './test';
import type { Page } from './test';

/** The computed font size of every element the locator matches, in CSS pixels. */
async function fontSizes(page: Page, testId: string): Promise<number[]> {
  return page
    .getByTestId(testId)
    .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
}

/** Every element with this test id is shown at `px` or larger, and there is at least one. */
export async function expectAtLeast(page: Page, testId: string, px: number): Promise<void> {
  const sizes = await fontSizes(page, testId);
  expect(sizes.length, testId).toBeGreaterThan(0);
  for (const size of sizes) expect(size, testId).toBeGreaterThanOrEqual(px);
}

export async function expectNoSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
