import { lobbyLine, t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { expectNoSideScroll } from './helpers/screen';
import { twoPlayersInLobby } from './helpers/session';
import {
  chooseBuiltInTheme,
  openThemeDialog,
  themeCard,
  themeCards,
  themeDialog,
} from './helpers/theme';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

const THEME = { id: 'bawaan:uji-akhir', name: 'Huruf Akhir', articleCount: 4 };
const THEME_DESCRIPTION = 'Tema uji: Beta, Gama, Epsilon, dan Zeta.';
/** The pairs of the test theme; the general test pools never start a Medium round at these. */
const THEME_PAIRS = ['Beta → Zeta', 'Gama → Epsilon', 'Zeta → Beta'];

function settings(page: Page) {
  return page.getByTestId('settings');
}

async function introPair(page: Page): Promise<string> {
  await expect(page.getByTestId('intro-target')).toBeVisible();
  const start = await page.getByTestId('intro-start').innerText();
  const target = await page.getByTestId('intro-target').innerText();
  return `${start} → ${target}`;
}

test('host picks a theme; the guest sees it and every round draws its pair from the theme', async ({
  browser,
}) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  const current = settings(host).getByTestId('theme-current');
  const trigger = host.getByRole('button', { name: t.settings.themeChange });
  await expect(settings(host).getByRole('group', { name: t.settings.theme })).toBeVisible();
  await expect(current.getByTestId('theme-current-name')).toHaveText(t.settings.themeMixed);
  await expect(guest.getByTestId('summary-theme')).toHaveText(t.settings.themeMixed);

  await openThemeDialog(host);
  await expect(themeCards(host).locator('.theme-card-name')).toHaveText([
    t.settings.themeMixed,
    THEME.name,
    'Huruf Awal',
  ]);
  await expect(themeDialog(host).getByRole('tab')).toHaveText([
    t.settings.themeTabBuiltIn,
    t.settings.themeTabUser,
  ]);
  await expect(themeCard(host, t.settings.themeMixed)).toHaveAttribute('aria-pressed', 'true');
  await expect(
    themeCard(host, t.settings.themeMixed).getByTestId('theme-card-check'),
  ).toBeVisible();
  await expect(themeCard(host, THEME.name)).toHaveAttribute('aria-pressed', 'false');

  // The dialog holds the focus: Tab never leaves it, and the page behind it does not scroll.
  await expect(themeDialog(host).locator(':focus')).toHaveCount(1);
  const stops = new Set<string>();
  for (let press = 0; press < 12; press++) {
    await host.keyboard.press(press < 8 ? 'Tab' : 'Shift+Tab');
    await expect(themeDialog(host).locator(':focus')).toHaveCount(1);
    stops.add(await themeDialog(host).locator(':focus').innerText());
  }
  // Close, the chosen tab and the three cards: five stops, gone round more than once.
  expect(stops.size).toBe(5);
  const page = () =>
    host.evaluate(() => ({
      taller: document.documentElement.scrollHeight > window.innerHeight,
      overflow: getComputedStyle(document.documentElement).overflowY,
      scrolled: window.scrollY,
    }));
  const before = await page();
  expect(before).toMatchObject({ taller: true, overflow: 'hidden' });
  await host.mouse.move(8, 8);
  await host.mouse.wheel(0, 400);
  await host.waitForTimeout(200);
  expect(await page()).toEqual(before);

  // Escape closes it without a change and hands the focus back to the button that opened it.
  await host.keyboard.press('Escape');
  await expect(themeDialog(host)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(current.getByTestId('theme-current-name')).toHaveText(t.settings.themeMixed);
  await openThemeDialog(host);
  await themeDialog(host).getByRole('button', { name: t.settings.themeDialogClose }).click();
  await expect(themeDialog(host)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await chooseBuiltInTheme(host, THEME.name);
  await expect(trigger).toBeFocused();
  await expect(current.getByTestId('theme-current-name')).toHaveText(THEME.name);
  await expect(current.getByTestId('theme-current-line')).toHaveText(
    t.settings.themeHint(THEME_DESCRIPTION, THEME.articleCount),
  );
  await expect(guest.getByTestId('summary-theme')).toHaveText(THEME.name);
  await expect(settings(guest).getByTestId('theme')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: t.settings.themeChange })).toHaveCount(0);
  await openThemeDialog(host);
  await expect(themeCard(host, THEME.name)).toHaveAttribute('aria-pressed', 'true');
  await host.keyboard.press('Escape');

  const pairs: string[] = [];
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (let round = 1; round <= 3; round++) {
    const pair = await introPair(host);
    expect(await introPair(guest)).toBe(pair);
    expect(THEME_PAIRS).toContain(pair);
    pairs.push(pair);
    for (const page of [host, guest]) await waitForPhase(page, 'playing');
    await host.getByRole('button', { name: t.play.endRound }).click();
    for (const page of [host, guest]) await waitForPhase(page, 'round-result');
    if (round < 3) await host.getByRole('button', { name: t.result.next }).click();
  }
  expect([...pairs].sort()).toEqual(THEME_PAIRS);
});

test('the theme stays readable on a phone and names itself on the presenter screen', async ({
  browser,
}) => {
  const [host] = await twoPlayersInLobby(browser);
  await host.setViewportSize({ width: 390, height: 844 });
  // Without motion the dialog is in its place at once, so it can be measured.
  await host.emulateMedia({ reducedMotion: 'reduce' });
  await openThemeDialog(host);
  expect(await themeDialog(host).evaluate((dialog) => getComputedStyle(dialog).animationName)).toBe(
    'none',
  );
  // On a phone the dialog is a sheet over the whole screen, two cards to a row.
  expect(await themeDialog(host).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  const first = (await themeCards(host).nth(0).boundingBox())!;
  const second = (await themeCards(host).nth(1).boundingBox())!;
  const third = (await themeCards(host).nth(2).boundingBox())!;
  expect(second.y).toBe(first.y);
  expect(second.height).toBe(first.height);
  expect(third.y).toBeGreaterThan(first.y);
  await host.keyboard.press('Escape');
  await chooseBuiltInTheme(host, THEME.name);
  await expect(host.getByTestId('theme-current-line')).toContainText(THEME_DESCRIPTION);
  await expectNoSideScroll(host);

  await host.setViewportSize({ width: 1280, height: 720 });
  await host.getByLabel(t.lobby.presenterMode).check();
  await expect(host.locator('.info-pill')).toHaveText(
    lobbyLine({ mode: 'balapan', teamPlay: 'serentak', theme: THEME, roundCount: 3 }),
  );
  await expect(settings(host).getByTestId('theme-current-name')).toHaveText(THEME.name);
  await openThemeDialog(host);
  // On the big screen it is a panel in the middle, no taller than most of the screen.
  const panel = (await themeDialog(host).boundingBox())!;
  expect(panel.width).toBeLessThanOrEqual(880);
  expect(panel.height).toBeLessThanOrEqual(0.85 * 720 + 1);
  expect(Math.abs(panel.x + panel.width / 2 - 640)).toBeLessThanOrEqual(8);
  await themeCard(host, t.settings.themeMixed).click();
  await expect(settings(host).getByTestId('theme-current-name')).toHaveText(t.settings.themeMixed);
  await expect(host.locator('.info-pill')).toHaveText(
    `${t.modes.balapan} · ${t.presenter.rounds(3)}`,
  );
});
