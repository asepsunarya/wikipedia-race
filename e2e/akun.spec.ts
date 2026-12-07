import { t } from '../packages/client/src/text/id';
import { waitForPhase } from './helpers/play';
import { createRoom, joinRoom, twoPlayers } from './helpers/session';
import { expect, test } from './helpers/test';

test('without the Google client there is no sign-in anywhere, and the game plays as before', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayers(browser);
  const me = host.waitForResponse((response) => response.url().endsWith('/api/me'));
  await host.goto('./');
  expect(await (await me).json()).toEqual({
    user: null,
    signInAvailable: false,
    themesAvailable: true,
  });
  await expect(host.getByRole('button', { name: t.home.create })).toBeVisible();
  await expect(host.getByTestId('account')).toHaveCount(0);
  await expect(host.getByText(t.account.signIn)).toHaveCount(0);

  for (const path of ['auth/google', 'auth/google/callback?code=c&state=s'])
    expect((await host.request.get(path, { maxRedirects: 0 })).status()).toBe(404);
  const logout = await host.request.post('auth/logout', { headers: { 'X-Wiki-Sprint': '1' } });
  expect(logout.status()).toBe(404);
  expect((await host.request.get('api/history')).status()).toBe(401);

  const { inviteUrl } = await createRoom(host, 'Rani');
  await joinRoom(guest, inviteUrl, 'Bimo');
  await expect(guest.getByTestId('account')).toHaveCount(0);
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (const page of [host, guest]) await waitForPhase(page, 'playing');
});

test('a signed-in visitor sees their name, gets their given name offered, and joins by invite', async ({
  browser,
}) => {
  const [host, guest] = await twoPlayers(browser);
  const { inviteUrl } = await createRoom(host, 'Rani');
  // The server of this suite cannot sign anyone in; its answer is replaced to show the page
  // a signed-in visitor gets. The sign-in round trip itself is covered by the server tests.
  await guest.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        user: { id: 'u1', name: 'Bimo Santoso', givenName: 'Bimo', picture: null },
        signInAvailable: true,
      },
    }),
  );
  await guest.goto(inviteUrl);
  await expect(guest.getByTestId('account')).toContainText('Bimo Santoso');
  await expect(guest.getByRole('button', { name: t.account.signOut })).toBeVisible();
  await expect(guest.getByLabel(t.home.nameLabel)).toHaveValue('Bimo');
  await guest.getByRole('button', { name: t.home.join }).click();
  for (const page of [host, guest])
    await expect(page.getByTestId('player')).toContainText(['Rani', 'Bimo']);
});
