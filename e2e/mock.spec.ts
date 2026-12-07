import { newPlayerPage } from './helpers/session';
import { expect, test } from './helpers/test';

const PARSE_ALFA =
  'https://id.wikipedia.org/w/api.php?action=parse&page=Alfa&prop=text%7Cdisplaytitle&redirects=1&format=json&formatversion=2&origin=*&maxage=3600&smaxage=3600';

test('the page fixture answers Wikipedia from the mock graph', async ({ page }) => {
  await page.goto('./');
  const title = await page.evaluate(async (url) => {
    const answer = await fetch(url, { headers: { 'Api-User-Agent': 'WikiSprint/1.0 (test)' } });
    return ((await answer.json()) as { parse: { title: string } }).parse.title;
  }, PARSE_ALFA);
  expect(title).toBe('Alfa');
});

test('a context made by a helper answers Wikipedia from the mock graph', async ({ browser }) => {
  const page = await newPlayerPage(browser);
  await page.goto('./');
  const status = await page.evaluate(async (url) => (await fetch(url)).status, PARSE_ALFA);
  expect(status).toBe(200);
});

test('a request to any other outside host fails the test', async ({ page }) => {
  test.fail(true, 'the outside-request guard must fail a test that leaks a request');
  await page.goto('./');
  await page.evaluate(() => fetch('https://example.com/').catch(() => null));
});
