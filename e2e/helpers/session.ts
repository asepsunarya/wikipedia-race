import type { Browser, Page } from '@playwright/test';
import { t } from '../../packages/client/src/text/id';
import { expect, newMockedContext } from './test';

export async function newPlayerPage(
  browser: Browser,
  opts: { failOnce?: string[] } = {},
): Promise<Page> {
  const context = await newMockedContext(browser, opts);
  return context.newPage();
}

/** Waits until the home form can send, which needs a live connection. */
export async function waitUntilOnline(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: t.home.create })).toBeEnabled();
}

async function waitForLobby(page: Page): Promise<void> {
  await expect(page.getByTestId('room-code')).toBeVisible();
}

export async function createRoom(
  page: Page,
  name: string,
): Promise<{ code: string; inviteUrl: string }> {
  await page.goto('./');
  await page.getByLabel(t.home.nameLabel).fill(name);
  await page.getByRole('button', { name: t.home.create }).click();
  await waitForLobby(page);
  const code = await page.getByTestId('room-code').innerText();
  const inviteUrl = await page.getByTestId('invite-url').innerText();
  return { code, inviteUrl };
}

export async function joinRoom(page: Page, inviteUrl: string, name: string): Promise<void> {
  await page.goto(inviteUrl);
  await page.getByLabel(t.home.nameLabel).fill(name);
  await waitUntilOnline(page);
  await page.keyboard.press('Enter');
  await waitForLobby(page);
}

export async function twoPlayers(
  browser: Browser,
  opts: { failOnce?: string[] } = {},
): Promise<[Page, Page]> {
  return [await newPlayerPage(browser, opts), await newPlayerPage(browser, opts)];
}

async function expectPlayers(pages: Page[], names: string[]): Promise<void> {
  for (const page of pages) await expect(page.getByTestId('player')).toContainText(names);
}

export async function twoPlayersInLobby(
  browser: Browser,
  opts: { failOnce?: string[] } = {},
): Promise<[Page, Page]> {
  const [host, guest] = await twoPlayers(browser, opts);
  const { inviteUrl } = await createRoom(host, 'Rani');
  await joinRoom(guest, inviteUrl, 'Bimo');
  await expectPlayers([host, guest], ['Rani', 'Bimo']);
  return [host, guest];
}

export async function threeInLobby(
  browser: Browser,
  names: string[],
): Promise<{ pages: Page[]; code: string; inviteUrl: string }> {
  if (names.length !== 3) throw new Error('threeInLobby needs exactly three names');
  const pages: Page[] = [];
  while (pages.length < names.length) pages.push(await newPlayerPage(browser));
  const { code, inviteUrl } = await createRoom(pages[0]!, names[0]!);
  for (let i = 1; i < 3; i++) await joinRoom(pages[i]!, inviteUrl, names[i]!);
  await expectPlayers(pages, names);
  return { pages, code, inviteUrl };
}

/** Opens a page per name and joins each to the room, one after the other. */
export async function seatPlayers(
  browser: Browser,
  inviteUrl: string,
  names: string[],
): Promise<Page[]> {
  const pages: Page[] = [];
  for (const name of names) {
    const page = await newPlayerPage(browser);
    await joinRoom(page, inviteUrl, name);
    pages.push(page);
  }
  return pages;
}
