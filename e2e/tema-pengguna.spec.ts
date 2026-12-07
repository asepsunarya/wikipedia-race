import { t } from '../packages/client/src/text/id';
import { removeTheme, seedTheme, seedUser, signInAs } from './helpers/database';
import { waitForPhase } from './helpers/play';
import { expectNoSideScroll } from './helpers/screen';
import { createRoom, joinRoom, newPlayerPage, twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import {
  chooseBuiltInTheme,
  openThemeDialog,
  searchUserThemes,
  themeCard,
  themeCards,
  themeDialog,
} from './helpers/theme';
import type { Page } from './helpers/test';

/** Every article of the mock Wikipedia: the least a theme may hold. */
const ARTICLES = ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Omikron', 'Sigma'];

const unique = (name: string): string => `${name} ${Math.random().toString(36).slice(2, 8)}`;

function settings(page: Page) {
  return page.getByTestId('settings');
}

async function introPair(page: Page): Promise<{ start: string; target: string }> {
  await expect(page.getByTestId('intro-target')).toBeVisible();
  return {
    start: await page.getByTestId('intro-start').innerText(),
    target: await page.getByTestId('intro-target').innerText(),
  };
}

async function addArticle(page: Page, title: string): Promise<void> {
  await page.getByLabel(t.themes.addLabel).fill(title);
  await page.getByRole('button', { name: t.themes.add, exact: true }).click();
}

/** Opens the theme dialog on the themes people made and searches for one by name. */
async function findTheme(host: Page, name: string): Promise<void> {
  await searchUserThemes(host, name);
  await expect(themeCards(host)).toHaveCount(1);
}

test('a signed-in user makes a theme in the editor and hosts a round drawn from it', async ({
  browser,
  baseURL,
}) => {
  test.slow();
  const host = await newPlayerPage(browser);
  await host.setViewportSize({ width: 390, height: 844 });
  await signInAs(host.context(), seedUser('Sari Dewi'), baseURL!);
  const name = unique('Huruf Yunani');

  await host.goto('./');
  await expect(host.getByTestId('account')).toContainText('Sari Dewi');
  await host.getByRole('button', { name: t.account.myThemes }).click();
  await expect(host.getByTestId('my-themes')).toContainText(t.themes.empty);
  await host.getByRole('button', { name: t.themes.create }).click();
  await expect(host.getByTestId('article-counter')).toHaveText(t.themes.counter(0));

  await host.getByRole('button', { name: t.themes.save }).click();
  await expect(host.getByTestId('theme-problem')).toHaveText(t.themes.problems['name-length']);
  await host.getByLabel(t.themes.name).fill(name);
  await host.getByLabel(t.themes.description).fill('Huruf dari Alfa sampai Sigma.');
  await expect(host.getByRole('radio', { name: t.themes.icons.buku })).toBeChecked();
  await host.getByRole('radio', { name: t.themes.icons.bintang }).check({ force: true });

  // A suggestion can be picked from the list; a redirect is kept under the article's own name.
  await host.getByLabel(t.themes.addLabel).pressSequentially('omi');
  await host.getByRole('option', { name: 'Omikron' }).click();
  await host.getByRole('button', { name: t.themes.add, exact: true }).click();
  await addArticle(host, 'Beta lama');
  await expect(host.getByTestId('article-list').locator('li > span')).toHaveText([
    'Omikron',
    'Beta',
  ]);
  await addArticle(host, 'beta');
  await expect(host.getByTestId('article-adder').getByRole('alert')).toHaveText(
    t.themes.addDuplicate,
  );
  await addArticle(host, 'Xyzzy');
  await expect(host.getByTestId('article-adder').getByRole('alert')).toHaveText(
    t.themes.addMissing,
  );
  await host.getByLabel(t.themes.addLabel).fill('');
  await host.getByRole('button', { name: t.themes.save }).click();
  await expect(host.getByTestId('theme-problem')).toHaveText(t.themes.problems['articles-count']);
  await expectNoSideScroll(host);

  for (const title of ARTICLES.filter((article) => !['Omikron', 'Beta'].includes(article)))
    await addArticle(host, title);
  await expect(host.getByTestId('article-counter')).toHaveText(t.themes.counter(8));
  await host.getByRole('button', { name: t.themes.save }).click();
  await expect(host.getByTestId('my-theme')).toContainText([name]);
  await expect(host.getByTestId('my-theme')).toContainText(t.themes.articleCount(8));
  await expect(host.getByTestId('my-theme').locator('.theme-tile')).toHaveAttribute(
    'data-icon',
    'bintang',
  );
  await expectNoSideScroll(host);

  await host.getByRole('button', { name: t.themes.back }).click();
  const { inviteUrl } = await createRoom(host, 'Sari');
  const guest = await newPlayerPage(browser);
  await joinRoom(guest, inviteUrl, 'Bimo');

  await findTheme(host, name);
  await host.getByLabel(t.settings.themeMineOnly).check();
  await expect(themeCard(host, name)).toContainText(t.themes.byOwner(8, 'Sari'));
  await expect(themeCard(host, name).locator('.theme-tile')).toHaveAttribute(
    'data-icon',
    'bintang',
  );
  await expectNoSideScroll(host);
  await themeCard(host, name).click();
  await expect(themeDialog(host)).toHaveCount(0);
  await expect(host.getByTestId('theme-current-name')).toHaveText(name);
  await expect(host.getByTestId('theme-current').locator('.theme-tile')).toHaveAttribute(
    'data-icon',
    'bintang',
  );
  await expect(host.getByTestId('theme-hint')).toHaveText(t.settings.themeUserHint);
  await expect(guest.getByTestId('summary-theme')).toHaveText(name);

  await host.getByRole('button', { name: t.lobby.start }).click();
  const pair = await introPair(host);
  expect(await introPair(guest)).toEqual(pair);
  expect(ARTICLES).toContain(pair.start);
  expect(ARTICLES).toContain(pair.target);
  expect(pair.start).not.toBe(pair.target);
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
});

test('a host who is not signed in finds a theme someone made, plays it, and is told when it is gone', async ({
  browser,
}) => {
  test.slow();
  const name = unique('Enam Huruf');
  const themeId = seedTheme(seedUser('Sari Dewi'), {
    name,
    description: 'Tema uji buatan pengguna.',
    articles: ARTICLES,
    icon: 'jejak',
  });
  const [host, guest] = await twoPlayersInLobby(browser);
  await expect(host.getByTestId('account')).toHaveCount(0);

  await findTheme(host, name.toLowerCase());
  await expect(host.getByLabel(t.settings.themeMineOnly)).toHaveCount(0);
  await expect(themeCard(host, name)).toContainText('Tema uji buatan pengguna.');
  await expect(themeCard(host, name)).toContainText(t.themes.byOwner(8, 'Sari'));
  await expect(themeCard(host, name)).not.toContainText('@');
  await themeCard(host, name).click();
  await expect(host.getByTestId('theme-current-name')).toHaveText(name);
  await expect(guest.getByTestId('summary-theme')).toHaveText(name);

  // A reload opens the lobby without the home screen; the chooser still knows the theme, asks
  // for its icon, and its dialog opens on the tab the theme is on with the theme marked.
  await host.reload();
  await expect(host.getByTestId('theme-current-name')).toHaveText(name);
  await expect(host.getByTestId('theme-current').locator('.theme-tile')).toHaveAttribute(
    'data-icon',
    'jejak',
  );
  await expect(host.getByTestId('theme-hint')).toHaveText(t.settings.themeUserHint);
  await openThemeDialog(host);
  await expect(
    themeDialog(host).getByRole('tab', { name: t.settings.themeTabUser }),
  ).toHaveAttribute('aria-selected', 'true');
  await host.getByLabel(t.settings.themeSearch).fill(name);
  await expect(themeCards(host)).toHaveCount(1);
  await expect(themeCard(host, name)).toHaveAttribute('aria-pressed', 'true');
  await host.keyboard.press('Escape');

  await host.getByRole('button', { name: t.lobby.start }).click();
  const seen = new Set<string>();
  for (let round = 1; round <= 2; round++) {
    const pair = await introPair(host);
    expect(ARTICLES).toContain(pair.start);
    expect(ARTICLES).toContain(pair.target);
    expect(pair.start).not.toBe(pair.target);
    seen.add(`${pair.start} → ${pair.target}`);
    for (const page of [host, guest]) await waitForPhase(page, 'playing');
    await host.getByRole('button', { name: t.play.endRound }).click();
    for (const page of [host, guest]) await waitForPhase(page, 'round-result');
    if (round === 1) await host.getByRole('button', { name: t.result.next }).click();
  }
  expect(seen.size).toBe(2);

  // The theme is deleted between rounds: the next round does not start, and the host is told.
  removeTheme(themeId);
  await host.getByRole('button', { name: t.result.next }).click();
  await expect(host.getByRole('alert')).toHaveText(t.settings.themeGone);
  await waitForPhase(guest, 'round-result');
  await chooseBuiltInTheme(host, t.settings.themeMixed);
  await expect(settings(host).getByTestId('theme-current-name')).toHaveText(t.settings.themeMixed);
  await host.getByRole('button', { name: t.result.next }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
});

test('the list of themes people made grows page by page as the dialog is scrolled to its end', async ({
  browser,
}) => {
  const prefix = unique('Gulir');
  const owner = seedUser('Sari Dewi');
  const names = Array.from({ length: 45 }, (_, index) => `${prefix} ${index + 1}`);
  for (const name of names) seedTheme(owner, { name, description: '', articles: ARTICLES });
  const [host] = await twoPlayersInLobby(browser);
  await host.setViewportSize({ width: 390, height: 844 });
  const pages: string[] = [];
  host.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/api/themes') && url.searchParams.get('q') === prefix)
      pages.push(url.searchParams.get('cursor') ?? 'first');
  });

  await searchUserThemes(host, prefix);
  const end = host.getByTestId('theme-list-end');
  const toEnd = () =>
    host.getByTestId('theme-dialog-body').evaluate((body) => body.scrollTo(0, body.scrollHeight));
  // The first page is longer than the sheet, so nothing more is asked for until it is scrolled.
  await expect(themeCards(host)).toHaveCount(20);
  await expect(end).not.toBeInViewport();
  expect(pages).toEqual(['first']);

  await toEnd();
  await expect(themeCards(host)).toHaveCount(40);
  expect(pages).toHaveLength(2);
  await toEnd();
  await expect(themeCards(host)).toHaveCount(45);
  await expect(end).toHaveText(t.settings.themeAllLoaded);
  await toEnd();
  await expect(end).toBeInViewport();

  expect(pages).toHaveLength(3);
  expect(new Set(pages).size).toBe(3);
  const shown = await themeCards(host).locator('.theme-card-name').allInnerTexts();
  expect([...shown].sort()).toEqual([...names].sort());
  await expectNoSideScroll(host);

  await themeCard(host, `${prefix} 45`).click();
  await expect(host.getByTestId('theme-current-name')).toHaveText(`${prefix} 45`);
});
