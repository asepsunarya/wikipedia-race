import { t } from '../packages/client/src/text/id';
import {
  createRoom,
  newPlayerPage,
  threeInLobby,
  twoPlayers,
  twoPlayersInLobby,
  waitUntilOnline,
} from './helpers/session';
import { waitForPhase } from './helpers/play';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

/**
 * Sends one round trip on this page's own socket (watch, then stop watching),
 * so every earlier answer and view for it has arrived.
 */
async function settle(page: Page, ownName: string): Promise<void> {
  const own = page.getByTestId('player').filter({ hasText: ownName });
  await own.getByRole('button', { name: t.lobby.watch }).click();
  await expect(own).toContainText(t.lobby.watchingTag);
  await own.getByRole('button', { name: t.lobby.unwatch }).click();
  await expect(own).not.toContainText(t.lobby.watchingTag);
}

test('host creates a room; a guest joins from the invite link in two actions', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayers(browser);
  const { code, inviteUrl } = await createRoom(host, 'Rani');
  expect(code).toMatch(/^[A-Z2-9]{4}$/);
  expect(inviteUrl).toBe(`http://127.0.0.1:4173/play/sprint-wiki/?room=${code}`);
  await guest.goto(inviteUrl);
  await guest.getByLabel(t.home.nameLabel).fill('Bimo');
  await waitUntilOnline(guest);
  await guest.keyboard.press('Enter');
  for (const page of [host, guest])
    await expect(page.getByTestId('player')).toContainText(['Rani', 'Bimo']);
  await expect(host.getByTestId('player-count')).toHaveText('2/8');
  await expect(host.getByRole('button', { name: t.lobby.start })).toBeEnabled();
  await expect(guest.getByRole('button', { name: t.lobby.start })).toHaveCount(0);
});

test('joining by typing the code works in lower case with spaces', async ({ browser }) => {
  const [host, guest] = await twoPlayers(browser);
  const { code } = await createRoom(host, 'Rani');
  await guest.goto('./');
  await guest.getByLabel(t.home.nameLabel).fill('Bimo');
  await guest.getByLabel(t.home.codeLabel).fill(` ${code.toLowerCase()} `);
  await waitUntilOnline(guest);
  await guest.keyboard.press('Enter');
  await expect(guest.getByTestId('room-code')).toHaveText(code);
  await expect(guest.getByTestId('player')).toContainText(['Rani', 'Bimo']);
  expect(new URL(guest.url()).search).toBe(`?room=${code}`);
});

test('an invite link for a room that is gone explains itself and offers a new room', async ({
  page,
}) => {
  await page.goto('?room=ZZZZ');
  await page.getByLabel(t.home.nameLabel).fill('Sari');
  await waitUntilOnline(page);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText(t.notice.roomNotFound);
  await expect(page.getByRole('button', { name: t.home.create })).toBeVisible();
});

test('reloading in the lobby keeps the same player', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await guest.reload();
  await expect(guest.getByTestId('room-code')).toBeVisible();
  await settle(host, 'Rani');
  const names = (page: typeof host) => page.getByTestId('player').locator('td:first-child');
  await expect(names(host)).toHaveText(['Rani (host) (kamu)', 'Bimo']);
  await expect(names(guest)).toHaveText(['Rani (host)', 'Bimo (kamu)']);
  for (const page of [host, guest])
    await expect(page.getByTestId('player-count')).toHaveText('2/8');
});

test('stale credentials for a dead room are dropped on load', async ({ page }) => {
  await page.goto('./');
  await waitUntilOnline(page);
  await page.evaluate(() =>
    localStorage.setItem(
      'wiki-sprint:room:ZZZZ',
      JSON.stringify({ playerId: 'p1', secret: 'rahasia', savedAt: Date.now() }),
    ),
  );
  await page.goto('./?room=ZZZZ');
  await expect(page.getByRole('alert')).toHaveText(t.notice.roomNotFound);
  await expect(page.getByLabel(t.home.nameLabel)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wiki-sprint:room:ZZZZ'))).toBeNull();
});

test('names are shown as text and remembered', async ({ browser }) => {
  const host = await newPlayerPage(browser);
  await createRoom(host, '<b>Rani</b>');
  const row = host.getByTestId('player');
  await expect(row).toContainText('<b>Rani</b>');
  await expect(row.locator('b')).toHaveCount(0);
  const again = await host.context().newPage();
  await again.goto('./');
  await expect(again.getByLabel(t.home.nameLabel)).toHaveValue('<b>Rani</b>');
});

test('a player can mark themselves as watching', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  const bimoRow = (page: typeof host) => page.getByTestId('player').filter({ hasText: 'Bimo' });
  await bimoRow(guest).getByRole('button', { name: t.lobby.watch }).click();
  for (const page of [host, guest]) await expect(bimoRow(page)).toContainText(t.lobby.watchingTag);
  await bimoRow(host).getByRole('button', { name: t.lobby.unwatch }).click();
  for (const page of [host, guest])
    await expect(bimoRow(page)).not.toContainText(t.lobby.watchingTag);
});

test('a player marks themselves as watching between rounds and sits out the next', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(host, 'playing');
  await host.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(guest, 'round-result');
  const own = guest.getByTestId('next-player');
  await expect(own).toHaveCount(1);
  await expect(own).toContainText('Bimo');
  await own.getByRole('button', { name: t.lobby.watch }).click();
  await expect(own).toContainText(t.lobby.watchingTag);
  await expect(host.getByTestId('next-player').filter({ hasText: 'Bimo' })).toContainText(
    t.lobby.watchingTag,
  );
  await host.getByRole('button', { name: t.result.next }).click();
  await waitForPhase(guest, 'playing');
  await expect(guest.getByText(t.play.watchingTitle)).toBeVisible();
  // He has no article of his own to move through: the only one on his screen is the host's,
  // watched live and read-only.
  await expect(guest.getByTestId('watch-name')).toHaveText('Rani');
  await expect(guest.getByTestId('watch-pane').getByTestId('article-title')).toBeVisible();
  await expect(guest.getByTestId('article-title')).toHaveCount(1);
  await expect(guest.getByTestId('steps')).toHaveCount(0);
  await expect(host.getByTestId('watch-pane')).toHaveCount(0);
});

test('a guest cannot mark another player and sees who runs the room', async ({ browser }) => {
  const { pages } = await threeInLobby(browser, ['Rani', 'Bimo', 'Sari']);
  const guest = pages[1]!;
  await expect(guest.getByTestId('player-count')).toHaveText('3/8');
  await expect(guest.getByTestId('player').filter({ hasText: 'Rani' })).toContainText(
    t.lobby.hostTag,
  );
  await expect(
    guest.getByTestId('player').filter({ hasText: 'Sari' }).getByRole('button'),
  ).toHaveCount(0);
  await expect(guest.getByText(t.lobby.waitForHost)).toBeVisible();
});

test('a second create from the same tab is refused while the first is pending', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByLabel(t.home.nameLabel).fill('Rani');
  await page.getByRole('button', { name: t.home.create }).dblclick();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await settle(page, 'Rani');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('player')).toHaveCount(1);
  await expect(page.getByTestId('player-count')).toHaveText('1/8');
  const code = await page.getByTestId('room-code').innerText();
  const stored = await page.evaluate(
    (room) => localStorage.getItem(`wiki-sprint:room:${room}`),
    code,
  );
  expect(JSON.parse(stored ?? '{}')).toMatchObject({ playerId: expect.any(String) });
});

test('a stale tab for the same player is told the session moved', async ({ browser }) => {
  const host = await newPlayerPage(browser);
  await createRoom(host, 'Rani');
  await expect(host.getByTestId('connection-banner')).toHaveCount(0);
  const second = await host.context().newPage();
  await second.goto(host.url());
  await expect(second.getByTestId('room-code')).toBeVisible();
  await expect(host.getByText(t.replaced.title)).toBeVisible();
});

test('a lost connection shows a banner, refuses actions at once and recovers', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  const bimoRow = (page: typeof host) => page.getByTestId('player').filter({ hasText: 'Bimo' });
  await guest.context().setOffline(true);
  await expect(guest.getByTestId('connection-banner')).toHaveText(t.connection.reconnecting);
  await bimoRow(guest).getByRole('button', { name: t.lobby.watch }).click();
  await expect(guest.getByRole('alert')).toHaveText(t.notice.offline);
  await guest.context().setOffline(false);
  await expect(guest.getByTestId('connection-banner')).toHaveCount(0);
  for (const page of [host, guest]) {
    await expect(page.getByTestId('player')).toHaveCount(2);
    await expect(page.getByTestId('player')).toContainText(['Rani', 'Bimo']);
    await expect(bimoRow(page)).not.toContainText(t.lobby.disconnectedTag);
    await expect(bimoRow(page)).not.toContainText(t.lobby.watchingTag);
  }
});
