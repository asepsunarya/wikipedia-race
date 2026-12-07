import type { Mode } from '@wiki-sprint/shared';
import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { ROUND_PAIR, inLobby, inRound, startRound } from './helpers/round';
import { expectNoSideScroll } from './helpers/screen';
import { expect, test } from './helpers/test';
import type { BrowserContext, Locator, Page } from './helpers/test';

const PHONE = { width: 360, height: 740 };

/** "m:ss" as a number of seconds. */
function seconds(clock: string): number {
  const [minutes, rest] = clock.split(':');
  return Number(minutes) * 60 + Number(rest);
}

async function onPhone(page: Page): Promise<void> {
  await page.setViewportSize(PHONE);
}

/** The pages ordered as [whose relay turn it is, the other]. */
async function byTurn(a: Page, b: Page): Promise<[Page, Page]> {
  const yours = (page: Page) => page.getByText(t.relay.yourTurn, { exact: true });
  let holder: Page | undefined;
  await expect
    .poll(async () => {
      const [first, second] = [await yours(a).isVisible(), await yours(b).isVisible()];
      holder = first === second ? undefined : first ? a : b;
      return holder !== undefined;
    })
    .toBe(true);
  return holder === a ? [a, b] : [b, a];
}

async function scrollToEnd(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}

async function expectPlayBarInView(page: Page): Promise<void> {
  for (const testId of ['target', 'timer', 'steps'])
    await expect(page.getByTestId(testId)).toBeInViewport({ ratio: 1 });
}

/** The bottom of the playing screen's sticky head, in viewport pixels. */
async function headBottom(page: Page): Promise<number> {
  const head = await box(page.locator('.play-sticky'));
  return head.y + head.height;
}

async function box(
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('the element is not shown');
  return found;
}

/** Scrolls the page so the element's top or bottom edge sits at `y` in the viewport. */
async function placeEdge(page: Page, locator: Locator, edge: 'top' | 'bottom', y: number) {
  const at = async () => {
    const found = await box(locator);
    return edge === 'top' ? found.y : found.y + found.height;
  };
  const by = (await at()) - y;
  await page.evaluate((dy) => window.scrollBy(0, dy), by);
  await expect.poll(at).toBeCloseTo(y, 0);
}

/** Moves keyboard focus to the element without scrolling the page. */
async function focusQuietly(locator: Locator): Promise<void> {
  await locator.evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
}

/** Shows the first article answer in the page, then refuses its move as if the room were gone. */
async function roomGoneOnNextMove(context: BrowserContext): Promise<void> {
  await context.routeWebSocket(/\/socket\.io\//, (page) => {
    const server = page.connectToServer();
    page.onMessage((message) => {
      const move = typeof message === 'string' ? /^42(\d+)\["move"/.exec(message) : null;
      if (move === null) {
        server.send(message);
        return;
      }
      page.send(`43${move[1]}[{"ok":false,"reason":"room-not-found"}]`);
    });
    server.onMessage((message) => page.send(message));
  });
}

test('reloading mid-round restores article, trail, steps and time', async ({ browser }) => {
  const [host, guest] = await inRound(browser, 'balapan');
  await guest.getByRole('link', { name: 'Beta', exact: true }).click();
  await guest.getByRole('link', { name: 'Delta' }).click();
  await expect(guest.getByTestId('article-title')).toHaveText('Delta');
  await guest.reload();
  await expect(guest.getByTestId('article-title')).toHaveText('Delta');
  await expect(guest.getByTestId('steps')).toHaveText('2');
  await expect(guest.getByTestId('trail')).toHaveText(/Alfa.*Beta.*Delta/);
  expect(
    Math.abs(
      seconds(await guest.getByTestId('timer').innerText()) -
        seconds(await host.getByTestId('timer').innerText()),
    ),
  ).toBeLessThanOrEqual(2);
  await expect(host.getByTestId('board')).toContainText('Bimo');
});

test('reloading restores the shared article in Estafet and team views in the team modes', async ({
  browser,
}) => {
  test.slow();
  const [host, guest] = await inRound(browser, 'estafet');
  const [holder, other] = await byTurn(host, guest);
  await articleLink(holder, 'Beta').click();
  for (const page of [holder, other]) {
    await expect(page.getByTestId('article-title')).toHaveText('Beta');
    await page.reload();
  }
  for (const page of [holder, other]) {
    await expect(page.getByTestId('article-title')).toHaveText('Beta');
    await expect(page.getByTestId('steps')).toHaveText('1');
    await expect(page.getByTestId('trail')).toHaveText(/Alfa.*Beta/);
    await expect(page.getByTestId('turn')).toBeVisible();
  }
  await host.context().close();
  await guest.context().close();

  for (const mode of ['tim-lawan-waktu', 'tim-lawan-tim'] satisfies Mode[]) {
    const [teamHost, teamGuest] = await inRound(browser, mode);
    await articleLink(teamGuest, 'Beta').click();
    await expect(teamGuest.getByTestId('article-title')).toHaveText('Beta');
    await teamGuest.reload();
    await expect(teamGuest.getByTestId('article-title')).toHaveText('Beta');
    await expect(teamGuest.getByTestId('steps')).toHaveText('1');
    await expect(teamGuest.getByTestId('trail')).toHaveText(/Alfa.*Beta/);
    // The team board is back too: everyone's steps, and the player's own open article.
    const board = teamGuest.getByTestId('board');
    await expect(board).toContainText('Rani');
    await expect(board.getByRole('row').filter({ hasText: 'Bimo' })).toContainText('Beta');
    if (mode === 'tim-lawan-tim') await expect(board).toContainText(t.teams.names.a);
    await expect(
      teamHost
        .getByTestId('board')
        .getByRole('row')
        .filter({ hasText: 'Bimo' })
        .getByTestId('board-steps'),
    ).toHaveText('1');
    await teamHost.context().close();
    await teamGuest.context().close();
  }
});

test.describe('360 px phone', () => {
  test('home, lobby, play and results fit without sideways scrolling', async ({ browser }) => {
    const [host, guest] = await inLobby(browser, 'balapan', {
      rounds: 1,
      prepare: async (page) => {
        await onPhone(page);
        await page.goto('./');
        await expect(page.getByLabel(t.home.nameLabel)).toBeVisible();
        await expectNoSideScroll(page);
      },
    });
    for (const page of [host, guest]) await expectNoSideScroll(page);
    await startRound(host, guest);

    // The wide table, the article's first, scrolls inside its own box, never the page.
    const table = guest.getByTestId('article').locator('.wiki-scroll > table').first();
    await table.scrollIntoViewIfNeeded();
    await scrollToEnd(guest);
    await expectNoSideScroll(guest);
    const scroller = table.locator('xpath=..');
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expectPlayBarInView(guest);
    await articleLink(guest, 'Beta').click();
    await expect(guest.getByTestId('article-title')).toHaveText('Beta');
    await expect(guest.getByTestId('steps')).toHaveText('1');
    await guest.getByRole('button', { name: t.play.back }).click();
    await expect(guest.getByTestId('article-title')).toHaveText('Alfa');
    await scrollToEnd(guest);

    // On a phone the board, with the host's end button, is a bar that opens.
    await host.getByTestId('board').getByRole('button', { expanded: false }).click();
    await host.getByRole('button', { name: t.play.endRound }).click();
    for (const page of [host, guest]) {
      await waitForPhase(page, 'round-result');
      await expectNoSideScroll(page);
    }
    // The result opens at its top, not where the article was scrolled to.
    await expect(guest.getByRole('heading', { name: t.result.heading(1) })).toBeInViewport();
    await host.getByRole('button', { name: t.result.toFinal }).click();
    for (const page of [host, guest]) {
      await waitForPhase(page, 'final');
      await expectNoSideScroll(page);
    }
  });

  test('Estafet keeps the head in view and the dock clear of the article end', async ({
    browser,
  }) => {
    const [host, guest] = await inRound(browser, 'estafet', { prepare: onPhone });
    const [holder, other] = await byTurn(host, guest);
    for (const page of [holder, other]) {
      await scrollToEnd(page);
      await expectNoSideScroll(page);
      await expectPlayBarInView(page);
      const end = await page.getByText(t.attribution).boundingBox();
      const dock = await page.locator('.relay-aside').boundingBox();
      expect(end).not.toBeNull();
      expect(dock).not.toBeNull();
      expect(end!.y + end!.height).toBeLessThanOrEqual(dock!.y);
      expect(dock!.height).toBeLessThanOrEqual(PHONE.height * 0.4 + 1);
    }
    await articleLink(holder, 'Beta').click();
    for (const page of [holder, other])
      await expect(page.getByTestId('article-title')).toHaveText('Beta');
  });

  test('a link reached from the keyboard is never hidden under the playing head or the board bar', async ({
    browser,
  }) => {
    const [, guest] = await inRound(browser, 'balapan', { prepare: onPhone });
    const link = articleLink(guest, 'Beta lama');
    const before = articleLink(guest, 'ke bawah');
    const toggle = guest.getByTestId('board').getByRole('button', { expanded: false });

    // Half under the sticky head, then reached with Shift+Tab from the wide table's scroll box.
    await placeEdge(guest, link, 'top', (await headBottom(guest)) - 8);
    await focusQuietly(guest.locator('.wiki-scroll').filter({ has: guest.locator('table') }));
    await guest.keyboard.press('Shift+Tab');
    await expect(link).toBeFocused();
    expect((await box(link)).y).toBeGreaterThanOrEqual(await headBottom(guest));

    // Half under the board bar, then reached with Tab from the link before it.
    await guest.setViewportSize({ width: PHONE.width, height: 420 });
    const barTop = async () => (await box(toggle)).y;
    await placeEdge(guest, link, 'bottom', (await barTop()) + 8);
    await focusQuietly(before);
    await guest.keyboard.press('Tab');
    await expect(link).toBeFocused();
    const shown = await box(link);
    expect(shown.y + shown.height).toBeLessThanOrEqual(await barTop());
    expect(shown.y).toBeGreaterThanOrEqual(await headBottom(guest));
  });
});

test('a second tab with the same player takes over, and the first says so', async ({ browser }) => {
  const [, guest] = await inRound(browser, 'balapan');
  await expect(guest.getByTestId('connection-banner')).toHaveCount(0);
  const code = new URL(guest.url()).searchParams.get('room');
  const credentials = await guest.evaluate(
    (room) => localStorage.getItem(`wiki-sprint:room:${room}`),
    code,
  );
  expect(credentials).not.toBeNull();
  const second = await guest.context().newPage();
  await second.goto(guest.url());
  await expect(second.getByTestId('article-title')).toHaveText('Alfa');
  await expect(guest.getByRole('heading', { name: t.replaced.title })).toBeVisible();
  await expect(guest.getByText(t.replaced.body)).toBeVisible();

  await guest.getByRole('button', { name: t.replaced.takeOver }).click();
  await expect(guest.getByTestId('article-title')).toHaveText('Alfa');
  await expect(second.getByRole('heading', { name: t.replaced.title })).toBeVisible();
});

test('a player who closes the tab and opens the invite again keeps their seat and points', async ({
  browser,
}) => {
  const [host, guest] = await inRound(browser, 'balapan');
  const invite = guest.url();
  expect(new URL(invite).searchParams.get('room')).toMatch(/^[A-Z2-9]{4}$/);
  await walkTo(guest, ROUND_PAIR.target);
  await host.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(host, 'round-result');
  const bimoPoints = host
    .getByTestId('standings')
    .getByRole('row')
    .filter({ hasText: 'Bimo' })
    .getByTestId('points');
  const points = await bimoPoints.innerText();
  expect(Number(points)).toBeGreaterThan(0);

  const context = guest.context();
  await guest.close();
  const again = await context.newPage();
  await again.goto(invite);
  await waitForPhase(again, 'round-result');
  await expect(again.getByTestId('next-player')).toContainText('Bimo');
  await expect(host.getByTestId('next-player')).toHaveCount(2);
  await expect(host.getByTestId('next-player').filter({ hasText: 'Bimo' })).toHaveCount(1);
  await expect(host.getByTestId('standings').getByRole('row')).toHaveCount(3);
  await expect(bimoPoints).toHaveText(points);
});

test('when the room disappears mid-game the player is told and sent home', async ({ browser }) => {
  const [, guest] = await inRound(browser, 'balapan');
  await roomGoneOnNextMove(guest.context());
  await guest.reload();
  await expect(guest.getByTestId('article-title')).toHaveText('Alfa');
  await articleLink(guest, 'Beta').click();
  await expect(guest.getByRole('alert')).toHaveText(t.notice.roomNotFound);
  await expect(guest.getByLabel(t.home.nameLabel)).toBeVisible();
  await expect(guest.getByRole('button', { name: t.home.create })).toBeVisible();
  expect(
    await guest.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('wiki-sprint:room:')),
    ),
  ).toEqual([]);
});

test('links work from the keyboard', async ({ browser }) => {
  const [, guest] = await inRound(browser, 'balapan');
  const beta = articleLink(guest, 'Beta');
  for (let presses = 0; presses < 30; presses++) {
    if (await beta.evaluate((el) => el === document.activeElement)) break;
    await guest.keyboard.press('Tab');
  }
  await expect(beta).toBeFocused();
  expect(await beta.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
  await guest.keyboard.press('Enter');
  await expect(guest.getByTestId('article-title')).toHaveText('Beta');
  await expect(guest.getByTestId('steps')).toHaveText('1');
});

test('focus is plain to see on route links and the board toggle; an arrival is not colour only', async ({
  browser,
}) => {
  const [host, guest] = await inRound(browser, 'balapan', { prepare: onPhone });
  await walkTo(guest, ROUND_PAIR.target);
  const toggle = host.getByRole('button', { name: new RegExp(t.board.show) });
  const arrival = toggle.getByTestId('summary-arrived');
  await expect(arrival).toContainText('Bimo');
  await expect(arrival.locator('svg')).toHaveCount(1);
  await expect(arrival).toContainText(t.board.arrived);

  const ink = 'rgb(74, 58, 36)';
  const signal = 'rgb(246, 215, 74)';
  await host.keyboard.press('Shift');
  await toggle.focus();
  expect(await toggle.evaluate((el) => getComputedStyle(el).outlineColor)).toBe(ink);
  expect(await toggle.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(signal);

  await toggle.click();
  await host.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(host, 'round-result');
  const link = host.getByTestId('routes').getByRole('link').first();
  await host.keyboard.press('Shift');
  await link.focus();
  expect(await link.evaluate((el) => getComputedStyle(el).outlineColor)).toBe(ink);
  expect(await link.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(signal);
});
