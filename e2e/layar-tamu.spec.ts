import { t } from '../packages/client/src/text/id';
import { waitForPhase, walkTo } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { createRoom, joinRoom, newPlayerPage } from './helpers/session';
import { expect, test } from './helpers/test';

test('the host runs the room from a phone while a guest device is the presenter screen', async ({
  browser,
}) => {
  test.slow();
  const host = await newPlayerPage(browser);
  await host.setViewportSize({ width: 390, height: 844 });
  const { code, inviteUrl } = await createRoom(host, 'Rani');
  await expect(host.getByTestId('screen-help')).toHaveText(t.lobby.screenHelp);

  const screen = await newPlayerPage(browser);
  await screen.setViewportSize({ width: 1280, height: 720 });
  await joinRoom(screen, inviteUrl, 'Layar');
  await expect(screen.getByTestId('presenter')).toHaveCount(0);
  await expect(screen.getByRole('button', { name: t.lobby.makeScreen })).toHaveCount(0);
  await expect(screen.getByText(t.lobby.deviceLegend)).toHaveCount(0);

  await host.getByRole('button', { name: t.lobby.makeScreenOf('Layar') }).click();
  await expect(screen.getByTestId('presenter')).toBeVisible();
  await expect(screen.getByTestId('presenter-code')).toHaveText(code);
  await expect(screen.getByTestId('qr')).toHaveAttribute('data-invite-url', inviteUrl);
  await expect(screen.getByRole('button', { name: t.lobby.start })).toHaveCount(0);
  await expect(screen.getByText(t.lobby.deviceLegend)).toHaveCount(0);
  await expectAtLeast(screen, 'presenter-code', 96);
  await expectAtLeast(screen, 'presenter-name', 28);
  await expectNoSideScroll(screen);
  await expect(host.getByTestId('presenter')).toHaveCount(0);
  await expect(host.getByTestId('player-count')).toHaveText('1/8');
  await expect(host.getByTestId('presenter-note')).toContainText('Layar');
  await expect(host.getByRole('button', { name: t.lobby.unmakeScreenOf('Layar') })).toBeVisible();
  await expectNoSideScroll(host);

  const guest = await newPlayerPage(browser);
  await joinRoom(guest, inviteUrl, 'Bimo');
  await expect(screen.getByTestId('presenter-name')).toHaveText(['Rani', 'Bimo']);
  await expect(guest.getByTestId('presenter-note')).toContainText('Layar');
  await expect(guest.getByRole('button', { name: t.lobby.unmakeScreen })).toHaveCount(0);

  await host.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(screen, 'intro');
  await expect(screen.getByTestId('presenter-target')).toBeVisible();
  await expectAtLeast(screen, 'presenter-target', 56);
  await waitForPhase(screen, 'playing');
  await expect(screen.getByTestId('presenter-board')).toContainText('Rani');
  await expect(screen.getByTestId('presenter-board')).toContainText('Bimo');
  await expect(screen.getByTestId('presenter-board')).not.toContainText('Layar');
  await expect(screen.getByTestId('article-title')).toHaveCount(0);
  await expect(screen.getByRole('button', { name: t.play.endRound })).toHaveCount(0);
  await expectAtLeast(screen, 'presenter-name', 28);
  await expectNoSideScroll(screen);

  await walkTo(guest, await screen.getByTestId('presenter-target').innerText());
  await expect(host.getByTestId('article-title')).toBeVisible();
  await expectNoSideScroll(host);
  // On a phone the board is a bar at the bottom; the host's End round is in the opened board.
  await host.getByRole('button', { name: t.board.show }).click();
  await host.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(screen, 'round-result');
  await expect(screen.getByTestId('replay-lane')).toHaveCount(2);
  await expect(screen.getByRole('button', { name: t.replay.restart })).toBeVisible();
  await expect(screen.getByRole('button', { name: t.journey.watchOf('Bimo') })).toBeVisible();
  await expect(screen.getByRole('button', { name: t.result.next })).toHaveCount(0);
  await expect(screen.getByRole('button', { name: t.result.finish })).toHaveCount(0);
  await expectNoSideScroll(screen);

  await expect(host.getByTestId('replay-lane')).toHaveCount(0);
  await expect(host.getByRole('button', { name: t.result.finish })).toBeVisible();
  await expectNoSideScroll(host);
  await host.getByRole('button', { name: t.result.next }).click();
  await waitForPhase(screen, 'intro');
  await expect(screen.getByTestId('presenter-target')).toBeVisible();
  await waitForPhase(host, 'playing');
  await expect(host.getByTestId('article-title')).toBeVisible();
});
