import { pathBetween } from './fixtures/wiki';
import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { threeInLobby, twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

// A shared turn of 10 seconds, plus up to 2 seconds the server gives to load the article.
const TURN_TIMEOUT_MS = 14_000;

const names = new WeakMap<Page, string>();

function nameOf(page: Page): string {
  const name = names.get(page);
  if (name === undefined) throw new Error('unknown page');
  return name;
}

function yourTurn(page: Page) {
  return page.getByText(t.relay.yourTurn, { exact: true });
}

async function chooseRelay(host: Page, turnSec: string): Promise<void> {
  await host.getByRole('radio', { name: t.modes.estafet }).check();
  await host.getByLabel(t.settings.turnSec).selectOption(turnSec);
  await expect(host.getByLabel(t.settings.turnSec)).toHaveValue(turnSec);
}

/** The pages ordered as [whose turn it is, everyone else]. */
async function byTurn(...pages: Page[]): Promise<[Page, ...Page[]]> {
  let holder: Page | undefined;
  await expect
    .poll(async () => {
      const seen = await Promise.all(pages.map((page) => yourTurn(page).isVisible()));
      holder = seen.filter(Boolean).length === 1 ? pages[seen.indexOf(true)] : undefined;
      return holder !== undefined;
    })
    .toBe(true);
  return [holder!, ...pages.filter((page) => page !== holder)];
}

/** The first link on the way from the shared article to the target. */
async function nextHop(page: Page): Promise<string> {
  const title = await page.getByTestId('article-title').innerText();
  const target = await page.getByTestId('target').innerText();
  return pathBetween(title, target)[0]!;
}

/** Waits through the intro until the start article is open; returns its title. */
async function startedRound(page: Page): Promise<string> {
  await expect(page.getByTestId('intro-start')).toBeVisible();
  const start = await page.getByTestId('intro-start').innerText();
  await waitForPhase(page, 'playing');
  await expect(page.getByTestId('article-title')).toHaveText(start);
  return start;
}

/** Whoever holds the turn follows the next link, until the team reaches the target. */
async function relayTo(...pages: Page[]): Promise<number> {
  let moves = 0;
  const target = await pages[0]!.getByTestId('target').innerText();
  let current = await pages[0]!.getByTestId('article-title').innerText();
  while (current !== target) {
    const [holder] = await byTurn(...pages);
    await expect(holder.getByTestId('article-title')).toHaveText(current);
    const next = pathBetween(current, target)[0]!;
    await articleLink(holder, next).click();
    moves += 1;
    if (next !== target)
      for (const page of pages) await expect(page.getByTestId('article-title')).toHaveText(next);
    current = next;
  }
  for (const page of pages) await waitForPhase(page, 'round-result');
  return moves;
}

test('a team of two relays through three rounds', async ({ browser }) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  names.set(host, 'Rani').set(guest, 'Bimo');
  await chooseRelay(host, '10');
  await host.getByRole('button', { name: t.lobby.start }).click();

  // Round 1: a suggestion from the other player, then turns until the target.
  await startedRound(host);
  await waitForPhase(guest, 'playing');
  const [holder, other] = await byTurn(host, guest);
  const opener = holder;
  await expect(other!.getByTestId('turn')).toContainText(nameOf(holder));
  await expect(other!.getByRole('button', { name: t.play.back })).toHaveCount(0);
  const next = await nextHop(holder);
  await articleLink(other!, next).click();
  await expect(other!.getByTestId('suggestions')).toContainText(t.relay.yourSuggestion);
  const marked = other!.getByTestId('article').locator('[data-mark]');
  await expect(marked).toHaveText(next);
  await expect(marked).toHaveAttribute('data-mark', t.relay.yourSuggestion);
  await expect(other!.getByTestId('steps')).toHaveText('0');
  for (const text of [next, nameOf(other!)])
    await expect(holder.getByTestId('suggestions')).toContainText(text);
  await holder.getByTestId('suggestions').getByRole('button', { name: next }).click();
  for (const page of [holder, other!]) {
    await expect(page.getByTestId('article-title')).toHaveText(next);
    await expect(page.getByTestId('steps')).toHaveText('1');
    await expect(page.getByTestId('suggestions')).toBeEmpty();
  }
  await expect(yourTurn(other!)).toBeVisible();
  await expect(other!.locator('[data-mark]')).toHaveCount(0);
  const firstSteps = 1 + (await relayTo(host, guest));
  for (const page of [host, guest]) {
    await expect(page.getByTestId('verdict')).toContainText(t.result.success);
    await expect(page.getByTestId('relay-steps')).toContainText(String(firstSteps));
    await expect(page.getByTestId('routes').getByRole('link')).toHaveCount(firstSteps + 1);
  }
  await host.getByRole('button', { name: t.result.next }).click();

  // Round 2: the other player opens; their turn runs out without a step, then the host ends it.
  await startedRound(host);
  await waitForPhase(guest, 'playing');
  const [secondOpener, waiting] = await byTurn(host, guest);
  expect(secondOpener).not.toBe(opener);
  await expect(yourTurn(waiting!)).toBeVisible({ timeout: TURN_TIMEOUT_MS });
  await expect(secondOpener.getByTestId('turn')).toContainText(nameOf(waiting!));
  for (const page of [host, guest]) await expect(page.getByTestId('steps')).toHaveText('0');
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(guest.getByTestId('verdict')).toContainText(t.result.failure);
  await host.getByRole('button', { name: t.result.next }).click();

  // Round 3: straight to the target, then the session result.
  await startedRound(host);
  await waitForPhase(guest, 'playing');
  const thirdSteps = await relayTo(host, guest);
  await host.getByRole('button', { name: t.result.toFinal }).click();
  await waitForPhase(guest, 'final');
  await expect(guest.getByTestId('coop-result')).toContainText(t.final.coopResult(2, 3));
  await expect(guest.getByTestId('total-steps')).toHaveText(String(firstSteps + thirdSteps));
  await expect(guest.getByTestId('rounds').getByRole('row')).toHaveCount(4);
  await expect(guest.getByTestId('standings')).toHaveCount(0);
});

test('the presenter shows the shared article, whose turn it is and the suggestions', async ({
  browser,
}) => {
  const {
    pages: [screen, a, b],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Kusumawardhani S']);
  names.set(a!, 'Rani').set(b!, 'Kusumawardhani S');
  await screen!.setViewportSize({ width: 1280, height: 720 });
  await chooseRelay(screen!, '30');
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await screen!.getByRole('button', { name: t.lobby.start }).click();
  const start = await startedRound(screen!);
  await waitForPhase(a!, 'playing');
  await waitForPhase(b!, 'playing');
  const [holder, other] = await byTurn(a!, b!);

  const turn = screen!.getByTestId('turn');
  await expect(turn).toContainText(nameOf(holder));
  await expect(turn.getByRole('timer')).toHaveText(/^\d+/);
  await expect(yourTurn(screen!)).toHaveCount(0);
  const next = await nextHop(holder);
  await articleLink(other!, next).click();
  for (const text of [next, nameOf(other!)])
    await expect(screen!.getByTestId('suggestions')).toContainText(text);
  await expect(screen!.getByTestId('suggestions').getByRole('button')).toHaveCount(0);

  // The big screen only shows: a link click there neither moves nor suggests.
  await articleLink(screen!, next).click();
  await expect(screen!.getByTestId('suggestions').getByRole('listitem')).toHaveCount(1);
  await expect(screen!.getByTestId('article-title')).toHaveText(start);
  await expect(screen!.getByRole('alert')).toHaveCount(0);
  await expect(screen!.getByRole('button', { name: t.play.back })).toHaveCount(0);

  for (const testId of ['presenter-target', 'presenter-timer', 'turn-seconds'])
    await expectAtLeast(screen!, testId, 56);
  // The holder, the turn order and the suggester: every name on the big screen.
  for (const testId of ['turn-name', 'presenter-name']) await expectAtLeast(screen!, testId, 28);
  await expect(screen!.getByTestId('presenter-name')).toHaveCount(3);
  await expect(screen!.getByRole('button', { name: t.play.endRound })).toBeInViewport();
  await expectNoSideScroll(screen!);
});

test('a click that lands after the turn ended is explained, not applied', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  names.set(host, 'Rani').set(guest, 'Bimo');
  await chooseRelay(host, '10');
  await host.getByRole('button', { name: t.lobby.start }).click();
  const start = await startedRound(host);
  await waitForPhase(guest, 'playing');
  const [holder, other] = await byTurn(host, guest);
  const next = await nextHop(holder);

  // Hold the next article on the holder's device until the turn has passed.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await holder.route('https://id.wikipedia.org/**', async (route) => {
    const page = new URL(route.request().url()).searchParams.get('page');
    if (page?.replace(/_/g, ' ') === next) await released;
    await route.fallback();
  });
  await articleLink(holder, next).click();
  await expect(yourTurn(other!)).toBeVisible({ timeout: TURN_TIMEOUT_MS });
  await expect(yourTurn(holder)).toHaveCount(0);
  release();

  await expect(holder.getByRole('alert')).toHaveText(t.relay.turnOver);
  for (const page of [holder, other!]) {
    await expect(page.getByTestId('steps')).toHaveText('0');
    await expect(page.getByTestId('article-title')).toHaveText(start);
  }
});
