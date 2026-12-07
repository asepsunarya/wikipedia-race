import { test as base, expect } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';
import { mockWikipedia } from './mock-wikipedia';

type Tracked = {
  context: BrowserContext;
  blocked: string[];
  refusedByPolicy: string[];
  ownedByFixture: boolean;
};

let tracked: Tracked[] = [];

async function track(
  context: BrowserContext,
  ownedByFixture: boolean,
  opts: { failOnce?: string[] },
): Promise<void> {
  const entry: Tracked = { context, blocked: [], refusedByPolicy: [], ownedByFixture };
  tracked.push(entry);
  // The page's Content-Security-Policy must not refuse anything the app itself loads or sends.
  // Inline handlers in article HTML (the fixtures carry some on purpose) are reported when the
  // sanitiser parses them; refusing those is the policy's job, so they do not count here.
  context.on('console', (message) => {
    const text = message.text();
    if (
      text.includes('Content Security Policy') &&
      !text.startsWith('Executing inline event handler')
    )
      entry.refusedByPolicy.push(text);
  });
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
      const refused = tracked.flatMap((entry) => entry.refusedByPolicy);
      for (const entry of tracked) if (!entry.ownedByFixture) await entry.context.close();
      for (const context of unmocked) await context.close();
      tracked = [];
      expect(unmocked, 'browser contexts without the Wikipedia mock').toHaveLength(0);
      expect(blocked, 'requests to hosts outside the test server').toEqual([]);
      expect(refused, 'loads refused by the content security policy').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { BrowserContext, Locator, Page } from '@playwright/test';
