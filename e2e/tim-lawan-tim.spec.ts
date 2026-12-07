import type { TeamId } from '@wiki-sprint/shared';
import { LINKS, pathBetween } from './fixtures/wiki';
import { t } from '../packages/client/src/text/id';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { threeInLobby, twoPlayersInLobby } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Page } from './helpers/test';

const other = (team: TeamId): TeamId => (team === 'a' ? 'b' : 'a');

async function chooseMode(host: Page): Promise<void> {
  await host.getByRole('radio', { name: t.modes['tim-lawan-tim'] }).check();
  await expect(host.getByRole('radio', { name: t.modes['tim-lawan-tim'] })).toBeChecked();
}

/** The name cells with exactly this name, in `scope` (a team column or the whole page). */
function memberNamed(scope: Page | ReturnType<Page['getByTestId']>, name: string) {
  return scope.getByTestId('team-player-name').filter({ hasText: new RegExp(`^${name}$`) });
}

/** The team whose column lists `name`; fails unless exactly one column does. */
async function teamOf(page: Page, name: string): Promise<TeamId> {
  await expect(memberNamed(page, name)).toHaveCount(1);
  return (await memberNamed(page.getByTestId('team-a'), name).count()) === 1 ? 'a' : 'b';
}

async function expectInTeam(page: Page, name: string, team: TeamId): Promise<void> {
  await expect(memberNamed(page.getByTestId(`team-${team}`), name)).toHaveCount(1);
  await expect(memberNamed(page.getByTestId(`team-${other(team)}`), name)).toHaveCount(0);
}

function boardRow(page: Page, name: string) {
  return page.getByTestId('board').getByRole('row').filter({ hasText: name });
}

async function startRound(pages: Page[]): Promise<{ start: string; target: string }> {
  await expect(pages[0]!.getByTestId('intro-start')).toBeVisible();
  const start = await pages[0]!.getByTestId('intro-start').innerText();
  const target = await pages[0]!.getByTestId('intro-target').innerText();
  for (const page of pages) await waitForPhase(page, 'playing');
  return { start, target };
}

test('two teams play three rounds; the first complete team takes each round', async ({
  browser,
}) => {
  test.slow();
  const [host, guest] = await twoPlayersInLobby(browser);
  await chooseMode(host);

  // Rani and Bimo each appear in exactly one team column, and the two are split.
  for (const page of [host, guest]) {
    await expect(page.getByTestId('team-a')).toContainText(t.teams.names.a);
    await expect(page.getByTestId('team-b')).toContainText(t.teams.names.b);
  }
  const hostTeam = await teamOf(host, 'Rani');
  const guestTeam = await teamOf(host, 'Bimo');
  expect(guestTeam).toBe(other(hostTeam));
  await expectInTeam(guest, 'Rani', hostTeam);
  await expectInTeam(guest, 'Bimo', guestTeam);

  // The guest joins the host's team: Start is off with the reason; moving back turns it on.
  const start = host.getByRole('button', { name: t.lobby.start });
  await guest.getByRole('button', { name: t.teams.switchSelf }).click();
  await expectInTeam(host, 'Bimo', hostTeam);
  await expect(start).toBeDisabled();
  await expect(host.locator('#start-blocked')).toHaveText(t.lobby.blocked['team-empty']!);
  await guest.getByRole('button', { name: t.teams.switchSelf }).click();
  await expectInTeam(host, 'Bimo', guestTeam);
  await expect(start).toBeEnabled();
  await start.click();

  // Round 1: the host arrives, which completes their team and ends the round for both.
  const first = await startRound([host, guest]);
  const path = pathBetween(first.start, first.target);
  await articleLink(host, path[0]!).click();
  // While the round runs the guest sees the host's steps but not the host's article.
  await expect(boardRow(guest, 'Rani').getByTestId('board-steps')).toHaveText('1');
  await expect(boardRow(guest, 'Rani').getByTestId('board-article')).toHaveCount(0);
  await expect(guest.getByTestId('board')).not.toContainText(path[0]!);
  await expect(guest.getByTestId(`board-team-${hostTeam}`)).toContainText('Rani');
  await expect(guest.getByTestId(`board-team-${guestTeam}`)).toContainText('Bimo');
  await walkTo(host, first.target);
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(guest.getByTestId('team-verdict')).toHaveText(
    t.result.teamWon(t.teams.names[hostTeam]),
  );
  await expect(guest.getByTestId(`routes-team-${hostTeam}`)).toContainText('Rani');
  await expect(guest.getByTestId(`routes-team-${guestTeam}`)).toContainText('Bimo');
  await expect(guest.getByTestId(`score-${hostTeam}`)).toHaveText('1');
  await expect(guest.getByTestId(`score-${guestTeam}`)).toHaveText('0');
  await expect(guest.getByTestId('standings')).toHaveCount(0);
  await host.getByRole('button', { name: t.result.next }).click();

  // Round 2: the guest arrives first and takes the round for their team.
  const second = await startRound([host, guest]);
  await walkTo(guest, second.target);
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(host.getByTestId('team-verdict')).toHaveText(
    t.result.teamWon(t.teams.names[guestTeam]),
  );
  await host.getByRole('button', { name: t.result.next }).click();

  // Round 3: the host ends the round before anyone arrives, which is a draw.
  await startRound([host, guest]);
  await host.getByRole('button', { name: t.play.endRound }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'round-result');
  await expect(guest.getByTestId('team-verdict')).toHaveText(t.result.draw);
  await host.getByRole('button', { name: t.result.toFinal }).click();

  // Final: one round each and one draw, so the session is a draw.
  await waitForPhase(guest, 'final');
  await expect(guest.getByTestId('team-winner')).toHaveText(t.final.draw);
  await expect(guest.getByTestId('score-a')).toHaveText('1');
  await expect(guest.getByTestId('score-b')).toHaveText('1');
  await expect(guest.getByTestId('score-draws')).toHaveText('1');
  await expect(guest.getByTestId('rounds').getByRole('row')).toHaveCount(4);
  await expect(guest.getByTestId('standings')).toHaveCount(0);
});

test('host moves a player between rounds', async ({ browser }) => {
  test.slow();
  const {
    pages: [host, bimo, sari],
  } = await threeInLobby(browser, ['Rani', 'Bimo', 'Sari']);
  await chooseMode(host!);

  // Line up Rani and Sari against Bimo, whatever the random split was.
  const hostTeam = await teamOf(host!, 'Rani');
  for (const name of ['Bimo', 'Sari']) {
    const want = name === 'Sari' ? hostTeam : other(hostTeam);
    if ((await teamOf(host!, name)) !== want)
      await host!
        .getByRole('button', { name: t.teams.moveLabel(name, t.teams.names[want]) })
        .click();
    await expectInTeam(host!, name, want);
  }
  await host!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(host!, 'playing');
  await host!.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(host!, 'round-result');

  // Emptying a team holds the next round back, with the reason beside the button.
  const next = host!.getByRole('button', { name: t.result.next });
  await host!
    .getByRole('button', { name: t.teams.moveLabel('Bimo', t.teams.names[hostTeam]) })
    .click();
  await expect(next).toBeDisabled();
  await expect(next).toHaveAccessibleDescription(t.lobby.blocked['team-empty']!);
  await expect(host!.getByRole('button', { name: t.result.finish })).toBeEnabled();
  await host!
    .getByRole('button', { name: t.teams.moveLabel('Bimo', t.teams.names[other(hostTeam)]) })
    .click();
  await expect(next).toBeEnabled();

  // The host moves Sari over to Bimo; the next round opens with the new line-up.
  await host!
    .getByRole('button', { name: t.teams.moveLabel('Sari', t.teams.names[other(hostTeam)]) })
    .click();
  await expectInTeam(host!, 'Sari', other(hostTeam));
  await next.click();
  for (const page of [bimo!, sari!]) {
    await waitForPhase(page, 'intro');
    await expectInTeam(page, 'Rani', hostTeam);
    await expectInTeam(page, 'Bimo', other(hostTeam));
    await expectInTeam(page, 'Sari', other(hostTeam));
  }
});

test('the presenter shows both teams and the board per team, never an article', async ({
  browser,
}) => {
  const {
    pages: [screen, rani],
  } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen!.setViewportSize({ width: 1280, height: 720 });
  await chooseMode(screen!);
  await screen!.getByLabel(t.lobby.presenterMode).check();
  await expect(screen!.getByTestId('presenter')).toBeVisible();

  // Both team columns, without the presenter in either; the host moves a player from here.
  await expect(screen!.getByTestId('team-a')).toBeVisible();
  await expect(screen!.getByTestId('team-b')).toBeVisible();
  await expect(memberNamed(screen!, 'Layar')).toHaveCount(0);
  const raniTeam = await teamOf(screen!, 'Rani');
  const bimoTeam = await teamOf(screen!, 'Bimo');
  await screen!
    .getByRole('button', { name: t.teams.moveLabel('Rani', t.teams.names[other(raniTeam)]) })
    .click();
  await expectInTeam(screen!, 'Rani', other(raniTeam));
  await expectInTeam(rani!, 'Rani', other(raniTeam));
  if (bimoTeam !== raniTeam)
    await screen!
      .getByRole('button', { name: t.teams.moveLabel('Bimo', t.teams.names[raniTeam]) })
      .click();
  await expectInTeam(screen!, 'Bimo', raniTeam);
  const names = await screen!
    .getByTestId('team-player-name')
    .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  for (const size of names) expect(size).toBeGreaterThanOrEqual(28);

  // During play the board is grouped per team and shows no player's article.
  await screen!.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(rani!, 'playing');
  const start = await rani!.getByTestId('article-title').innerText();
  const target = await screen!.getByTestId('presenter-target').innerText();
  const away = LINKS[start]!.find((title) => title !== target)!;
  await articleLink(rani!, away).click();
  await expect(rani!.getByTestId('article-title')).toHaveText(away);
  const board = screen!.getByTestId('presenter-board');
  const raniColumn = board.getByTestId(`board-team-${other(raniTeam)}`);
  await expect(raniColumn).toContainText(t.teams.names[other(raniTeam)]);
  await expect(raniColumn.getByRole('row').filter({ hasText: 'Rani' })).toContainText('1');
  await expect(board.getByTestId(`board-team-${raniTeam}`)).toContainText('Bimo');
  await expect(screen!.getByTestId('board-article')).toHaveCount(0);
  await expect(screen!.locator('body')).not.toContainText(away);
  await expect(screen!.getByTestId('article')).toHaveCount(0);
  const overflow = await screen!.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
