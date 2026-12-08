import { t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { expectNoSideScroll } from './helpers/screen';
import { twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

// The countdown is the real one, 20 seconds: the server has no shorter clock for tests.
const AUTO_ADVANCE_MS = 20_000;
const ADVANCE_TIMEOUT_MS = AUTO_ADVANCE_MS + 10_000;

const NEXT_IN = /^Ronde berikutnya dalam 0:[0-2]\d$/;
const FINAL_IN = /^Hasil akhir dalam 0:[0-2]\d$/;

async function endRound(host: Page, guest: Page): Promise<void> {
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
  // On a phone the host's End round is in the board, which opens from the dock.
  await host.getByRole('button', { name: t.board.show }).click();
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
}

test('with Lanjut otomatis a two-round session runs on by itself, and Jeda holds it', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const [host, guest] = await twoPlayersInLobby(browser);
  for (const page of [host, guest]) await page.setViewportSize({ width: 390, height: 844 });
  await host.getByLabel(t.settings.roundCount).selectOption('2');
  const setting = host.getByTestId('auto-advance-setting');
  await expect(setting.getByRole('radio', { name: t.settings.autoAdvanceOff })).toBeChecked();
  await setting.getByRole('radio', { name: t.settings.autoAdvanceOn }).check();
  await expect(setting).toContainText(t.settings.autoAdvanceHint);
  await expect(guest.getByTestId('summary-auto-advance')).toHaveText('Nyala');
  await expect(guest.getByTestId('summary-round-count')).toHaveText('2');

  await host.getByRole('button', { name: t.lobby.start }).click();
  await endRound(host, guest);

  // Round 1 is over: everyone sees the countdown, only the host can pause it.
  for (const page of [host, guest])
    await expect(page.getByTestId('auto-countdown')).toHaveText(NEXT_IN);
  await expect(guest.getByRole('button', { name: t.result.autoPause })).toHaveCount(0);
  await expect(host.getByRole('button', { name: t.result.next })).toBeEnabled();
  await expectNoSideScroll(host);
  await host.getByRole('button', { name: t.result.autoPause }).click();
  for (const page of [host, guest])
    await expect(page.getByTestId('auto-paused')).toHaveText('Lanjut otomatis dijeda');
  await expect(guest.getByRole('button', { name: t.result.autoResume })).toHaveCount(0);

  // Paused, the result outlasts the countdown it had.
  await host.waitForTimeout(AUTO_ADVANCE_MS + 1_500);
  for (const page of [host, guest]) {
    await expect(page.locator('main[data-phase="round-result"]')).toBeVisible();
    await expect(page.getByTestId('auto-paused')).toBeVisible();
  }

  // Resumed, round 2 starts by itself after the full countdown.
  await host.getByRole('button', { name: t.result.autoResume }).click();
  await expect(guest.getByTestId('auto-countdown')).toHaveText(
    /^Ronde berikutnya dalam 0:(20|19)$/,
  );
  await expect(guest.getByTestId('intro-countdown')).toBeVisible({ timeout: ADVANCE_TIMEOUT_MS });
  await expect(guest.getByRole('heading', { name: t.intro.round(2, 2) })).toBeVisible();
  await waitForPhase(host, 'playing');

  // After the last round the final result comes by itself too.
  await endRound(host, guest);
  for (const page of [host, guest])
    await expect(page.getByTestId('auto-countdown')).toHaveText(FINAL_IN);
  for (const page of [host, guest])
    await expect(page.locator('main[data-phase="final"]')).toBeVisible({
      timeout: ADVANCE_TIMEOUT_MS,
    });
  await expect(host.getByRole('button', { name: t.final.again })).toBeVisible();
  await expect(guest.getByTestId('auto-countdown')).toHaveCount(0);
});
