import { t } from '../packages/client/src/text/id';
import { removeTheme, seedTheme, seedUser, signInAs } from './helpers/database';
import { waitForPhase } from './helpers/play';
import { expectNoSideScroll } from './helpers/screen';
import { createRoom, joinRoom, newPlayerPage, twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

/** Every article of the mock Wikipedia: the least a theme may hold. */
const ARTICLES = ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta', 'Omikron', 'Sigma'];
const USER_THEMES = 'Tema buatan pengguna…';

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

/** Opens the list of themes people made from the lobby's theme select and searches it. */
async function findTheme(host: Page, name: string): Promise<void> {
  await settings(host).getByLabel(t.settings.theme).selectOption({ label: USER_THEMES });
  await expect(host.getByTestId('theme-picker')).toBeVisible();
  await host.getByLabel(t.settings.themeSearch).fill(name);
  await expect(host.getByTestId('theme-row')).toHaveCount(1);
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
  await expectNoSideScroll(host);

  await host.getByRole('button', { name: t.themes.back }).click();
  const { inviteUrl } = await createRoom(host, 'Sari');
  const guest = await newPlayerPage(browser);
  await joinRoom(guest, inviteUrl, 'Bimo');

  await findTheme(host, name);
  await host.getByLabel(t.settings.themeMineOnly).check();
  await expect(host.getByTestId('theme-row')).toContainText(t.themes.byOwner(8, 'Sari'));
  await expectNoSideScroll(host);
  await host.getByRole('button', { name: t.settings.themeUseLabel(name) }).click();
  await expect(host.getByTestId('theme-picker')).toHaveCount(0);
  await expect(settings(host).getByLabel(t.settings.theme).locator('option:checked')).toHaveText(
    name,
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
  });
  const [host, guest] = await twoPlayersInLobby(browser);
  await expect(host.getByTestId('account')).toHaveCount(0);
  await expect(settings(host).getByLabel(t.settings.theme).locator('option').last()).toHaveText(
    USER_THEMES,
  );

  await findTheme(host, name.toLowerCase());
  await expect(host.getByLabel(t.settings.themeMineOnly)).toHaveCount(0);
  await expect(host.getByTestId('theme-row')).toContainText([name]);
  await expect(host.getByTestId('theme-row')).toContainText('Tema uji buatan pengguna.');
  await expect(host.getByTestId('theme-row')).not.toContainText('@');
  await host.getByRole('button', { name: t.settings.themeUseLabel(name) }).click();
  await expect(settings(host).getByLabel(t.settings.theme)).toHaveValue(themeId);
  await expect(guest.getByTestId('summary-theme')).toHaveText(name);

  // A reload opens the lobby without the home screen; the chooser still knows the theme.
  await host.reload();
  await expect(settings(host).getByLabel(t.settings.theme).locator('option:checked')).toHaveText(
    name,
  );
  await expect(settings(host).getByLabel(t.settings.theme).locator('option').last()).toHaveText(
    USER_THEMES,
  );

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
  await settings(host).getByLabel(t.settings.theme).selectOption('');
  await expect(settings(host).getByLabel(t.settings.theme)).toHaveValue('');
  await host.getByRole('button', { name: t.result.next }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
});
