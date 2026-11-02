import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium, expect, test } from '@playwright/test';

// Renewing the F1 TV token: with the bookmark on formula1.com, or by itself with the browser
// extension. One at a time, as both change the server's token.
test.describe.configure({ mode: 'serial' });

const EXTENSION = path.resolve(import.meta.dirname, '../apps/extension/dist/chrome');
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
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'F1 TV token' })
    .click();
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
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'F1 TV token' })
    .click();
  const box = page.getByTestId('extension');
  await expect(box.locator('code')).toHaveText(baseURL!);
  // Chrome, Edge and Brave: its page on the Chrome Web Store, and a zip with the background as a
  // service worker for Developer mode.
  const listed = (await (await page.request.get('/downloads/extension.json')).json()).chromeWebStore;
  const chrome = box.getByRole('link', { name: 'Chrome, Edge, Brave' });
  await expect(chrome).toHaveAttribute('href', listed ?? '/downloads/gapline-extension-chrome.zip');
  const chromeZip = await page.request.get('/downloads/gapline-extension-chrome.zip');
  expect(JSON.parse(unzip(await chromeZip.body(), 'manifest.json')).background).toEqual({
    service_worker: 'background.js',
  });
  // Firefox: Mozilla's signed build, which Firefox installs from the link, where the build has it
  // for this version; the zip to sign otherwise.
  const offer = await (await page.request.get('/downloads/extension.json')).json();
  const firefox = box.getByRole('link', { name: /Firefox/ });
  await expect(firefox).toHaveAttribute('href', `/downloads/${offer.firefox}`);
  const firefoxFile = await page.request.get(`/downloads/${offer.firefox}`);
  const bytes = await firefoxFile.body();
  const manifest = JSON.parse(unzip(bytes, 'manifest.json'));
  expect(manifest.version).toBe(offer.version);
  expect(manifest.background).toEqual({ scripts: ['background.js'] });
  expect(manifest.browser_specific_settings.gecko.data_collection_permissions).toEqual({
    required: ['authenticationInfo'],
  });
  if (offer.signed) {
    expect(offer.firefox).toMatch(/\.xpi$/);
    expect(firefoxFile.headers()['content-type']).toBe('application/x-xpinstall');
    expect(unzip(bytes, 'META-INF/mozilla.rsa').length).toBeGreaterThan(0);
    await expect(firefox).not.toHaveAttribute('download');
    await expect(firefox).toContainText('Add to');
  } else await expect(firefox).toHaveAttribute('download');
  // Firefox users learn what matters: the version, signing, and the permission it asks for.
  await expect(box).toContainText('Needs Firefox 140 or newer');
  await expect(box).toContainText('authentication information');
  // The source with its build steps, which addons.mozilla.org asks for, is there without a link.
  const source = (await page.request.get('/downloads/gapline-extension-source.zip')).body();
  expect(unzip(await source, 'README.md')).toContain('pnpm build');
  expect(unzip(await source, 'apps/extension/build.mjs')).toContain('esbuild');
});

test('once on the Chrome Web Store, the settings offer to add it to Chrome from there', async ({ page }) => {
  const listing = 'https://chromewebstore.google.com/detail/f1-dash-token/abcdefghijklmnopabcdefghijklmnop';
  await page.route('/downloads/extension.json', async (route) => {
    const offer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...offer, chromeWebStore: listing } });
  });
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'English' }).click();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'F1 TV token' })
    .click();
  const box = page.getByTestId('extension');
  const chrome = box.getByTestId('extension-chrome');
  await expect(chrome).toHaveAttribute('href', listing);
  await expect(chrome).toHaveAttribute('target', '_blank');
  await expect(chrome).not.toHaveAttribute('download');
  await expect(chrome).toContainText('Add to');
  await expect(box).toContainText('click Add to Chrome');
  // The zip stays, for Developer mode.
  await expect(box.getByRole('link', { name: 'the zip' })).toHaveAttribute(
    'href',
    '/downloads/gapline-extension-chrome.zip',
  );
});

test('the browser extension sends each new F1 TV token to the dashboard', async ({ request, baseURL }) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-extension-'));
  const browser = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  const expiry = async () => (await (await request.get('/api/status')).json()).token.expiresAt;
  try {
    const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'));
    // Extension UI uses the OS language, independently of Playwright's page locale.
    const message = (key: string, substitutions: string[] = []) =>
      worker.evaluate(
        ({ key, substitutions }) =>
          (
            globalThis as unknown as {
              chrome: { i18n: { getMessage(key: string, substitutions: string[]): string } };
            }
          ).chrome.i18n.getMessage(key, substitutions),
        { key, substitutions },
      );
    const badge = () =>
      worker.evaluate(() =>
        (globalThis as unknown as { chrome: ExtensionApi }).chrome.action.getBadgeText({}),
      );

    // Installed, it opens its settings: the dashboard's address and the admin token.
    await expect.poll(() => browser.pages().some((p) => p.url().endsWith('/options.html'))).toBe(true);
    const options = browser.pages().find((p) => p.url().endsWith('/options.html'))!;
    await expect(options.getByText(await message('problem_setup_below'))).toBeVisible();
    await options.getByLabel(await message('setup_address')).fill(baseURL!);
    await options.getByLabel(await message('setup_admin')).fill('wrong');
    await options.getByRole('button', { name: await message('setup_connect') }).click();
    await expect(options.getByTestId('setup')).toContainText(await message('problem_adminWrong'));
    await options.getByLabel(await message('setup_admin')).fill('e2e-admin');
    await options.getByRole('button', { name: await message('setup_connect') }).click();
    await expect(options.getByTestId('setup')).toContainText(await message('setup_connected', [baseURL!]));
    await expect(options.getByTestId('dashboard-token')).toContainText(await message('token_none'));
    await expect(options.getByTestId('browser-token')).toContainText(await message('signed_out'));
    await expect.poll(badge).toBe('!');

    // Signing in on formula1.com: the token goes to the dashboard at once. It runs out in a few
    // hours, so the extension asks to sign in again.
    const soon = Date.now() + 3 * 3600_000;
    await browser.addCookies([session(jwt(soon))]);
    await expect.poll(expiry).toBe(Math.floor(soon / 1000) * 1000);
    await expect(options.getByTestId('status')).toContainText(await message('renew'));
    await expect.poll(badge).toBe('!');

    // Signing in again: the new token replaces it, and all is well.
    const later = Date.now() + 4 * 86400_000;
    await browser.addCookies([session(jwt(later))]);
    await expect.poll(expiry).toBe(Math.floor(later / 1000) * 1000);
    await expect(options.getByTestId('dashboard-token')).toContainText(
      (await message('token_valid', [''])).trim(),
    );
    await expect(options.getByTestId('status')).not.toContainText(await message('renew'));
    await expect.poll(badge).toBe('');
  } finally {
    await browser.close();
    await fs.rm(dir, { recursive: true, force: true });
    expect((await request.delete('/api/admin/f1tv-token', { headers: ADMIN })).ok()).toBe(true);
  }
});

/** A file from a zip, found through the zip's central directory. */
function unzip(zip: Buffer, name: string): string {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString('utf8', at + 46, at + 46 + nameLength) === name) {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + zip.readUInt32LE(at + 20));
      return (zip.readUInt16LE(at + 10) === 8 ? zlib.inflateRawSync(data) : data).toString();
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`${name} is not in the zip`);
}
