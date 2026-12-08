import { t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { ROUND_PAIR, inLobby } from './helpers/round';
import { expectNoSideScroll } from './helpers/screen';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

/** Notes, for every key pressed other than Control itself, whether the page stopped the browser's action. */
async function watchKeys(page: Page): Promise<() => Promise<boolean[]>> {
  await page.evaluate(() => {
    const seen: boolean[] = [];
    Object.assign(window, { seenKeys: seen });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Control') seen.push(event.defaultPrevented);
    });
  });
  return () => page.evaluate(() => (window as unknown as { seenKeys: boolean[] }).seenKeys);
}

test('a round that forbids finding in the page stops Control+F; the next round does not', async ({
  browser,
}) => {
  test.slow();
  const [host, guest] = await inLobby(browser, 'balapan', {
    rounds: 2,
    prepare: (page) => page.setViewportSize({ width: 390, height: 844 }),
  });
  const first = host.getByTestId('round-1');
  await first.getByLabel(t.settings.find).selectOption('tidak');
  await expect(first.getByTestId('find-hint')).toHaveText(t.settings.findHint);
  await expect(first.getByTestId('round-mark')).toHaveText(['Cari: tidak']);
  await expect(host.getByTestId('round-2').getByTestId('find-hint')).toHaveCount(0);
  await expect(guest.getByTestId('round-1')).toContainText('Cari: tidak');
  await expect(guest.getByTestId('round-2')).not.toContainText('Cari');
  await expectNoSideScroll(host);

  // In the lobby the shortcut is the browser's own.
  const lobbyKeys = await watchKeys(guest);
  await guest.keyboard.press('Control+F');
  expect(await lobbyKeys()).toEqual([false]);

  await host.getByRole('button', { name: t.lobby.start }).click();
  await expect(guest.getByTestId('intro-find')).toHaveText('Cari di halaman dilarang');
  await waitForPhase(guest, 'playing');
  await expect(guest.getByTestId('article-title')).toHaveText(ROUND_PAIR.start);
  await expect(guest.getByTestId('find-rule')).toHaveText('Cari di halaman dilarang');
  await expectNoSideScroll(guest);

  await guest.keyboard.press('Control+F');
  await expect(guest.getByRole('alert')).toHaveText('Mencari di halaman dilarang di ronde ini.');
  await guest.keyboard.press('F3');
  await guest.keyboard.press('/');
  await guest.keyboard.press('a');
  expect((await lobbyKeys()).slice(1)).toEqual([true, true, true, false]);
  await expect(guest.getByTestId('article-title')).toHaveText(ROUND_PAIR.start);
  await expect(guest.getByTestId('steps')).toHaveText('0');

  // On a phone the host's End round is in the board, which opens from the dock.
  await host.getByRole('button', { name: t.board.show }).click();
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await host.getByRole('button', { name: t.result.next }).click();
  await waitForPhase(guest, 'intro');
  await expect(guest.getByTestId('intro-find')).toHaveCount(0);
  await waitForPhase(guest, 'playing');
  await expect(guest.getByTestId('article-title')).toBeVisible();
  await expect(guest.getByTestId('find-rule')).toHaveCount(0);
  const before = (await lobbyKeys()).length;
  await guest.keyboard.press('Control+F');
  await guest.keyboard.press('/');
  expect((await lobbyKeys()).slice(before)).toEqual([false, false]);
  await expect(guest.getByRole('alert')).toHaveCount(0);
});
