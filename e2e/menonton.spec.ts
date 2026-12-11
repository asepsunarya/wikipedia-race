import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { createRoom, joinRoom, newPlayerPage } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Locator, Page } from './helpers/test';

const WATCH_EVENT = 'watch:scroll';

/** Every game-socket frame the page receives from now on. */
function receivedFrames(page: Page): string[] {
  const frames: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framereceived', (frame) => frames.push(String(frame.payload))),
  );
  return frames;
}

function paragraph(scope: Page | Locator, number: number): Locator {
  return scope.getByText(`Paragraf panjang ${number}.`, { exact: false });
}

test('a player who has arrived watches a racing player live; one still racing sees nobody', async ({
  browser,
}) => {
  const rani = await newPlayerPage(browser);
  const bimo = await newPlayerPage(browser);
  const citra = await newPlayerPage(browser);
  const citraFrames = receivedFrames(citra);
  const raniFrames = receivedFrames(rani);
  const { inviteUrl } = await createRoom(rani, 'Rani');
  await joinRoom(bimo, inviteUrl, 'Bimo');
  await joinRoom(citra, inviteUrl, 'Citra');
  await rani.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani, bimo, citra]) await waitForPhase(page, 'playing');

  // Rani arrives and, without choosing anyone, is shown the article of a player still racing.
  await walkTo(rani, await rani.getByTestId('target').innerText());
  const pane = rani.getByTestId('watch-pane');
  const watchedTitle = pane.getByTestId('article-title');
  await expect(watchedTitle).toHaveText('Alfa');
  await expect(rani.getByTestId('watch-who')).toContainText(t.watch.nowWatching);
  await expect(rani.getByTestId('watch-name')).toHaveText(/^(Bimo|Citra)$/);
  await expect(rani.getByTestId('board')).toBeVisible();
  await expect(rani.getByRole('button', { name: t.play.back })).toHaveCount(0);

  // The other racing player is one click away, and the button always changes who is watched.
  const switchPlayer = rani.getByRole('button', { name: t.watch.switch });
  if ((await rani.getByTestId('watch-name').innerText()) !== 'Bimo') await switchPlayer.click();
  await expect(rani.getByTestId('watch-name')).toHaveText('Bimo');

  // The watched article is read-only: a click on its link moves nobody.
  await pane.getByRole('link', { name: 'Beta', exact: true }).first().click();
  await expect(watchedTitle).toHaveText('Alfa');
  await expect(rani.getByTestId('watch-steps')).toHaveText('0');

  // Bimo clicks a link: Rani sees which one, then ends up on the new article.
  // Beta and Alfa are never a Medium target in the e2e pool, so the round keeps going.
  await articleLink(bimo, 'Beta').click();
  await expect(pane.locator('[data-watch-click]')).toHaveText('Beta');
  await expect(watchedTitle).toHaveText('Beta');
  await expect(pane.locator('[data-watch-click]')).toHaveCount(0);
  await expect(rani.getByTestId('watch-steps')).toHaveText('1');
  await expect(rani.getByTestId('watch-route')).toHaveText('AlfaBeta');

  // Bimo scrolls down the long article: Rani's copy follows to the same paragraphs.
  await expect(bimo.getByTestId('article-title')).toHaveText('Beta');
  await expect(paragraph(pane, 30)).not.toBeInViewport();
  await paragraph(bimo, 30).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(paragraph(pane, 30)).toBeInViewport();
  await expect(paragraph(pane, 2)).not.toBeInViewport();
  expect(await pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
  await bimo.evaluate(() => window.scrollTo({ top: 0 }));
  await expect(paragraph(pane, 2)).toBeInViewport();
  await expect(paragraph(pane, 30)).not.toBeInViewport();
  expect(raniFrames.some((frame) => frame.includes(WATCH_EVENT))).toBe(true);

  // The next click is followed too.
  await articleLink(bimo, 'Alfa').click();
  await expect(watchedTitle).toHaveText('Alfa');
  await expect(rani.getByTestId('watch-steps')).toHaveText('2');

  // Citra is still racing: her page shows her own article only, and was never sent a position.
  await expect(citra.getByTestId('watch-pane')).toHaveCount(0);
  await expect(citra.getByTestId('article-title')).toHaveCount(1);
  await expect(citra.getByTestId('article-title')).toHaveText('Alfa');
  await expect(citra.getByTestId('board')).not.toContainText(t.board.currentlyAt);
  expect(citraFrames.some((frame) => frame.includes('"view"'))).toBe(true);
  expect(citraFrames.filter((frame) => frame.includes(WATCH_EVENT))).toEqual([]);

  // When Bimo arrives, Rani moves on to Citra without being asked.
  await walkTo(bimo, await bimo.getByTestId('target').innerText());
  await expect(rani.getByTestId('watch-name')).toHaveText('Citra');
  await expect(watchedTitle).toHaveText('Alfa');
  await expect(switchPlayer).toHaveCount(0);
});

test('a member the host marked as watching follows the racing players live from the start', async ({
  browser,
}) => {
  const rani = await newPlayerPage(browser);
  const bimo = await newPlayerPage(browser);
  const citra = await newPlayerPage(browser);
  const citraFrames = receivedFrames(citra);
  const bimoFrames = receivedFrames(bimo);
  const { inviteUrl } = await createRoom(rani, 'Rani');
  await joinRoom(bimo, inviteUrl, 'Bimo');
  await joinRoom(citra, inviteUrl, 'Citra');
  const citraRow = rani.getByTestId('player').filter({ hasText: 'Citra' });
  await citraRow.getByRole('button', { name: t.lobby.watch }).click();
  await expect(citraRow).toContainText(t.lobby.watchingTag);
  await rani.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani, bimo, citra]) await waitForPhase(page, 'playing');

  // Citra plays nothing this round: her screen opens the article of a player still racing.
  const pane = citra.getByTestId('watch-pane');
  const watchedTitle = pane.getByTestId('article-title');
  await expect(watchedTitle).toHaveText('Alfa');
  await expect(citra.getByTestId('watch-who')).toContainText(t.watch.nowWatching);
  await expect(citra.getByTestId('watch-name')).toHaveText(/^(Rani|Bimo)$/);
  await expect(citra.getByText(t.play.watchingByChoice)).toBeVisible();
  await expect(citra.getByTestId('board')).toContainText(`${t.board.currentlyAt} Alfa`);
  await expect(citra.getByRole('button', { name: t.play.back })).toHaveCount(0);

  // She can switch between the two racing players.
  const switchPlayer = citra.getByRole('button', { name: t.watch.switch });
  if ((await citra.getByTestId('watch-name').innerText()) !== 'Rani') await switchPlayer.click();
  await expect(citra.getByTestId('watch-name')).toHaveText('Rani');
  await switchPlayer.click();
  await expect(citra.getByTestId('watch-name')).toHaveText('Bimo');

  // The watched article is read-only for her.
  await pane.getByRole('link', { name: 'Beta', exact: true }).first().click();
  await expect(watchedTitle).toHaveText('Alfa');

  // Bimo clicks a link: she sees which one, then the next article, and follows his reading.
  await articleLink(bimo, 'Beta').click();
  await expect(pane.locator('[data-watch-click]')).toHaveText('Beta');
  await expect(watchedTitle).toHaveText('Beta');
  await expect(citra.getByTestId('watch-steps')).toHaveText('1');
  await expect(citra.getByTestId('watch-route')).toHaveText('AlfaBeta');
  await expect(bimo.getByTestId('article-title')).toHaveText('Beta');
  await expect(paragraph(pane, 30)).not.toBeInViewport();
  await paragraph(bimo, 30).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(paragraph(pane, 30)).toBeInViewport();
  expect(citraFrames.some((frame) => frame.includes(WATCH_EVENT))).toBe(true);

  // Rani is still on the start article, one switch away.
  await switchPlayer.click();
  await expect(citra.getByTestId('watch-name')).toHaveText('Rani');
  await expect(watchedTitle).toHaveText('Alfa');

  // The players still racing are shown nobody and were never sent a position.
  for (const racer of [rani, bimo]) {
    await expect(racer.getByTestId('watch-pane')).toHaveCount(0);
    await expect(racer.getByTestId('board')).not.toContainText(t.board.currentlyAt);
  }
  expect(bimoFrames.some((frame) => frame.includes('"view"'))).toBe(true);
  expect(bimoFrames.filter((frame) => frame.includes(WATCH_EVENT))).toEqual([]);
});

test('on a phone the watched article sits between who is watched and the board', async ({
  browser,
}) => {
  const rani = await newPlayerPage(browser);
  const bimo = await newPlayerPage(browser);
  await rani.setViewportSize({ width: 390, height: 844 });
  const { inviteUrl } = await createRoom(rani, 'Rani');
  await joinRoom(bimo, inviteUrl, 'Bimo');
  await rani.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani, bimo]) await waitForPhase(page, 'playing');
  await walkTo(rani, await rani.getByTestId('target').innerText());
  const top = async (testId: string): Promise<number> =>
    (await rani.getByTestId(testId).boundingBox())!.y;
  await expect(rani.getByTestId('watch-pane').getByTestId('article-title')).toHaveText('Alfa');
  expect(await top('watch-who')).toBeLessThan(await top('watch-pane'));
  expect(await top('watch-pane')).toBeLessThan(await top('board'));
  await expect(rani.getByRole('button', { name: t.watch.switch })).toHaveCount(0);
  expect(await rani.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
