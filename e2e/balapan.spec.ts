import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { ROUND_PAIR, inRound } from './helpers/round';
import { expectNoSideScroll } from './helpers/screen';
import {
  createRoom,
  joinRoom,
  newPlayerPage,
  threeInLobby,
  twoPlayersInLobby,
} from './helpers/session';
import { expect, newMockedContext, test } from './helpers/test';
import type { BrowserContext, Page } from './helpers/test';

async function startRound(host: Page, guest: Page): Promise<void> {
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
}

/**
 * Passes the game socket through, but swallows the server's answer to the
 * first move, as if the connection dropped just after the server applied it.
 */
async function loseFirstMoveAnswer(context: BrowserContext): Promise<void> {
  let ackId: string | null = null;
  let lost = false;
  await context.routeWebSocket(/\/socket\.io\//, (page) => {
    const server = page.connectToServer();
    page.onMessage((message) => {
      const move = typeof message === 'string' ? /^42(\d+)\["move"/.exec(message) : null;
      if (move !== null && !lost) ackId = move[1]!;
      server.send(message);
    });
    server.onMessage((message) => {
      if (ackId !== null && typeof message === 'string' && message.startsWith(`43${ackId}[`)) {
        ackId = null;
        lost = true;
        return;
      }
      page.send(message);
    });
  });
}

function boardRow(page: Page, name: string) {
  return page.getByTestId('board').getByRole('row').filter({ hasText: name });
}

test('two players finish the default three-round Balapan session', async ({ browser }) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (let round = 1; round <= 3; round++) {
    for (const page of [host, guest]) {
      await expect(page.getByTestId('intro-start')).toBeVisible();
      await expect(page.getByTestId('intro-target')).toBeVisible();
      await expect(page.getByTestId('intro-difficulty')).toHaveText('Medium');
    }
    const target = await host.getByTestId('intro-target').innerText();
    await waitForPhase(host, 'playing');
    await expect(host.getByTestId('target')).toHaveText(target);
    await expect(host.getByTestId('timer')).toHaveText(/^[23]:\d\d$/);
    await walkTo(host, target);
    await expect(host.getByTestId('arrived')).toBeVisible();
    await expect(guest.getByTestId('board')).toContainText('Rani');
    await walkTo(guest, target);
    for (const page of [host, guest]) await waitForPhase(page, 'round-result');
    await expect(guest.getByTestId('routes').getByRole('link').first()).toHaveAttribute(
      'href',
      /^https:\/\/id\.wikipedia\.org\/wiki\//,
    );
    await expect(guest.getByText(t.attribution)).toBeVisible();
    await host.getByRole('button', { name: round < 3 ? t.result.next : t.result.toFinal }).click();
  }
  await waitForPhase(guest, 'final');
  await expect(guest.getByTestId('standings').getByRole('row').nth(1)).toContainText('Rani');
  await host.getByRole('button', { name: t.final.again }).click();
  await waitForPhase(guest, 'lobby');
});

test('only article links can be followed; in-page links and blocked links cost nothing', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await startRound(host, guest);
  const title = host.getByTestId('article-title');
  const steps = host.getByTestId('steps');
  await expect(title).toHaveText('Alfa');
  for (const name of ['Omega', 'Situs luar', 'Kategori:Huruf', 'Epsilon'])
    await expect(host.getByRole('link', { name })).toHaveCount(0);
  await expect(host.getByTestId('article')).toContainText('belum punya artikel: Omega.');
  expect(await host.evaluate(() => (window as { __xss?: unknown }).__xss)).toBeUndefined();

  await articleLink(host, 'ke bawah').click();
  await expect(host.getByRole('heading', { name: 'Sejarah' })).toBeInViewport();
  await expect(steps).toHaveText('0');

  await articleLink(host, 'Beta lama').click();
  await expect(title).toHaveText('Beta');
  await expect(steps).toHaveText('1');
  await expect(host.getByTestId('breadcrumb')).toHaveText(/Alfa.*Beta/);

  await host.getByRole('button', { name: t.play.back }).click();
  await expect(title).toHaveText('Alfa');
  await expect(steps).toHaveText('2');
  await expect(host.getByTestId('breadcrumb')).toHaveText('Alfa');
  await expect(host.getByRole('button', { name: t.play.back })).toHaveCount(0);
});

test("the board shows opponents' steps but never their article", async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await startRound(host, guest);
  await articleLink(guest, 'Beta').click();
  await expect(guest.getByTestId('article-title')).toHaveText('Beta');
  await expect(boardRow(host, 'Bimo').getByTestId('board-steps')).toHaveText('1');
  await expect(host.getByTestId('board')).not.toContainText('Beta');
});

test('a player who has arrived sees where the others are; one still racing does not', async ({
  browser,
}) => {
  const {
    pages: [rani, bimo, citra],
  } = await threeInLobby(browser, ['Rani', 'Bimo', 'Citra']);
  await rani!.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani!, bimo!, citra!]) await waitForPhase(page, 'playing');
  await walkTo(rani!, await rani!.getByTestId('target').innerText());
  await expect(rani!.getByTestId('arrived')).toContainText(t.play.watchOthersHint);
  const bimoOnRani = boardRow(rani!, 'Bimo').getByTestId('board-article');
  await expect(bimoOnRani).toHaveText(`${t.board.currentlyAt} Alfa`);
  // Beta and Alfa are never a Medium target in the e2e pool, so the round keeps going.
  await articleLink(bimo!, 'Beta').click();
  await expect(bimo!.getByTestId('article-title')).toHaveText('Beta');
  await expect(bimoOnRani).toHaveText(`${t.board.currentlyAt} Beta`);
  await expect(bimoOnRani).toHaveAttribute('title', 'Beta');
  await expect(boardRow(rani!, 'Citra').getByTestId('board-article')).toHaveText(
    `${t.board.currentlyAt} Alfa`,
  );
  await articleLink(bimo!, 'Alfa').click();
  await expect(bimoOnRani).toHaveText(`${t.board.currentlyAt} Alfa`);

  await expect(boardRow(citra!, 'Bimo').getByTestId('board-steps')).toHaveText('2');
  await expect(citra!.getByTestId('board').getByTestId('board-article')).toHaveCount(0);
  await expect(citra!.getByTestId('board')).not.toContainText(t.board.currentlyAt);
});

test('a double click on a link counts one step', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await startRound(host, guest);
  // Beta and Alfa are never a Medium target in the e2e pool, so the round keeps going.
  await articleLink(host, 'Beta').dblclick();
  await expect(host.getByTestId('article-title')).toHaveText('Beta');
  await expect(boardRow(guest, 'Rani').getByTestId('board-steps')).toHaveText('1');
  await articleLink(host, 'Alfa').click();
  await expect(host.getByTestId('article-title')).toHaveText('Alfa');
  await expect(host.getByTestId('steps')).toHaveText('2');
  await expect(host.getByTestId('breadcrumb')).toHaveText(/^Alfa.*Beta.*Alfa$/);
});

test('a move whose answer is lost counts once and the article follows the server', async ({
  browser,
}) => {
  test.slow();
  const context = await newMockedContext(browser);
  await loseFirstMoveAnswer(context);
  const host = await context.newPage();
  const guest = await newPlayerPage(browser);
  const { inviteUrl } = await createRoom(host, 'Rani');
  await joinRoom(guest, inviteUrl, 'Bimo');
  await startRound(host, guest);
  await articleLink(host, 'Gama').click();
  await expect(boardRow(guest, 'Rani').getByTestId('board-steps')).toHaveText('1');
  // The client gives up on the answer after 8 s, then shows what the server has.
  await expect(host.getByTestId('article-title')).toHaveText('Gama', { timeout: 15_000 });
  await expect(host.getByRole('alert')).toHaveCount(0);
  await expect(host.getByTestId('steps')).toHaveText('1');
  await expect(host.getByTestId('breadcrumb')).toHaveText(/^Alfa.*Gama$/);
  await expect(boardRow(guest, 'Rani').getByTestId('board-steps')).toHaveText('1');
});

test('a failed article load shows Coba lagi and costs no step', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser, { failOnce: ['Gama'] });
  await startRound(host, guest);
  await articleLink(host, 'Gama').click();
  await expect(host.getByRole('alert')).toBeVisible();
  await expect(host.getByTestId('article-title')).toHaveText('Alfa');
  await expect(host.getByTestId('steps')).toHaveText('0');
  await host.getByRole('button', { name: t.article.retry }).click();
  await expect(host.getByTestId('article-title')).toHaveText('Gama');
  await expect(host.getByTestId('steps')).toHaveText('1');
  await expect(host.getByRole('alert')).toHaveCount(0);
});

test('host can end a round early and end the session after any round', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await startRound(host, guest);
  await expect(guest.getByRole('button', { name: t.play.endRound })).toHaveCount(0);
  await walkTo(host, await host.getByTestId('target').innerText());
  await expect(host.getByTestId('arrived')).toBeVisible();
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(guest.getByRole('button', { name: t.result.finish })).toHaveCount(0);
  await host.getByRole('button', { name: t.result.finish }).click();
  await host.getByRole('button', { name: t.result.finishConfirm }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'final');
  const rows = guest.getByTestId('standings').getByRole('row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Rani');
  // The only arrival, in the first seconds of a 3-minute round: 500 for the steps and nearly 500
  // for the time, not doubled because the session ended before its last round.
  const points = Number(await rows.nth(1).getByTestId('points').innerText());
  expect(points % 10).toBe(0);
  expect(points).toBeGreaterThanOrEqual(900);
  expect(points).toBeLessThanOrEqual(1000);
  await expect(rows.nth(2).getByTestId('points')).toHaveText('0');
});

test('Akhiri sesi asks once in place before it ends the session', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await startRound(host, guest);
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await host.getByRole('button', { name: t.result.finish }).click();
  await expect(host.getByText(t.result.finishQuestion)).toBeVisible();
  await expect(host.getByRole('button', { name: t.result.finish })).toHaveCount(0);
  await expect(host.getByRole('button', { name: t.result.finishCancel })).toBeFocused();
  await host.getByRole('button', { name: t.result.finishCancel }).click();
  await expect(host.getByRole('button', { name: t.result.finish })).toBeVisible();
  await expect(host.locator('main[data-phase="round-result"]')).toBeVisible();
  await host.getByRole('button', { name: t.result.finish }).click();
  await host.getByRole('button', { name: t.result.finishConfirm }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'final');
});

test('attribution is visible while reading an article', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await startRound(host, guest);
  await expect(host.getByTestId('article-title')).toHaveText('Alfa');
  await expect(host.getByText(t.attribution)).toBeVisible();
});

test('a player takes the hint, follows the marked link, and pays for it in the round score', async ({
  browser,
}) => {
  const [host, guest] = await inRound(browser, 'balapan', {
    rounds: 2,
    prepare: (page) => page.setViewportSize({ width: 390, height: 844 }),
  });
  const hint = guest.getByTestId('hint-button');
  await expect(hint).toHaveText(t.hint.button);
  await hint.click();
  await expect(guest.getByTestId('hint-confirm')).toContainText(t.hint.confirm(150));
  await expectNoSideScroll(guest);
  await guest.getByRole('button', { name: t.hint.yes }).click();

  // Alfa links to Beta and Gama; only Gama links on to Zeta.
  await expect(guest.getByTestId('hint-line')).toHaveText(t.hint.found('Gama'));
  const marked = guest.locator('[data-hint]');
  await expect(marked).toHaveCount(1);
  await expect(marked).toHaveText('Gama');
  await expect(marked).toBeInViewport();
  await expect(hint).toHaveText(t.hint.used);
  await expect(hint).toBeDisabled();
  await expectNoSideScroll(guest);

  // The others learn that the hint was taken, never which link it was.
  await host.getByRole('button', { name: t.board.show }).click();
  await expect(boardRow(host, 'Bimo').getByTestId('hint-tag')).toHaveText(t.hint.tag);
  await expect(boardRow(host, 'Rani').getByTestId('hint-tag')).toHaveCount(0);
  await expect(host.locator('[data-hint]')).toHaveCount(0);
  await expect(host.getByTestId('hint-line')).toHaveCount(0);

  await marked.click();
  await expect(guest.getByTestId('article-title')).toHaveText('Gama');
  await expect(guest.locator('[data-hint]')).toHaveCount(0);
  await expect(guest.getByTestId('hint-line')).toHaveCount(0);
  await expect(hint).toBeDisabled();
  await articleLink(guest, ROUND_PAIR.target).click();
  await expect(guest.getByTestId('arrived')).toBeVisible();
  await walkTo(host, ROUND_PAIR.target);

  for (const page of [host, guest]) {
    await waitForPhase(page, 'round-result');
    const scores = page.getByTestId('round-scores');
    const row = (name: string) => scores.locator('tbody').filter({ hasText: name });
    await expect(row('Bimo').getByTestId('hint-tag')).toHaveText(t.hint.tag);
    await expect(row('Rani').getByTestId('hint-tag')).toHaveCount(0);
    await expect(row('Bimo').getByTestId('score-time')).toHaveText(/^\d:\d\d$/);

    // Both took two steps, so each has the full 500 for steps; Bimo alone pays for the hint.
    const parts = async (name: string): Promise<string[]> =>
      row(name).getByTestId('score-parts').locator('span').allInnerTexts();
    const rani = await parts('Rani');
    const bimo = await parts('Bimo');
    expect(rani).toHaveLength(2);
    expect(bimo).toEqual([t.result.parts.steps(500), bimo[1], t.result.parts.hint(150)]);
    expect(rani[0]).toBe(t.result.parts.steps(500));
    const number = (text: string | undefined): number => Number(/\d+/.exec(text ?? '')?.[0]);
    const total = { Rani: 500 + number(rani[1]), Bimo: 500 + number(bimo[1]) - 150 };
    for (const name of ['Rani', 'Bimo'] as const) {
      expect(number(name === 'Rani' ? rani[1] : bimo[1])).toBeGreaterThan(400);
      await expect(row(name).getByTestId('round-points')).toHaveText(String(total[name]));
      await expect(
        page
          .getByTestId('standings')
          .getByRole('row')
          .filter({ hasText: name })
          .getByTestId('points'),
      ).toHaveText(String(total[name]));
    }
    // The hint costs more than a few seconds of the clock: Rani leads.
    await expect(scores.getByTestId('score-row').first()).toContainText('Rani');
    await expectNoSideScroll(page);
  }
});

test('the hint looks a step further when the target is three articles away', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  // No link of Alfa leads to Epsilon in two steps. Beta and Gama both link to Delta, which
  // links there; only Gama links to Zeta, which does too, and the rarer bridge is tried first.
  await host.getByLabel(t.settings.perRound).check();
  const first = host.getByTestId('round-1');
  await first.getByRole('button', { name: t.settings.choosePair }).click();
  await host.getByLabel(t.settings.startArticle).fill('Alfa');
  await host.getByLabel(t.settings.targetArticle).fill('Epsilon');
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(first).toContainText('Alfa → Epsilon');
  await startRound(host, guest);
  await expect(guest.getByTestId('article-title')).toHaveText('Alfa');

  const asked: string[] = [];
  guest.on('request', (request) => {
    const prop = new URL(request.url()).searchParams.get('prop');
    if (request.method() === 'GET' && prop !== null && prop.startsWith('link')) asked.push(prop);
  });
  await guest.getByTestId('hint-button').click();
  await guest.getByRole('button', { name: t.hint.yes }).click();
  await expect(guest.getByTestId('hint-line')).toHaveText(t.hint.found('Gama'));
  expect(asked).toEqual(['links', 'linkshere', 'links']);
  const marked = guest.locator('[data-hint]');
  await expect(marked).toHaveText('Gama');
  await expect(guest.getByTestId('hint-button')).toHaveText(t.hint.used);

  // The hinted link is the first step of a way that can be walked to the end.
  await marked.click();
  await expect(guest.getByTestId('article-title')).toHaveText('Gama');
  await articleLink(guest, 'Zeta').click();
  await articleLink(guest, 'Epsilon').click();
  await expect(guest.getByTestId('arrived')).toBeVisible();
});
