import { t } from '../packages/client/src/text/id';
import { LINKS } from './fixtures/wiki';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { createRoom, newPlayerPage, seatPlayers, threeInLobby } from './helpers/session';
import { expect, test } from './helpers/test';

test.use({ viewport: { width: 1280, height: 720 } });

test('host runs a whole session from the presenter screen', async ({ browser }) => {
  test.slow();
  const {
    pages: [screen, a, b],
    code,
    inviteUrl: inviteLink,
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await expect(screen!.getByTestId('presenter-code')).toHaveText(code);
  await expect(screen!.getByTestId('qr')).toHaveAttribute('data-invite-url', inviteLink);
  await screen!.getByRole('button', { name: t.lobby.copyLink }).click();
  expect(await screen!.evaluate(() => navigator.clipboard.readText())).toBe(inviteLink);
  await expect(a!.getByTestId('player-count')).toHaveText('2/8');
  await screen!.getByRole('button', { name: t.lobby.start }).click();
  for (let round = 1; round <= 3; round++) {
    await expect(screen!.getByTestId('presenter-target')).toBeVisible();
    const target = await screen!.getByTestId('presenter-target').innerText();
    await waitForPhase(a!, 'playing');
    await expect(screen!.getByTestId('article-title')).toHaveCount(0);
    await walkTo(a!, target);
    await expect(screen!.getByTestId('presenter-board')).toContainText('Rani');
    await walkTo(b!, target);
    await expect(screen!.getByTestId('routes')).toBeVisible();
    await screen!
      .getByRole('button', { name: round < 3 ? t.result.next : t.result.toFinal })
      .click();
  }
  await expect(screen!.getByTestId('standings')).toBeVisible();
  await expect(screen!.getByTestId('standings')).not.toContainText('Layar');
  await screen!.getByRole('button', { name: t.final.again }).click();
  await expect(screen!.getByTestId('presenter-code')).toHaveText(code);
});

test('presenter text is large enough to read across a room', async ({ browser }) => {
  const {
    pages: [screen],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await expect(screen!.getByTestId('presenter-code')).toBeVisible();
  await expectAtLeast(screen!, 'presenter-code', 96);
  await expectAtLeast(screen!, 'presenter-name', 28);
  await expectNoSideScroll(screen!);

  await screen!.setViewportSize({ width: 360, height: 740 });
  await expectNoSideScroll(screen!);
  await screen!.setViewportSize({ width: 1280, height: 720 });

  await screen!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(screen!, 'intro');
  await expectAtLeast(screen!, 'presenter-target', 56);
  await expectNoSideScroll(screen!);
  await waitForPhase(screen!, 'playing');
  await expectAtLeast(screen!, 'presenter-target', 56);
  await expectAtLeast(screen!, 'presenter-timer', 56);
  await expectAtLeast(screen!, 'presenter-name', 28);
  await expectNoSideScroll(screen!);

  await screen!.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(screen!, 'round-result');
  await expect(screen!.getByRole('button', { name: t.result.next })).toBeInViewport();
  await expect(screen!.getByRole('button', { name: t.result.finish })).toBeInViewport();
  await expectNoSideScroll(screen!);
  await screen!.getByRole('button', { name: t.result.finish }).click();
  await screen!.getByRole('button', { name: t.result.finishConfirm }).click();
  await waitForPhase(screen!, 'final');
  await expect(screen!.getByTestId('standings')).toBeVisible();
  await expectNoSideScroll(screen!);
});

test('host can switch back to playing in the lobby and between rounds', async ({ browser }) => {
  test.slow();
  const {
    pages: [host, guest],
  } = await threeInLobby(browser, ['Rani', 'Bimo', 'Sari']);
  await host!.getByLabel(t.lobby.presenterMode).check();
  await expect(host!.getByTestId('presenter')).toBeVisible();
  await expect(guest!.getByTestId('player-count')).toHaveText('2/8');
  await expect(guest!.getByTestId('player').filter({ hasText: 'Rani' })).toHaveCount(0);
  await expect(guest!.getByTestId('presenter-note')).toContainText('Rani');

  await host!.getByLabel(t.lobby.playMode).check();
  await expect(host!.getByTestId('presenter')).toHaveCount(0);
  await expect(host!.getByTestId('room-code')).toBeVisible();
  await expect(guest!.getByTestId('player-count')).toHaveText('3/8');
  await expect(guest!.getByTestId('presenter-note')).toHaveCount(0);

  await host!.getByLabel(t.lobby.presenterMode).check();
  await host!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(host!, 'playing');
  await host!.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(host!, 'round-result');
  await expect(host!.getByTestId('presenter')).toBeVisible();

  await host!.getByLabel(t.lobby.playMode).check();
  await expect(host!.getByTestId('presenter')).toHaveCount(0);
  await host!.getByLabel(t.lobby.presenterMode).check();
  await expect(host!.getByTestId('presenter')).toBeVisible();
  await host!.getByLabel(t.lobby.playMode).check();
  await expect(host!.getByTestId('presenter')).toHaveCount(0);

  await host!.getByRole('button', { name: t.result.next }).click();
  await waitForPhase(host!, 'playing');
  await expect(host!.getByTestId('article-title')).toBeVisible();
});

test('players also get the QR code in the lobby', async ({ browser }) => {
  const {
    pages: [, guest],
    inviteUrl,
  } = await threeInLobby(browser, ['Rani', 'Bimo', 'Sari']);
  await expect(guest!.getByTestId('qr')).toHaveCount(0);
  await guest!.getByRole('button', { name: t.lobby.showQr }).click();
  await expect(guest!.getByTestId('qr')).toBeVisible();
  await expect(guest!.getByTestId('qr')).toHaveAttribute('data-invite-url', inviteUrl);
  await expect(guest!.getByTestId('invite-url')).toHaveText(inviteUrl);
});

test('Mulai stays in view on the presenter lobby with eight players seated', async ({
  browser,
}) => {
  const screen = await newPlayerPage(browser);
  await screen.setViewportSize({ width: 1280, height: 720 });
  const { inviteUrl } = await createRoom(screen, 'Layar');
  await screen.getByLabel(t.lobby.presenterMode).check();
  await seatPlayers(browser, inviteUrl, [
    'Rani',
    'Bimo',
    'Sari',
    'Dodi',
    'Yuli',
    'Agus',
    'Wati',
    'Hana',
  ]);
  await expect(screen.getByTestId('player-count')).toHaveText('8/8');
  await expect(screen.getByRole('button', { name: t.lobby.start })).toBeInViewport();
  await expectAtLeast(screen, 'presenter-code', 96);
  await expectAtLeast(screen, 'presenter-name', 28);
  await expectNoSideScroll(screen);
});

test('a pair the host sets on the presenter stays off the shared screen', async ({ browser }) => {
  test.slow();
  const {
    pages: [screen, a],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await expect(screen!.getByTestId('presenter')).toBeVisible();
  await screen!.getByLabel(t.settings.roundCount).selectOption('2');
  await screen!.getByLabel(t.settings.perRound).check();
  const second = screen!.getByTestId('round-2');
  await second.getByRole('button', { name: t.settings.choosePair }).click();
  await expect(screen!.getByTestId('pair-shared-hint')).toHaveText(t.settings.sharedScreenHint);
  await screen!.getByLabel(t.settings.startArticle).fill('Gama');
  await screen!.getByLabel(t.settings.targetArticle).fill('Zeta');
  await screen!.getByRole('button', { name: t.settings.usePair }).click();
  await expect(second).toContainText(t.settings.hostPair);
  await expect(screen!.getByTestId('pair-shared-hint')).toHaveCount(0);
  await expect(screen!.getByTestId('settings')).not.toContainText('Gama');
  await expect(screen!.getByTestId('settings')).not.toContainText('Zeta');

  await second.getByRole('button', { name: t.settings.choosePair }).click();
  await expect(screen!.getByLabel(t.settings.startArticle)).toHaveValue('');
  await expect(screen!.getByLabel(t.settings.targetArticle)).toHaveValue('');
  await screen!.getByRole('button', { name: t.settings.cancelPair }).click();

  await screen!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(a!, 'playing');
  await screen!.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(screen!, 'round-result');
  await expect(screen!.getByTestId('settings')).toContainText(t.settings.hostPair);
  await expect(screen!.getByTestId('settings')).not.toContainText('Zeta');
  await screen!.getByRole('button', { name: t.result.next }).click();
  await expect(screen!.getByTestId('presenter-target')).toHaveText('Zeta');
});

test('the host on the presenter marks players as watching in the lobby and between rounds', async ({
  browser,
}) => {
  test.slow();
  const {
    pages: [screen, rani, bimo],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  const bimoRow = screen!.getByTestId('player').filter({ hasText: 'Bimo' });
  await bimoRow.getByRole('button', { name: t.lobby.watch }).click();
  await expect(bimoRow).toContainText(t.lobby.watchingTag);
  await expect(bimo!.getByTestId('player').filter({ hasText: 'Bimo' })).toContainText(
    t.lobby.watchingTag,
  );
  await expect(screen!.getByRole('button', { name: t.lobby.start })).toBeInViewport();
  await bimoRow.getByRole('button', { name: t.lobby.unwatch }).click();
  await expect(bimoRow).not.toContainText(t.lobby.watchingTag);

  await screen!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(screen!, 'playing');
  await screen!.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(screen!, 'round-result');
  const raniRow = screen!.getByTestId('next-player').filter({ hasText: 'Rani' });
  await raniRow.getByRole('button', { name: t.lobby.watch }).click();
  await expect(raniRow).toContainText(t.lobby.watchingTag);
  await expect(screen!.getByRole('button', { name: t.result.next })).toBeInViewport();
  await expect(screen!.getByRole('button', { name: t.result.finish })).toBeInViewport();
  const nameSizes = await screen!
    .getByTestId('next-player')
    .locator('.p-name')
    .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  expect(nameSizes).toHaveLength(2);
  for (const size of nameSizes) expect(size).toBeGreaterThanOrEqual(28);
  await expectNoSideScroll(screen!);
  await screen!.getByRole('button', { name: t.result.next }).click();
  await waitForPhase(rani!, 'playing');
  await expect(rani!.getByText(t.play.watchingTitle)).toBeVisible();
  await expect(bimo!.getByTestId('article-title')).toBeVisible();
});

test('the presenter replays the routes of a finished round', async ({ browser }) => {
  test.slow();
  const {
    pages: [screen, rani, bimo],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await screen!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(bimo!, 'playing');
  const target = await screen!.getByTestId('presenter-target').innerText();
  await expect(bimo!.getByTestId('article-title')).toBeVisible();
  const start = await bimo!.getByTestId('article-title').innerText();
  // Bimo takes one step that does not reach the target; Rani walks all the way.
  const detour = LINKS[start]!.find((title) => title !== target)!;
  await articleLink(bimo!, detour).click();
  await expect(bimo!.getByTestId('article-title')).toHaveText(detour);
  await walkTo(rani!, target);
  await screen!.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(screen!, 'round-result');

  const replay = screen!.getByRole('region', { name: t.replay.heading });
  await expect(replay).toBeVisible();
  await expect(replay.getByRole('button', { name: t.replay.restart })).toBeVisible();
  await replay.getByRole('button', { name: t.replay.skip }).click();
  await expect(replay.getByTestId('replay-target')).toHaveText(target);
  await expect(replay.getByTestId('replay-lane').filter({ hasText: 'Rani' })).toContainText(
    t.board.arrived,
  );
  await expect(replay.getByTestId('replay-lane').filter({ hasText: 'Bimo' })).toContainText(
    t.result.notArrived,
  );
  await expectAtLeast(screen!, 'replay-chip', 28);
  await expectAtLeast(screen!, 'replay-target', 28);
  await expect(screen!.getByRole('button', { name: t.result.next })).toBeInViewport();
  await expectNoSideScroll(screen!);
});
