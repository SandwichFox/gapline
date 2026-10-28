import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

// Renewing the F1 TV token: with the bookmark on formula1.com, or by itself with the browser
// extension. One at a time, as both change the server's token.
test.describe.configure({ mode: 'serial' });

const EXTENSION = path.resolve(import.meta.dirname, '../apps/extension/dist');
const ADMIN = { authorization: 'Bearer e2e-admin' };
/** What the tests use of the extension API, inside the extension. */
type ExtensionApi = { action: { getBadgeText(details: object): Promise<string> } };
const jwt = (expiresAt: number) =>
  `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(expiresAt / 1000), SubscribedProduct: 'F1 TV Access' })).toString('base64url')}.c2ln`;
const session = (token: string, domain = '.formula1.com') => ({
  name: 'login-session',
  value: encodeURIComponent(JSON.stringify({ data: { subscriptionToken: token } })),
  domain,
  path: '/',
  secure: true,
});

test('the bookmark hands a renewed F1 TV token to the settings', async ({ page, context }) => {
  const claims = {
    exp: Math.floor(Date.now() / 1000) + 4 * 86400,
    SubscribedProduct: 'F1 TV Access Monthly',
  };
  const token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.c2ln`;

  await page.goto('/settings');
  await page.getByRole('radio', { name: 'English' }).click();
  await page.getByLabel('Admin token (ADMIN_TOKEN on the server)').fill('e2e-admin');
  await page.getByLabel('Remember the admin token in this browser').check();
  const href = await page.getByTestId('bookmarklet').getByRole('link').getAttribute('href');
  expect(href).toMatch(/^javascript:/);

  // A stand-in for www.formula1.com with a logged-in session.
  await context.route('https://www.formula1.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><button id="bookmark">bookmark</button>',
    }),
  );
  // An old session's cookie can linger next to the new one; the newer token wins.
  const old = `e30.${Buffer.from(JSON.stringify({ ...claims, exp: claims.exp - 2 * 86400 })).toString('base64url')}.c2ln`;
  const cookie = (t: string, domain: string) => ({
    name: 'login-session',
    value: encodeURIComponent(JSON.stringify({ data: { subscriptionToken: t } })),
    domain,
    path: '/',
    secure: true,
  });
  await context.addCookies([cookie(old, 'www.formula1.com')]);
  await context.addCookies([cookie(token, '.formula1.com')]);
  const f1 = await context.newPage();
  const alerts: string[] = [];
  f1.on('dialog', (d) => {
    alerts.push(d.message());
    void d.dismiss();
  });
  await f1.goto('https://www.formula1.com/en');
  await f1.evaluate(
    (code) => {
      document.getElementById('bookmark')!.onclick = () => (0, eval)(code);
    },
    decodeURIComponent(href!.slice('javascript:'.length)),
  );
  const opened = context.waitForEvent('page');
  await f1.click('#bookmark');
  const settings = await opened;

  await expect(settings.getByTestId('token-message')).toContainText('Token from formula1.com saved');
  await expect(settings.getByText(/F1 TV Access Monthly token valid until/)).toBeVisible();
  await expect(settings).toHaveURL(/\/settings$/);
  expect(alerts).toEqual([]);
  const status = await (await settings.request.get('/api/status')).json();
  expect(status.token.expiresAt).toBe(claims.exp * 1000);

  const removed = await settings.request.delete('/api/admin/f1tv-token', {
    headers: { authorization: 'Bearer e2e-admin' },
  });
  expect(removed.ok()).toBe(true);
});

test('the settings offer the browser extension for this dashboard', async ({ page, baseURL }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'English' }).click();
  const box = page.getByTestId('extension');
  const link = box.getByRole('link', { name: 'Download the extension' });
  await expect(link).toHaveAttribute('href', '/downloads/f1-dash-extension.zip');
  await expect(box.locator('code')).toHaveText(baseURL!);
  const zip = await page.request.get('/downloads/f1-dash-extension.zip');
  expect(zip.ok()).toBe(true);
  const bytes = await zip.body();
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.includes('manifest.json')).toBe(true);
});

test('the browser extension sends each new F1 TV token to the dashboard', async ({ request, baseURL }) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'f1dash-extension-'));
  const browser = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  const expiry = async () => (await (await request.get('/api/status')).json()).token.expiresAt;
  try {
    const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'));
    const badge = () =>
      worker.evaluate(() =>
        (globalThis as unknown as { chrome: ExtensionApi }).chrome.action.getBadgeText({}),
      );

    // Installed, it opens its settings: the dashboard's address and the admin token.
    await expect.poll(() => browser.pages().some((p) => p.url().endsWith('/options.html'))).toBe(true);
    const options = browser.pages().find((p) => p.url().endsWith('/options.html'))!;
    await expect(options.getByText('Not set up yet')).toBeVisible();
    await options.getByLabel('Address').fill(baseURL!);
    await options.getByLabel('Admin token (ADMIN_TOKEN on the server)').fill('wrong');
    await options.getByRole('button', { name: 'Connect' }).click();
    await expect(options.getByTestId('setup')).toContainText('The admin token is wrong.');
    await options.getByLabel('Admin token (ADMIN_TOKEN on the server)').fill('e2e-admin');
    await options.getByRole('button', { name: 'Connect' }).click();
    await expect(options.getByTestId('setup')).toContainText(`Connected: new tokens go to ${baseURL}`);
    await expect(options.getByTestId('dashboard-token')).toContainText('No token');
    await expect(options.getByTestId('browser-token')).toContainText('Not signed in');
    await expect.poll(badge).toBe('!');

    // Signing in on formula1.com: the token goes to the dashboard at once. It runs out in a few
    // hours, so the extension asks to sign in again.
    const soon = Date.now() + 3 * 3600_000;
    await browser.addCookies([session(jwt(soon))]);
    await expect.poll(expiry).toBe(Math.floor(soon / 1000) * 1000);
    await expect(options.getByTestId('status')).toContainText('Time for a new token');
    await expect.poll(badge).toBe('!');

    // Signing in again: the new token replaces it, and all is well.
    const later = Date.now() + 4 * 86400_000;
    await browser.addCookies([session(jwt(later))]);
    await expect.poll(expiry).toBe(Math.floor(later / 1000) * 1000);
    await expect(options.getByTestId('dashboard-token')).toContainText('Valid until');
    await expect(options.getByTestId('status')).not.toContainText('Time for a new token');
    await expect.poll(badge).toBe('');
  } finally {
    await browser.close();
    await fs.rm(dir, { recursive: true, force: true });
    expect((await request.delete('/api/admin/f1tv-token', { headers: ADMIN })).ok()).toBe(true);
  }
});
