import { t } from '../packages/client/src/text/id';
import { pathBetween } from './fixtures/wiki';
import { articleLink, waitForPhase, walkTo } from './helpers/play';
import { expectAtLeast, expectNoSideScroll } from './helpers/screen';
import { createRoom, joinRoom, newPlayerPage } from './helpers/session';
import { expect, test } from './helpers/test';
import type { Locator, Page } from './helpers/test';

test.use({ viewport: { width: 1280, height: 720 } });

/** Every reading position the page sends from now on, as raw socket frames. */
function sentPositions(page: Page): string[] {
  const frames: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', (frame) => {
      const payload = String(frame.payload);
      if (payload.includes('watch:scroll')) frames.push(payload);
    }),
  );
  return frames;
}

function paragraph(scope: Page | Locator, number: number): Locator {
  return scope.getByText(`Paragraf panjang ${number}.`, { exact: false });
}

/**
 * Notes on the pane how far down it was ever scrolled, and when paragraph 30 of the long article
 * was in it with paragraph 2 scrolled away. The replay does not wait for a test to look.
 */
async function watchScrolling(pane: Locator): Promise<void> {
  await pane.evaluate((el) => {
    const shows = (number: number): boolean => {
      const frame = el.getBoundingClientRect();
      return [...el.querySelectorAll('p')].some((p) => {
        const rect = p.getBoundingClientRect();
        return (
          (p.textContent ?? '').startsWith(`Paragraf panjang ${number}.`) &&
          rect.bottom > frame.top &&
          rect.top < frame.bottom
        );
      });
    };
    el.addEventListener('scroll', () => {
      el.dataset.deepest = String(Math.max(Number(el.dataset.deepest ?? 0), el.scrollTop));
      if (shows(30) && !shows(2)) el.dataset.sawParagraph = '30';
    });
  });
}

test('the presenter replays one player journey after the round: articles, scrolling and the way back', async ({
  browser,
}) => {
  test.slow();
  const screen = await newPlayerPage(browser);
  const rani = await newPlayerPage(browser);
  const bimo = await newPlayerPage(browser);
  const positions = sentPositions(bimo);
  const { inviteUrl } = await createRoom(screen, 'Layar');
  await joinRoom(rani, inviteUrl, 'Rani');
  await joinRoom(bimo, inviteUrl, 'Bimo');
  await expect(screen.getByTestId('player')).toContainText(['Layar', 'Rani', 'Bimo']);
  await screen.getByLabel(t.lobby.presenterMode).check();
  await screen.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [rani, bimo]) await waitForPhase(page, 'playing');
  const target = await screen.getByTestId('presenter-target').innerText();

  // Bimo opens the long article, reads down to paragraph 30, then walks on to the target.
  await expect(bimo.getByTestId('article-title')).toHaveText('Alfa');
  await articleLink(bimo, 'Beta').click();
  await expect(bimo.getByTestId('article-title')).toHaveText('Beta');
  await expect.poll(() => positions.some((frame) => frame.includes('"step":1'))).toBe(true);
  const before = positions.length;
  await paragraph(bimo, 30).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect.poll(() => positions.length).toBeGreaterThan(before);
  // He stays there a moment, as a reader does, before clicking on.
  await bimo.waitForTimeout(800);
  await walkTo(bimo, target);
  const steps = 1 + pathBetween('Beta', target).length;

  // The presenter shows no article while the round is on.
  await expect(screen.getByTestId('article-title')).toHaveCount(0);
  await screen.getByRole('button', { name: t.play.endRound }).click();
  await waitForPhase(screen, 'round-result');

  // Only the player who moved has a journey to watch.
  const replay = screen.getByRole('region', { name: t.replay.heading });
  const lane = (name: string) => replay.getByTestId('replay-lane').filter({ hasText: name });
  await expect(lane('Rani').getByRole('button', { name: t.journey.watch })).toHaveCount(0);
  await lane('Bimo').getByRole('button', { name: t.journey.watch }).click();

  const journey = screen.getByRole('region', { name: t.journey.heading });
  const pane = journey.getByTestId('watch-pane');
  const title = pane.getByTestId('article-title');
  await expect(replay).toHaveCount(0);
  await expect(journey.getByTestId('journey-name')).toHaveText('Bimo');
  await expect(title).toHaveText('Alfa');
  await watchScrolling(pane);
  // The link Bimo took is marked, the long article opens and scrolls to where he read.
  await expect(pane.locator('[data-watch-click]')).toHaveText('Beta');
  await expect(title).toHaveText('Beta');
  // Meanwhile the pane went down to the paragraph he read, with the top of the article gone.
  await expect.poll(() => pane.evaluate((el) => el.dataset.sawParagraph)).toBe('30');
  expect(Number(await pane.evaluate((el) => el.dataset.deepest))).toBeGreaterThan(500);

  // It ends on his last article, with the whole way listed.
  await expect(title).toHaveText(target, { timeout: 30_000 });
  await expect(journey.getByTestId('journey-progress')).toHaveText(t.replay.progress(steps, steps));
  await expect(journey.getByTestId('journey-stop')).toHaveCount(steps + 1);
  await expect(journey.getByTestId('journey-stop').last()).toHaveText(target);
  await expect(journey.getByRole('status')).toHaveText(t.journey.done);

  // Everything is sized for the room, and the controls are on the first screen.
  await expect(journey.getByRole('button', { name: t.replay.restart })).toBeInViewport();
  await expect(journey.getByRole('button', { name: t.journey.close })).toBeInViewport();
  for (const testId of ['journey-name', 'journey-progress', 'journey-stop'])
    await expectAtLeast(screen, testId, 28);
  const bodySize = await pane
    .locator('.wiki-body')
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(bodySize).toBeGreaterThanOrEqual(24);
  await expectNoSideScroll(screen);

  // "Putar ulang" starts again from the start article; "Tutup" returns to the route replay.
  await journey.getByRole('button', { name: t.replay.restart }).click();
  await expect(title).toHaveText('Alfa');
  await journey.getByRole('button', { name: t.journey.close }).click();
  await expect(journey).toHaveCount(0);
  await expect(replay).toBeVisible();
  await expect(lane('Bimo').getByRole('button', { name: t.journey.watch })).toBeFocused();
  await expect(screen.getByRole('button', { name: t.result.next })).toBeInViewport();

  // Leaving the round result closes an open journey.
  await lane('Bimo').getByRole('button', { name: t.journey.watch }).click();
  await expect(title).toHaveText('Alfa');
  await screen.getByRole('button', { name: t.result.next }).click();
  await waitForPhase(screen, 'intro');
  await expect(screen.getByTestId('journey')).toHaveCount(0);
});
