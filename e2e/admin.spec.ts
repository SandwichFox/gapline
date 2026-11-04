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
