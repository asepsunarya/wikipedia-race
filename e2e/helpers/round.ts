import type { Browser } from '@playwright/test';
import type { Mode } from '@wiki-sprint/shared';
import { t } from '../../packages/client/src/text/id';
import { waitForPhase } from './play';
import { createRoom, joinRoom, newPlayerPage } from './session';
import { expect } from './test';
import type { Page } from './test';

/** The start and target of every round `inRound` opens; Beta and Delta are on no path between them. */
export const ROUND_PAIR = { start: 'Alfa', target: 'Zeta' } as const;

type RoomOptions = { rounds?: number; prepare?: (page: Page) => Promise<void> };

/**
 * Rani hosts and Bimo joins a room in `mode`, with `rounds` rounds whose first goes from Alfa to
 * Zeta; returns [host, guest] in the lobby. `prepare` runs on each page before it opens the
 * home screen, such as to set a phone-sized viewport.
 */
export async function inLobby(
  browser: Browser,
  mode: Mode,
  opts: RoomOptions = {},
): Promise<[Page, Page]> {
  const host = await newPlayerPage(browser);
  const guest = await newPlayerPage(browser);
  for (const page of [host, guest]) await opts.prepare?.(page);
  const { inviteUrl } = await createRoom(host, 'Rani');
  await joinRoom(guest, inviteUrl, 'Bimo');
  for (const page of [host, guest])
    await expect(page.getByTestId('player')).toContainText(['Rani', 'Bimo']);
  await host.getByRole('radio', { name: t.modes[mode] }).check();
  await expect(host.getByRole('radio', { name: t.modes[mode] })).toBeChecked();
  if (opts.rounds !== undefined) {
    await host.getByLabel(t.settings.roundCount).selectOption(String(opts.rounds));
    await expect(host.getByLabel(t.settings.roundCount)).toHaveValue(String(opts.rounds));
  }
  await host.getByLabel(t.settings.perRound).check();
  const first = host.getByTestId('round-1');
  await first.getByRole('button', { name: t.settings.choosePair }).click();
  await host.getByLabel(t.settings.startArticle).fill(ROUND_PAIR.start);
  await host.getByLabel(t.settings.targetArticle).fill(ROUND_PAIR.target);
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(first).toContainText(`${ROUND_PAIR.start} → ${ROUND_PAIR.target}`);
  return [host, guest];
}

/** Starts the round of a room set up as `inLobby` does; resolves once both read Alfa. */
export async function startRound(host: Page, guest: Page): Promise<void> {
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [host, guest]) {
    await waitForPhase(page, 'playing');
    await expect(page.getByTestId('article-title')).toHaveText(ROUND_PAIR.start);
  }
}

/** A room as `inLobby` sets it up, in its first round; returns [host, guest]. */
export async function inRound(
  browser: Browser,
  mode: Mode,
  opts: RoomOptions = {},
): Promise<[Page, Page]> {
  const [host, guest] = await inLobby(browser, mode, opts);
  await startRound(host, guest);
  return [host, guest];
}
