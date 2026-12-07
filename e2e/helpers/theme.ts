import { t } from '../../packages/client/src/text/id';
import { expect } from './test';
import type { Locator, Page } from './test';

export function themeDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: t.settings.themeDialogHeading });
}

/** The cards of the dialog's open tab, one per theme. */
export function themeCards(page: Page): Locator {
  return themeDialog(page).getByTestId('theme-card');
}

export function themeCard(page: Page, name: string): Locator {
  return themeCards(page).filter({ has: page.getByText(name, { exact: true }) });
}

/** Opens the host's theme dialog from the card in the settings. */
export async function openThemeDialog(host: Page): Promise<void> {
  await host.getByRole('button', { name: t.settings.themeChange }).click();
  await expect(themeDialog(host)).toBeVisible();
}

/** Chooses Campuran or a built-in theme by the name on its card; the dialog closes with it. */
export async function chooseBuiltInTheme(host: Page, name: string): Promise<void> {
  await openThemeDialog(host);
  const tabs = themeDialog(host).getByRole('tab', { name: t.settings.themeTabBuiltIn });
  if ((await tabs.count()) > 0) await tabs.click();
  await themeCard(host, name).click();
  await expect(themeDialog(host)).toHaveCount(0);
}

/** Opens the dialog on the themes people made and searches them. */
export async function searchUserThemes(host: Page, words: string): Promise<void> {
  await openThemeDialog(host);
  await themeDialog(host).getByRole('tab', { name: t.settings.themeTabUser }).click();
  await host.getByLabel(t.settings.themeSearch).fill(words);
}
