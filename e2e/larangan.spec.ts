import { t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { threeInLobby } from './helpers/session';
import { expect, test } from './helpers/test';

test.use({ viewport: { width: 1280, height: 720 } });

test('a round with a banned article and no Back: the player finds another way', async ({
  browser,
}) => {
  test.slow();
  const {
    pages: [screen, player],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  const host = screen!;
  const rani = player!;
  await rani.setViewportSize({ width: 390, height: 844 });

  // Alfa links to Beta and Gama only: with Beta banned, Gama is the one way on.
  await host.getByLabel(t.settings.perRound).check();
  const first = host.getByTestId('round-1');
  await first.getByLabel(t.settings.difficulty).selectOption('easy');
  await first.getByRole('button', { name: t.settings.choosePair }).click();
  await host.getByLabel(t.settings.startArticle).fill('Alfa');
  await host.getByLabel(t.settings.targetArticle).fill('Epsilon');
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(first).toContainText('Alfa → Epsilon');
  await first.getByLabel(t.settings.back).selectOption('tidak');
  await expect(first.getByTestId('back-hint')).toHaveText(
    t.settings.backHint(t.difficulties.easy, false),
  );
  await first.getByRole('button', { name: t.settings.bannedAdd }).click();
  await host.getByLabel(t.settings.bannedTitle).fill('bet');
  await host.getByRole('option', { name: 'Beta', exact: true }).click();
  await host.getByRole('button', { name: t.settings.bannedUse, exact: true }).click();
  await expect(first.getByTestId('ban-chip')).toHaveText(['Beta×']);
  await expect(first.getByTestId('round-mark')).toHaveText(['Kembali: tidak', '1 terlarang']);

  // The start of the picked pair cannot be banned.
  await first.getByRole('button', { name: t.settings.bannedAdd }).click();
  await host.getByLabel(t.settings.bannedTitle).fill('Alfa');
  await host.getByRole('button', { name: t.settings.bannedUse, exact: true }).click();
  await expect(first.getByRole('alert')).toHaveText(t.settings.bannedEndpoint);
  await host.getByRole('button', { name: t.settings.cancelPair }).click();
  await expect(rani.getByTestId('round-1')).toContainText('Kembali: tidak · 1 terlarang');
  await expect(rani.getByTestId('settings')).not.toContainText('Beta');

  await host.getByLabel(t.lobby.presenterMode).check();
  await expect(host.getByTestId('presenter-code')).toBeVisible();
  await host.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(host, 'intro');
  await expect(host.getByTestId('intro-difficulty')).toHaveText('Easy');
  await expect(host.getByTestId('presenter-banned')).toContainText('Beta');
  await expectAtLeast(host, 'presenter-banned', 28);
  await expect(rani.getByTestId('intro-banned')).toContainText('Beta');

  await waitForPhase(rani, 'playing');
  const title = rani.getByTestId('article-title');
  const steps = rani.getByTestId('steps');
  await expect(title).toHaveText('Alfa');
  await expect(rani.getByTestId('banned')).toHaveText('Dilarang: Beta');
  await expectNoSideScroll(rani);
  await expect(host.getByTestId('banned')).toHaveText('Dilarang: Beta');
  await expectAtLeast(host, 'banned', 28);

  const banned = rani.getByTestId('article').locator('[data-wiki-banned]');
  await expect(banned).toHaveText(['Beta']);
  await expect(banned).toHaveAttribute('aria-disabled', 'true');
  await expect(banned).toHaveAttribute('title', t.play.bannedLink);
  await expect(banned).toHaveCSS('text-decoration-line', 'line-through');
  await banned.click({ force: true });
  await expect(title).toHaveText('Alfa');
  await expect(steps).toHaveText('0');

  // "Beta lama" redirects to Beta: the link looks ordinary, and the server stops the move.
  await rani.getByTestId('article').getByRole('link', { name: 'Beta lama', exact: true }).click();
  await expect(rani.getByRole('alert')).toHaveText(t.play.bannedMove);
  await expect(title).toHaveText('Alfa');
  await expect(steps).toHaveText('0');

  await rani.getByTestId('article').getByRole('link', { name: 'Gama', exact: true }).click();
  await expect(title).toHaveText('Gama');
  await expect(steps).toHaveText('1');
  await expect(rani.getByRole('alert')).toHaveCount(0);
  await expect(rani.getByRole('button', { name: t.play.back })).toHaveCount(0);
  await rani.getByTestId('article').getByRole('link', { name: 'Zeta', exact: true }).click();
  await expect(title).toHaveText('Zeta');
  await rani.getByTestId('article').getByRole('link', { name: 'Epsilon', exact: true }).click();
  await expect(rani.getByTestId('arrived')).toBeVisible();
  await expect(host.getByTestId('presenter-board')).toContainText('Rani');
});
