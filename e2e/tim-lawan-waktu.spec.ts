import { pathBetween } from './fixtures/wiki';
import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { threeInLobby, twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

async function chooseMode(host: Page): Promise<void> {
  await host.getByLabel(t.modes['tim-lawan-waktu']).check();
  await expect(host.getByLabel(t.modes['tim-lawan-waktu'])).toBeChecked();
}

function boardRow(page: Page, name: string) {
  return page.getByTestId('board').getByRole('row').filter({ hasText: name });
}

async function startRound(pages: Page[]): Promise<{ start: string; target: string }> {
  await expect(pages[0]!.getByTestId('intro-start')).toBeVisible();
  const start = await pages[0]!.getByTestId('intro-start').innerText();
  const target = await pages[0]!.getByTestId('intro-target').innerText();
  for (const page of pages) await waitForPhase(page, 'playing');
  return { start, target };
}

test('a team of two completes three rounds together', async ({ browser }) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  await chooseMode(host);
  await host.getByRole('button', { name: t.lobby.start }).click();

  // Round 1: both arrive. Each sees the other's article, and the route once they arrived.
  const first = await startRound([host, guest]);
  const path = pathBetween(first.start, first.target);
  await articleLink(host, path[0]!).click();
  await expect(boardRow(guest, 'Rani').getByTestId('board-article')).toHaveText(path[0]!);
  await walkTo(host, first.target);
  await expect(host.getByTestId('arrived')).toBeVisible();
  await expect(
    boardRow(guest, 'Rani').getByTestId('board-article').getByRole('listitem'),
  ).toHaveText([first.start, ...path]);
  await expect(boardRow(host, 'Bimo').getByTestId('board-article')).toHaveText(first.start);
  await walkTo(guest, first.target);
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(guest.getByTestId('verdict')).toContainText(t.result.success);
  await expect(guest.getByTestId('verdict')).toContainText(/\d:\d\d/);
  await expect(guest.getByTestId('routes').getByRole('listitem').first()).toBeVisible();
  await expect(guest.getByTestId('standings')).toHaveCount(0);
  await host.getByRole('button', { name: t.result.next }).click();

  // Round 2: the host ends the round before the guest arrives.
  await startRound([host, guest]);
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(guest.getByTestId('verdict')).toContainText(t.result.failure);
  await expect(guest.getByTestId('time-left')).toHaveCount(0);
  await host.getByRole('button', { name: t.result.next }).click();

  // Round 3: both arrive again.
  const third = await startRound([host, guest]);
  await walkTo(host, third.target);
  await walkTo(guest, third.target);
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(host.getByTestId('verdict')).toContainText(t.result.success);
  await host.getByRole('button', { name: t.result.toFinal }).click();

  await waitForPhase(guest, 'final');
  await expect(guest.getByTestId('coop-result')).toContainText(t.final.coopResult(2, 3));
  await expect(guest.getByTestId('total-time-left')).toHaveText(/^\d+:\d\d$/);
  await expect(guest.getByTestId('rounds').getByRole('row')).toHaveCount(4);
  await expect(guest.getByTestId('rounds').getByRole('row').nth(2)).toContainText('–');
  await expect(guest.getByTestId('rounds').getByRole('row').nth(2)).not.toContainText('0:00');
  await expect(guest.getByTestId('standings')).toHaveCount(0);
});

test("the presenter's board shows each player's current article but no article body", async ({
  browser,
}) => {
  const {
    pages: [screen, a],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.setViewportSize({ width: 1280, height: 720 });
  await chooseMode(screen!);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await screen!.getByRole('button', { name: t.lobby.start }).click();
  await expect(screen!.getByTestId('intro-start')).toBeVisible();
  const start = await screen!.getByTestId('intro-start').innerText();
  const target = await screen!.getByTestId('presenter-target').innerText();
  await waitForPhase(a!, 'playing');
  const next = pathBetween(start, target)[0]!;
  await articleLink(a!, next).click();
  const row = screen!.getByTestId('presenter-board').getByRole('row').filter({ hasText: 'Rani' });
  await expect(row.getByTestId('board-article')).toHaveText(next);
  await expect(row.getByTestId('board-article')).toHaveAttribute('title', next);
  await expect(screen!.getByTestId('article-title')).toHaveCount(0);
  await expect(screen!.getByTestId('article')).toHaveCount(0);
});
