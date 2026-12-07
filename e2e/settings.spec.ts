import { t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

function round(page: Page, position: number) {
  return page.getByTestId(`round-${position}`);
}

function suggestions(page: Page) {
  return page.getByRole('listbox').getByRole('option');
}

function settings(page: Page) {
  return page.getByTestId('settings');
}

async function pickTitle(page: Page, label: string, typed: string, option: string) {
  await page.getByLabel(label).fill(typed);
  await page.getByRole('option', { name: option }).click();
}

async function openPicker(page: Page, position: number) {
  await round(page, position).getByRole('button', { name: t.settings.choosePair }).click();
}

const SEARCH_CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'api-user-agent',
};

test('host sets rounds one by one; guests see the plan but not a custom pair', async ({
  browser,
}) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByLabel(t.settings.roundCount).selectOption('2');
  await host.getByLabel(t.settings.perRound).check();
  await round(host, 1).getByLabel(t.settings.difficulty).selectOption('easy');
  await round(host, 1).getByLabel(t.settings.timer).selectOption('60');
  await round(host, 2).getByLabel(t.settings.difficulty).selectOption('professional');
  await openPicker(host, 2);
  await pickTitle(host, t.settings.startArticle, 'alf', 'Alfa');
  await pickTitle(host, t.settings.targetArticle, 'zet', 'Zeta');
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(round(host, 2)).toContainText('Alfa → Zeta');
  await expect(round(host, 2).getByLabel(t.settings.difficulty)).toHaveValue('professional');

  await expect(round(guest, 1).getByLabel(t.settings.difficulty)).toHaveValue('easy');
  await expect(round(guest, 1).getByLabel(t.settings.timer)).toHaveValue('60');
  await expect(round(guest, 1)).toContainText(t.settings.randomPair);
  await expect(round(guest, 2).getByLabel(t.settings.difficulty)).toHaveValue('professional');
  await expect(round(guest, 2).getByLabel(t.settings.timer)).toHaveValue('');
  await expect(round(guest, 2).getByLabel(t.settings.timer).locator('option:checked')).toHaveText(
    t.settings.timerDefault('5:00'),
  );
  await expect(round(guest, 2)).toContainText(t.settings.hostPair);
  await expect(settings(guest)).not.toContainText('Zeta');
  await expect(guest.getByLabel(t.settings.roundCount)).toBeDisabled();
  await expect(guest.getByLabel(t.settings.perRound)).toBeDisabled();
  await expect(round(guest, 1).getByLabel(t.settings.difficulty)).toBeDisabled();

  await host.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [host, guest])
    await expect(page.getByTestId('intro-difficulty')).toHaveText('Easy');
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
  await expect(host.getByTestId('timer')).toHaveText(/^(1:00|0:5\d)$/);
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await host.getByRole('button', { name: t.result.next }).click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId('intro-difficulty')).toHaveText('Professional');
    await expect(page.getByTestId('intro-start')).toHaveText('Alfa');
    await expect(page.getByTestId('intro-target')).toHaveText('Zeta');
  }
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
  await expect(host.getByTestId('target')).toHaveText('Zeta');
  await expect(host.getByRole('button', { name: t.play.back })).toHaveCount(0);
});

test('an invalid custom pair is rejected with a message', async ({ browser }) => {
  const [host] = await twoPlayersInLobby(browser);
  await host.getByLabel(t.settings.perRound).check();
  await openPicker(host, 1);

  await host.getByLabel(t.settings.startArticle).fill('Alfa');
  await host.getByLabel(t.settings.targetArticle).fill('alfa');
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(host.getByRole('alert')).toHaveText(t.settings.pairSame);

  await host.getByLabel(t.settings.targetArticle).fill('Xyzzy');
  await expect(host.getByRole('alert')).toHaveCount(0);
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(host.getByRole('alert')).toHaveText(t.settings.pairMissing);

  await host.getByRole('button', { name: t.settings.cancelPair }).click();
  await expect(round(host, 1)).toContainText(t.settings.randomPair);
  await expect(round(host, 1)).not.toContainText('→');
});

test('a redirect title is stored under the article it leads to', async ({ browser }) => {
  const [host] = await twoPlayersInLobby(browser);
  await host.getByLabel(t.settings.perRound).check();
  await openPicker(host, 1);
  await host.getByLabel(t.settings.startArticle).fill('Beta lama');
  await host.getByLabel(t.settings.targetArticle).fill('Zeta');
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(round(host, 1)).toContainText('Beta → Zeta');
});

test('host can change an unplayed round between rounds', async ({ browser }) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');

  await expect(settings(host).getByRole('radio', { name: t.modes.estafet })).toHaveCount(0);
  await expect(settings(guest)).toHaveCount(0);
  await settings(host).getByLabel(t.settings.difficulty).selectOption('hard');
  await expect(settings(host).getByLabel(t.settings.difficulty)).toHaveValue('hard');
  await host.getByRole('button', { name: t.result.next }).click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId('intro-difficulty')).toHaveText('Hard');
  }
});

test('round count offers 1 to 10 and the timer 19 values', async ({ browser }) => {
  const [host] = await twoPlayersInLobby(browser);
  const counts = await host.getByLabel(t.settings.roundCount).locator('option').allTextContents();
  expect(counts).toEqual(Array.from({ length: 10 }, (_, i) => String(i + 1)));
  const timer = settings(host).getByLabel(t.settings.timer);
  await expect(timer.locator('option')).toHaveCount(20);
  await expect(timer.locator('option:not([value=""])')).toHaveCount(19);
  await expect(timer.locator('option').first()).toHaveText(t.settings.timerDefault('3:00'));
  await expect(timer.locator('option').nth(1)).toHaveText('1:00');
  await expect(timer.locator('option').last()).toHaveText('10:00');
});

test('mode switches in the lobby and shows the turn length for Estafet only', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await expect(host.getByLabel(t.settings.turnSec)).toHaveCount(0);
  await settings(host).getByLabel(t.modes.estafet).check();
  await expect(host.getByLabel(t.settings.turnSec)).toHaveValue('20');
  await expect(settings(host).getByLabel(t.settings.timer).locator('option:checked')).toHaveText(
    t.settings.timerDefault('5:00'),
  );
  await host.getByLabel(t.settings.turnSec).selectOption('10');
  await expect(guest.getByLabel(t.settings.turnSec)).toHaveValue('10');
  await expect(guest.getByLabel(t.modes.estafet)).toBeChecked();
  await expect(guest.getByLabel(t.modes.estafet)).toBeDisabled();
});

test('a refused change leaves the server settings on screen with a notice', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.context().setOffline(true);
  await expect(host.getByTestId('connection-banner')).toBeVisible();
  await host.getByLabel(t.settings.roundCount).selectOption('7');
  await expect(host.getByRole('alert')).toHaveText(t.notice.offline);
  await expect(host.getByLabel(t.settings.roundCount)).toHaveValue('3');
  await host.context().setOffline(false);
  await expect(host.getByTestId('connection-banner')).toHaveCount(0);
  await host.getByLabel(t.settings.roundCount).selectOption('7');
  await expect(guest.getByLabel(t.settings.roundCount)).toHaveValue('7');
  await expect(host.getByLabel(t.settings.roundCount)).toHaveValue('7');
});

test('quick changes to different settings all take effect', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByLabel(t.settings.roundCount).selectOption('5');
  await host.getByLabel(t.settings.perRound).check();
  await round(host, 3).getByLabel(t.settings.difficulty).selectOption('hard');
  await round(host, 5).getByLabel(t.settings.timer).selectOption('90');
  await expect(round(guest, 3).getByLabel(t.settings.difficulty)).toHaveValue('hard');
  await expect(round(guest, 5).getByLabel(t.settings.timer)).toHaveValue('90');
  await expect(round(guest, 1).getByLabel(t.settings.difficulty)).toHaveValue('medium');
  await expect(guest.getByLabel(t.settings.roundCount)).toHaveValue('5');
});

test('title search works from the keyboard and ignores an answer that arrives late', async ({
  browser,
}) => {
  const [host] = await twoPlayersInLobby(browser);
  let lateAsked = false;
  await host.route('https://id.wikipedia.org/**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const query = params.get('pssearch');
    if (params.get('list') !== 'prefixsearch' || query === null) return route.fallback();
    const hits = (titles: string[]) => ({
      query: { prefixsearch: titles.map((title) => ({ ns: 0, title })) },
    });
    if (query === 'g') {
      lateAsked = true;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return route.fulfill({ headers: SEARCH_CORS, json: hits(['Gama']) });
    }
    if (query === 'd')
      return route.fulfill({ headers: SEARCH_CORS, json: hits(['Delta', 'Epsilon']) });
    return route.fallback();
  });
  await host.getByLabel(t.settings.perRound).check();
  await openPicker(host, 1);

  const start = host.getByLabel(t.settings.startArticle);
  await start.pressSequentially('d');
  await expect(start).toHaveAttribute('aria-expanded', 'true');
  await expect(suggestions(host)).toHaveText(['Delta', 'Epsilon']);
  await start.press('ArrowDown');
  await start.press('ArrowDown');
  await expect(host.getByRole('option', { name: 'Epsilon' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await start.press('Escape');
  await expect(suggestions(host)).toHaveCount(0);
  await expect(host.getByLabel(t.settings.startArticle)).toBeVisible();
  await start.press('ArrowDown');
  await start.press('ArrowUp');
  await expect(host.getByRole('option', { name: 'Epsilon' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await start.press('Enter');
  await expect(start).toHaveValue('Epsilon');
  await expect(suggestions(host)).toHaveCount(0);

  const target = host.getByLabel(t.settings.targetArticle);
  await target.pressSequentially('g');
  await expect.poll(() => lateAsked).toBe(true);
  await target.fill('zet');
  await expect(suggestions(host)).toHaveText(['Zeta']);
  await host.waitForTimeout(1800);
  await expect(suggestions(host)).toHaveText(['Zeta']);
});

test('the round list fits a 360 px screen with ten rounds', async ({ browser }) => {
  const [host] = await twoPlayersInLobby(browser);
  await host.setViewportSize({ width: 360, height: 740 });
  await host.getByLabel(t.settings.roundCount).selectOption('10');
  await host.getByLabel(t.settings.perRound).check();
  await expect(round(host, 10)).toBeVisible();
  const overflow = await host.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('Escape during the search delay cancels the search; boxes lock while the pair is checked', async ({
  browser,
}) => {
  const [host] = await twoPlayersInLobby(browser);
  let searches = 0;
  await host.route('https://id.wikipedia.org/**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('list') === 'prefixsearch') searches++;
    if (params.get('action') === 'parse' && params.get('page') === 'Gama')
      await new Promise((resolve) => setTimeout(resolve, 800));
    return route.fallback();
  });
  await host.getByLabel(t.settings.perRound).check();
  await openPicker(host, 1);

  const start = host.getByLabel(t.settings.startArticle);
  await start.pressSequentially('d');
  await start.press('Escape');
  await host.waitForTimeout(700);
  expect(searches).toBe(0);
  await expect(suggestions(host)).toHaveCount(0);
  await expect(start).toBeVisible();

  await start.fill('Alfa');
  await host.getByLabel(t.settings.targetArticle).fill('Gama');
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(start).toBeDisabled();
  await expect(host.getByLabel(t.settings.targetArticle)).toBeDisabled();
  await expect(round(host, 1)).toContainText('Alfa → Gama');
});
