import { lobbyLine, t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { expectNoSideScroll } from './helpers/screen';
import { twoPlayersInLobby } from './helpers/session';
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
  const chooser = settings(host).getByLabel(t.settings.theme);
  await expect(chooser.locator('option')).toHaveText([
    t.settings.themeMixed,
    THEME.name,
    'Huruf Awal',
    t.settings.themeUser,
  ]);
  await expect(chooser).toHaveValue('');
  await expect(guest.getByTestId('summary-theme')).toHaveText(t.settings.themeMixed);

  await chooser.selectOption({ label: THEME.name });
  await expect(chooser).toHaveValue(THEME.id);
  await expect(host.getByTestId('theme-hint')).toHaveText(
    t.settings.themeHint(THEME_DESCRIPTION, THEME.articleCount),
  );
  await expect(guest.getByTestId('summary-theme')).toHaveText(THEME.name);
  await expect(settings(guest).locator('select')).toHaveCount(0);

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
  await settings(host).getByLabel(t.settings.theme).selectOption(THEME.id);
  await expect(host.getByTestId('theme-hint')).toContainText(THEME_DESCRIPTION);
  await expectNoSideScroll(host);

  await host.setViewportSize({ width: 1280, height: 720 });
  await host.getByLabel(t.lobby.presenterMode).check();
  await expect(host.locator('.info-pill')).toHaveText(
    lobbyLine({ mode: 'balapan', teamPlay: 'serentak', theme: THEME, roundCount: 3 }),
  );
  await expect(settings(host).getByLabel(t.settings.theme)).toHaveValue(THEME.id);
  await settings(host).getByLabel(t.settings.theme).selectOption('');
  await expect(host.locator('.info-pill')).toHaveText(
    `${t.modes.balapan} · ${t.presenter.rounds(3)}`,
  );
});
