import { expect, test } from '@playwright/test';

// The admin page: reached from the settings, asks for the admin token once, then shows the
// server's status, storage, webhooks and maintenance.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('gapline.settings'))
      localStorage.setItem('gapline.settings', JSON.stringify({ state: { language: 'en' }, version: 3 }));
  });
});

test('the admin page asks for the admin token and shows the server', async ({ page }) => {
  await page.goto('/settings#about');
  await page.getByTestId('admin-link').click();
  await expect(page).toHaveURL(/\/admin$/);

  const login = page.getByTestId('admin-login');
  await login.getByRole('textbox', { name: 'Admin token' }).fill('wrong');
  await login.getByRole('button', { name: 'Continue' }).click();
  await expect(login.getByRole('status')).toHaveText('The admin token is wrong.');
  await login.getByRole('textbox', { name: 'Admin token' }).fill('e2e-admin');
  await login.getByRole('button', { name: 'Continue' }).click();

  const status = page.getByTestId('admin-status');
  await expect(status).toContainText('simulate:demo-race');
  await expect(page.getByTestId('admin-token-left')).toHaveText('No F1 TV token set');
  await expect(status).toContainText('F1 25 telemetry');
  // The server's settings, without the secrets' values.
  await status.getByText('Show settings').click();
  const config = page.getByTestId('admin-config');
  await expect(config).toContainText('LIVE_SOURCE');
  await expect(config).toContainText('ADMIN_TOKEN');
  await expect(config).toContainText('set');
  await expect(config).not.toContainText('e2e-admin');

  await expect(page.getByTestId('admin-storage-bar')).toBeVisible();
  await expect(page.getByTestId('admin-storage')).toContainText('Sessions');

  // The simulated live source has no F1 connection to renew.
  const maintenance = page.getByTestId('admin-maintenance');
  await expect(maintenance.getByRole('button', { name: 'Reconnect' })).toBeDisabled();
  page.once('dialog', (d) => void d.accept());
  await maintenance.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByTestId('admin-caches-message')).toContainText('Caches cleared');

  // Asked once: a reload goes straight to the cards; signing out asks again.
  await page.reload();
  await expect(page.getByTestId('admin-status')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('admin-login')).toBeVisible();
});

test('the admin page lists every webhook, tests and deletes it', async ({ page }) => {
  const created = await page.request.post('/api/webhooks', {
    headers: { authorization: 'Bearer e2e-admin' },
    data: {
      name: 'Admin hook',
      format: 'json',
      target: 'http://127.0.0.1:9/hook',
      prefs: { kinds: ['red'], drivers: [], lang: 'en', delayMs: 0 },
      results: false,
    },
  });
  expect(created.ok()).toBe(true);

  await page.goto('/admin');
  await page.getByTestId('admin-login').getByRole('textbox', { name: 'Admin token' }).fill('e2e-admin');
  await page.getByRole('button', { name: 'Continue' }).click();
  const hook = page.getByTestId('admin-webhook').filter({ hasText: 'Admin hook' });
  await expect(hook).toContainText('JSON');
  await expect(hook).toContainText('Nothing sent yet');

  // Nothing listens there: the test fails and says so.
  await hook.getByRole('button', { name: 'Send a test' }).click();
  await expect(hook.getByTestId('admin-webhook-message')).toBeVisible();
  await expect(hook).toContainText('Failed');

  page.once('dialog', (d) => void d.accept());
  await hook.getByRole('button', { name: 'Delete' }).click();
  await expect(hook).toHaveCount(0);
});

test('the F1 25 card switches the UDP port and changes it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gapline.admin', 'e2e-admin'));
  // The server's real settings are shown; changes go to a stand-in, so other tests keep the port.
  const sent: unknown[] = [];
  let view: Record<string, unknown> | undefined;
  await page.route('/api/admin/game', async (route) => {
    const req = route.request();
    if (!view) view = (await (await route.fetch()).json()) as Record<string, unknown>;
    if (req.method() === 'PUT') {
      const change = req.postDataJSON() as Record<string, unknown>;
      sent.push(change);
      const settings = { ...(view.settings as object), ...change } as Record<string, unknown>;
      view = {
        ...view,
        settings,
        custom: true,
        status: {
          ...(view.status as object),
          udp: settings.udp,
          listening: settings.udp,
          port: settings.port,
        },
      };
    }
    await route.fulfill({ json: view });
  });
  await page.goto('/admin');
  const card = page.getByTestId('admin-game');
  await expect(card.getByRole('switch', { name: /Game telemetry/ })).toBeChecked();
  const udp = card.getByRole('switch', { name: /UDP port open/ });
  await expect(udp).toBeChecked();
  await expect(card.getByTestId('admin-game-udp-state')).toContainText('Listening on UDP port');

  await udp.click();
  await expect(udp).not.toBeChecked();
  await expect(card.getByTestId('admin-game-udp-state')).toHaveText('UDP port closed. Only relays can send.');
  await udp.click();
  await card.getByRole('spinbutton', { name: 'UDP port' }).fill('20800');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByRole('status')).toHaveText('UDP port 20800 saved.');
  expect(sent).toEqual([{ udp: false }, { udp: true }, { port: 20800 }]);
  await expect(card.getByTestId('admin-game-reset')).toBeVisible();
});
