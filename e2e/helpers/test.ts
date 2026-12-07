import { test as base, expect } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';
import { mockWikipedia } from './mock-wikipedia';

type Tracked = { context: BrowserContext; blocked: string[]; ownedByFixture: boolean };

let tracked: Tracked[] = [];

async function track(
  context: BrowserContext,
  ownedByFixture: boolean,
  opts: { failOnce?: string[] },
): Promise<void> {
  const entry: Tracked = { context, blocked: [], ownedByFixture };
  tracked.push(entry);
  await mockWikipedia(context, { ...opts, onBlocked: (url) => entry.blocked.push(url) });
}

/** Opens a browser context that answers Wikipedia from the mock graph. */
export async function newMockedContext(
  browser: { newContext(): Promise<BrowserContext> },
  opts: { failOnce?: string[] } = {},
): Promise<BrowserContext> {
  const context = await browser.newContext();
  await track(context, false, opts);
  return context;
}

/**
 * Every spec imports `test` and `expect` from here: the built-in context gets
 * the Wikipedia mock, and a test fails when any context was left unmocked or
 * any request to an outside host was blocked.
 */
export const test = base.extend<{ outsideRequestGuard: void }>({
  context: async ({ context }, use) => {
    await track(context, true, {});
    await use(context);
  },
  outsideRequestGuard: [
    async ({ browser }, use) => {
      tracked = [];
      await use();
      const unmocked = browser.contexts().filter((c) => !tracked.some((e) => e.context === c));
      const blocked = tracked.flatMap((entry) => entry.blocked);
      for (const entry of tracked) if (!entry.ownedByFixture) await entry.context.close();
      for (const context of unmocked) await context.close();
      tracked = [];
      expect(unmocked, 'browser contexts without the Wikipedia mock').toHaveLength(0);
      expect(blocked, 'requests to hosts outside the test server').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { BrowserContext, Locator, Page } from '@playwright/test';
