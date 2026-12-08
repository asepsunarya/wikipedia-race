import { t } from '../packages/client/src/text/id';
import { joinBots } from './helpers/bots';
import { waitForPhase, walkTo } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { createRoom, joinRoom, newPlayerPage } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

const BOT_NAMES = Array.from({ length: 17 }, (_, index) => `Pemain ${index + 1}`);
const PLAYERS = BOT_NAMES.length + 1;
// What a presenter screen shows of a long list, and of a lobby's names.
const ROWS = 8;
const CHIPS = 16;

async function expectNoScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSideScroll(page);
}

test('a room for twenty: eighteen players on a presenter screen and a phone', async ({
  browser,
  baseURL,
}) => {
  test.slow();
  const host = await newPlayerPage(browser);
  await host.setViewportSize({ width: 390, height: 844 });
  const { code, inviteUrl } = await createRoom(host, 'Rani');
  const screen = await newPlayerPage(browser);
  await screen.setViewportSize({ width: 1280, height: 720 });
  await joinRoom(screen, inviteUrl, 'Layar');
  await host.getByRole('button', { name: t.lobby.makeScreenOf('Layar') }).click();
  await expect(screen.getByTestId('presenter')).toBeVisible();

  // A room for more than twenty has no Estafet; the host settles on twenty.
  await host.getByRole('radio', { name: t.settings.capacityOption(50) }).check();
  await expect(host.getByTestId('player-count')).toHaveText('1/50');
  await expect(host.getByRole('radio', { name: t.modes.estafet })).toBeDisabled();
  await expect(host.getByTestId('mode-reason')).toHaveText(t.settings.capacityTurnBased);
  await host.getByRole('radio', { name: t.settings.capacityOption(20) }).check();
  await expect(host.getByTestId('player-count')).toHaveText('1/20');
  await expect(host.getByRole('radio', { name: t.modes.estafet })).toBeEnabled();

  const bots = await joinBots(baseURL!, code, BOT_NAMES);
  try {
    await expect(host.getByTestId('player-count')).toHaveText(`${PLAYERS}/20`);
    await expect(screen.getByTestId('player-count')).toHaveText(`${PLAYERS}/20`);
    await expect(screen.getByTestId('presenter-name')).toHaveCount(CHIPS);
    await expect(screen.getByTestId('crowd-rest')).toHaveText(t.crowd.others(PLAYERS - CHIPS));
    await expectAtLeast(screen, 'presenter-name', 28);
    // The names and their count fit the screen: nothing of the list is below its edge.
    const list = await screen.getByTestId('crowd-rest').boundingBox();
    expect(list!.y + list!.height).toBeLessThanOrEqual(720);
    await expectNoSideScroll(screen);
    // Twenty or fewer: the phone lists everyone, the host's actions on every row.
    await expect(host.getByTestId('player')).toHaveCount(PLAYERS);
    await expectNoSideScroll(host);

    await host.getByRole('button', { name: t.lobby.start }).click();
    await waitForPhase(screen, 'playing');
    const target = await screen.getByTestId('presenter-target').innerText();
    for (const bot of bots.slice(0, 5)) expect(await bot.moveTo(target)).toEqual({ ok: true });
    const board = screen.getByTestId('presenter-board');
    await expect(board.getByTestId('presenter-name')).toHaveCount(ROWS);
    await expect(board.getByTestId('presenter-name')).toContainText(BOT_NAMES.slice(0, 5));
    await expect(board.getByTestId('crowd-rest')).toHaveText(
      `${t.crowd.others(PLAYERS - ROWS)} · ${t.crowd.underway(PLAYERS - ROWS)}`,
    );
    await expectAtLeast(screen, 'presenter-name', 28);
    await expectNoScroll(screen);

    for (const bot of bots.slice(5)) expect(await bot.moveTo(target)).toEqual({ ok: true });
    await walkTo(host, target);
    await waitForPhase(screen, 'round-result');
    await waitForPhase(host, 'round-result');
    // The result page is long by design; its lists are not: eight rows each and a count.
    await expect(screen.getByTestId('replay-lane')).toHaveCount(ROWS);
    await expect(screen.getByRole('button', { name: t.journey.watch })).toHaveCount(ROWS);
    await expect(screen.getByTestId('replay').getByTestId('crowd-rest')).toHaveText(
      t.crowd.others(PLAYERS - ROWS),
    );
    await expect(screen.getByTestId('round-scores').locator('tbody')).toHaveCount(ROWS);
    await expect(screen.getByTestId('standings').locator('tbody tr')).toHaveCount(ROWS);
    await expectNoSideScroll(screen);

    // The last to arrive finds their own row on the phone, with everyone else's.
    const scores = host.getByTestId('round-scores');
    await expect(scores.locator('tbody')).toHaveCount(PLAYERS);
    const own = scores.locator('tbody', { hasText: 'Rani' });
    await own.scrollIntoViewIfNeeded();
    await expect(own).toBeInViewport();
    await expectNoSideScroll(host);
  } finally {
    for (const bot of bots) bot.close();
  }
});
