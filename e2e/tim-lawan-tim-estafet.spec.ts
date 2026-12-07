import type { TeamId } from '@wiki-sprint/shared';
import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { createRoom, newPlayerPage, seatPlayers } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Browser } from '@playwright/test';
import type { Locator, Page } from './helpers/test';

// Round 1 goes Alfa > Gama > Zeta. Beta and Delta are a detour: on no path from Alfa to Zeta
// that passes Gama, and "Delta" is not written anywhere in the article "Alfa".
const PAIR = { start: 'Alfa', target: 'Zeta' } as const;
const TURN_SEC = '30';

function yourTurn(page: Page) {
  return page.getByText(t.relay.yourTurn, { exact: true });
}

/** The pages of one team ordered as [whose turn it is, the others]. */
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

/** The team-play choice; "Estafet" is also the name of a mode, so it is looked up in its group. */
function teamPlay(host: Page): Locator {
  return host.getByTestId('team-play');
}

async function putInTeam(host: Page, name: string, team: TeamId): Promise<void> {
  const column = host.getByTestId(`team-${team}`).getByTestId('team-player-name');
  const seated = column.filter({ hasText: new RegExp(`^${name}$`) });
  const move = host.getByRole('button', {
    name: t.teams.moveLabel(name, t.teams.names[team]),
    exact: true,
  });
  if ((await move.count()) > 0) await move.click();
  await expect(seated).toHaveCount(1);
}

/**
 * Layar hosts as the presenter; Rani and Bimo are team A, Sari alone is team B. Two rounds of
 * the team relay, the first from Alfa to Zeta. Returns the pages in the lobby.
 */
async function relayRoom(
  browser: Browser,
): Promise<{ screen: Page; rani: Page; bimo: Page; sari: Page }> {
  const screen = await newPlayerPage(browser);
  await screen.setViewportSize({ width: 1280, height: 720 });
  const { inviteUrl } = await createRoom(screen, 'Layar');
  const [rani, bimo, sari] = await seatPlayers(browser, inviteUrl, ['Rani', 'Bimo', 'Sari']);
  await screen.getByLabel(t.lobby.presenterMode).check();
  await expect(screen.getByTestId('presenter-code')).toBeVisible();

  await screen.getByRole('radio', { name: t.modes['tim-lawan-tim'] }).check();
  await expect(teamPlay(screen).getByLabel(t.teamPlays.serentak)).toBeChecked();
  await expect(screen.getByLabel(t.settings.turnSec)).toHaveCount(0);
  await teamPlay(screen).getByLabel(t.teamPlays.estafet).check();
  await expect(teamPlay(screen).getByLabel(t.teamPlays.estafet)).toBeChecked();
  await screen.getByLabel(t.settings.turnSec).selectOption(TURN_SEC);
  await expect(screen.getByLabel(t.settings.turnSec)).toHaveValue(TURN_SEC);
  await screen.getByLabel(t.settings.roundCount).selectOption('2');
  await expect(screen.getByLabel(t.settings.roundCount)).toHaveValue('2');
  await screen.getByLabel(t.settings.perRound).check();
  const first = screen.getByTestId('round-1');
  await first.getByRole('button', { name: t.settings.choosePair }).click();
  await screen.getByLabel(t.settings.startArticle).fill(PAIR.start);
  await screen.getByLabel(t.settings.targetArticle).fill(PAIR.target);
  await screen.getByRole('button', { name: t.settings.usePair }).click();
  // The big screen is shared, so it names the pair as the host's choice, not by its titles.
  await expect(first).toContainText(t.settings.hostPair);
  await expect(first.getByRole('button', { name: t.settings.clearPair })).toBeVisible();

  await putInTeam(screen, 'Sari', 'b');
  await putInTeam(screen, 'Rani', 'a');
  await putInTeam(screen, 'Bimo', 'a');
  return { screen, rani: rani!, bimo: bimo!, sari: sari! };
}

test('two teams relay against each other: turns inside a team, a hidden rival, a winner', async ({
  browser,
}) => {
  test.slow();
  const { screen, rani, bimo, sari } = await relayRoom(browser);

  // The lobby says how the teams play, on the big screen and in the guests' summary.
  await expect(screen.locator('.info-pill')).toHaveText(
    `${t.modes['tim-lawan-tim']} · ${t.teamPlays.estafet} · ${t.presenter.rounds(2)}`,
  );
  await expect(sari.getByTestId('summary-mode')).toHaveText(t.modes['tim-lawan-tim']);
  await expect(sari.getByTestId('summary-team-play')).toHaveText(t.teamPlays.estafet);
  await expect(sari.getByTestId('summary-turn')).toHaveText(t.settings.seconds(Number(TURN_SEC)));

  await screen.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani, bimo, sari]) {
    await waitForPhase(page, 'playing');
    await expect(page.getByTestId('article-title')).toHaveText(PAIR.start);
  }

  // Each phone names its own team and gives the rival as steps only.
  for (const page of [rani, bimo]) {
    await expect(page.getByTestId('own-team')).toHaveText(t.teams.names.a);
    await expect(page.getByTestId('team-steps-b')).toHaveText(t.teams.steps(t.teams.names.b, 0));
  }
  await expect(sari.getByTestId('own-team')).toHaveText(t.teams.names.b);
  await expect(sari.getByTestId('team-steps-a')).toHaveText(t.teams.steps(t.teams.names.a, 0));

  // Turns run inside a team: one of Rani and Bimo holds team A's turn, and Sari, alone in
  // team B, holds hers at the same time.
  const [holder, mate] = await byTurn(rani, bimo);
  await expect(yourTurn(sari)).toBeVisible();
  await expect(mate!.getByRole('button', { name: t.play.back })).toHaveCount(0);

  // The team-mate's click is a suggestion, not a step, and it stays inside team A.
  await articleLink(mate!, 'Beta').click();
  await expect(mate!.getByTestId('suggestions')).toContainText(t.relay.yourSuggestion);
  await expect(holder.getByTestId('suggestions')).toContainText('Beta');
  await expect(mate!.getByTestId('steps')).toHaveText('0');
  await expect(mate!.getByTestId('article-title')).toHaveText(PAIR.start);
  await expect(sari.getByTestId('suggestions')).toBeEmpty();

  // Team A steps twice, Alfa > Beta > Delta: one step per turn, the turn passing each time.
  await articleLink(holder, 'Beta').click();
  for (const page of [rani, bimo]) {
    await expect(page.getByTestId('article-title')).toHaveText('Beta');
    await expect(page.getByTestId('steps')).toHaveText('1');
  }
  await expect(yourTurn(mate!)).toBeVisible();
  await expect(yourTurn(holder)).toHaveCount(0);
  await articleLink(mate!, 'Delta').click();
  for (const page of [rani, bimo]) {
    await expect(page.getByTestId('article-title')).toHaveText('Delta');
    await expect(page.getByTestId('breadcrumb')).toHaveText(/Alfa.*Beta.*Delta/);
  }

  // Sari, the rival, learns team A's step count and nothing of its article or route.
  await expect(sari.getByTestId('team-steps-a')).toHaveText(t.teams.steps(t.teams.names.a, 2));
  await expect(sari.getByTestId('article-title')).toHaveText(PAIR.start);
  await expect(sari.getByTestId('steps')).toHaveText('0');
  await expect(sari.getByTestId('breadcrumb')).toHaveText(PAIR.start);
  await expect(sari.locator('main')).not.toContainText('Delta');
  await expect(sari.getByTestId('turn-name')).toHaveText('Sari');
  for (const name of ['Rani', 'Bimo']) await expect(sari.locator('main')).not.toContainText(name);

  // Sari steps once; team A sees her count, not where she went.
  await articleLink(sari, 'Gama').click();
  await expect(sari.getByTestId('article-title')).toHaveText('Gama');
  for (const page of [rani, bimo]) {
    await expect(page.getByTestId('team-steps-b')).toHaveText(t.teams.steps(t.teams.names.b, 1));
    await expect(page.locator('main')).not.toContainText('Gama');
  }

  // The big screen shows both teams side by side: title, route so far, whose turn, steps.
  const columnA = screen.getByTestId('team-relay-a');
  const columnB = screen.getByTestId('team-relay-b');
  await expect(columnA.getByTestId('team-relay-title')).toHaveText('Delta');
  await expect(columnA.getByTestId('team-relay-chip')).toHaveText(['Alfa', 'Beta']);
  await expect(columnA).toContainText(t.teams.stepCount(2));
  await expect(columnA.getByTestId('turn-name')).toHaveText(holder === rani ? 'Rani' : 'Bimo');
  await expect(columnA.getByRole('timer')).toHaveText(/^\d+/);
  await expect(columnA.getByTestId('team-relay-suggestions')).toHaveText(
    t.presenter.suggestionCount(0),
  );
  await expect(columnB.getByTestId('team-relay-title')).toHaveText('Gama');
  await expect(columnB.getByTestId('team-relay-chip')).toHaveText(['Alfa']);
  await expect(columnB).toContainText(t.teams.stepCount(1));
  await expect(columnB.getByTestId('turn-name')).toHaveText('Sari');
  await expect(screen.getByTestId('presenter-target')).toHaveText(PAIR.target);
  await expect(screen.getByTestId('article')).toHaveCount(0);
  await expectAtLeast(screen, 'team-relay-title', 28);
  await expectAtLeast(screen, 'turn-name', 28);
  for (const testId of ['presenter-target', 'presenter-timer'])
    await expectAtLeast(screen, testId, 56);
  await expect(screen.getByRole('button', { name: t.play.endRound })).toBeInViewport();
  await expectNoSideScroll(screen);
  await screen.setViewportSize({ width: 1920, height: 1080 });
  await expectAtLeast(screen, 'team-relay-title', 28);
  await expect(columnB.getByTestId('team-relay-title')).toBeInViewport();
  await expectNoSideScroll(screen);
  await screen.setViewportSize({ width: 1280, height: 720 });

  // Sari reaches the target: team B wins the round at once, for everyone.
  await articleLink(sari, PAIR.target).click();
  for (const page of [screen, rani, bimo, sari]) await waitForPhase(page, 'round-result');
  for (const page of [rani, sari]) {
    await expect(page.getByTestId('team-verdict')).toHaveText(t.result.teamWon(t.teams.names.b));
    await expect(page.locator('main')).toContainText(t.result.teamArrived);
    // Both routes are open to both teams now.
    await expect(page.getByTestId('routes-team-a').getByRole('link')).toHaveText([
      'Alfa',
      'Beta',
      'Delta',
    ]);
    await expect(page.getByTestId('routes-team-b').getByRole('link')).toHaveText([
      'Alfa',
      'Gama',
      'Zeta',
    ]);
    await expect(page.getByTestId('team-arrival-a')).toHaveText(t.result.notArrived);
    await expect(page.getByTestId('team-arrival-b')).toHaveText(t.board.arrived);
    await expect(page.getByTestId('score-a')).toHaveText('0');
    await expect(page.getByTestId('score-b')).toHaveText('1');
    await expect(page.getByTestId('standings')).toHaveCount(0);
  }

  // The replay on the big screen has one lane per team.
  const replay = screen.getByRole('region', { name: t.replay.heading });
  await replay.getByRole('button', { name: t.replay.skip }).click();
  const lanes = replay.getByTestId('replay-lane');
  await expect(lanes).toHaveCount(2);
  await expect(lanes.nth(0)).toHaveAttribute('data-team', 'a');
  await expect(lanes.nth(1)).toHaveAttribute('data-team', 'b');
  await expect(lanes.nth(0).locator('.replay-name')).toHaveText(t.teams.names.a);
  await expect(lanes.nth(1).locator('.replay-name')).toHaveText(t.teams.names.b);
  await expect(lanes.nth(0).getByTestId('replay-chip')).toHaveText(['Alfa', 'Beta', 'Delta']);
  await expect(lanes.nth(0)).toContainText(t.result.notArrived);
  await expect(lanes.nth(1).getByTestId('replay-target')).toHaveText(PAIR.target);
  await expect(screen.getByTestId('team-verdict')).toHaveText(t.result.teamWon(t.teams.names.b));
  await expectAtLeast(screen, 'replay-chip', 28);
  await expect(screen.getByRole('button', { name: t.result.next })).toBeInViewport();
  await expectNoSideScroll(screen);

  // Round 2: the host ends it with nobody arrived, which is a draw; team B takes the session.
  await screen.getByRole('button', { name: t.result.next }).click();
  for (const page of [rani, bimo, sari]) await waitForPhase(page, 'playing');
  const [second] = await byTurn(rani, bimo);
  expect(second).toBe(mate);
  await expect(screen.getByTestId('team-relay-a')).toContainText(t.teams.stepCount(0));
  await screen.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [screen, rani, sari]) await waitForPhase(page, 'round-result');
  await expect(sari.getByTestId('team-verdict')).toHaveText(t.result.draw);
  await expect(sari.locator('main')).toContainText(t.result.endedBy.host);
  await screen.getByRole('button', { name: t.result.toFinal }).click();
  await waitForPhase(sari, 'final');
  await expect(sari.getByTestId('team-winner')).toHaveText(t.final.teamWinner(t.teams.names.b));
  await expect(sari.getByTestId('score-b')).toHaveText('1');
  await expect(sari.getByTestId('score-draws')).toHaveText('1');
});

test('the round timer running out with no team arrived is a draw', async ({ browser }) => {
  test.slow();
  const { screen, rani, bimo, sari } = await relayRoom(browser);
  const timer = screen.getByTestId('round-1').getByLabel(t.settings.timer);
  await timer.selectOption('60');
  await expect(timer).toHaveValue('60');
  await screen.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani, bimo, sari]) await waitForPhase(page, 'playing');
  const [holder] = await byTurn(rani, bimo);
  await articleLink(holder, 'Beta').click();
  await expect(sari.getByTestId('team-steps-a')).toHaveText(t.teams.steps(t.teams.names.a, 1));
  for (const page of [screen, rani, sari])
    await expect(page.locator('main[data-phase="round-result"]')).toBeVisible({
      timeout: 70_000,
    });
  await expect(rani.getByTestId('team-verdict')).toHaveText(t.result.draw);
  await expect(rani.locator('main')).toContainText(t.result.endedBy.timeout);
  await expect(rani.getByTestId('routes-team-a').getByRole('link')).toHaveText(['Alfa', 'Beta']);
  await expect(rani.getByTestId('routes-team-b').getByRole('link')).toHaveText(['Alfa']);
});
