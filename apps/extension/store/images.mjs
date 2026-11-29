// The Chrome Web Store listing's images, from the extension and the dashboard as they are: two
// screenshots (1280×800) and the small promo tile (440×280), as JPEG (the store takes no alpha).
// Run from the repository's root after `pnpm build`: node apps/extension/store/images.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '../../..');
const built = path.join(root, 'apps/extension/dist/chrome');
const out = import.meta.dirname;
const port = 3290;
const dashboard = `http://localhost:${port}`;

const mark = await fs.readFile(path.join(root, 'apps/web/src/components/ui/Mark.tsx'), 'utf8');
const [, viewBox] = /MARK_VIEWBOX = '([^']+)'/.exec(mark);
const [, d] = /MARK_PATH =\s*'([^']+)'/.exec(mark);
const [, transform] = /MARK_TRANSFORM = '([^']+)'/.exec(mark);

// The dashboard of the end-to-end tests: the demo sessions, admin token e2e-admin.
const server = spawn(process.execPath, [path.join(root, 'e2e/serve.mjs'), String(port)], {
  stdio: 'ignore',
  detached: true,
});
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-store-'));
try {
  for (let i = 0; ; i++) {
    if (
      await fetch(`${dashboard}/api/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 100) throw new Error('the dashboard did not start');
    await new Promise((r) => setTimeout(r, 300));
  }
  // The listing is in English, but Chromium shows extensions in the system's language (on macOS it
  // ignores --lang). A copy with English as its only language shows English everywhere.
  const extension = path.join(dir, 'extension');
  await fs.cp(built, extension, { recursive: true });
  for (const locale of await fs.readdir(path.join(extension, '_locales')))
    if (locale !== 'en') await fs.rm(path.join(extension, '_locales', locale), { recursive: true });
  const browser = await chromium.launchPersistentContext(path.join(dir, 'profile'), {
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'dark',
    locale: 'en-GB',
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;

  // Set up as a user would, then signed in on formula1.com with a token good for four weeks.
  const options = await browser.newPage();
  await options.goto(`chrome-extension://${id}/options.html`);
  await options.getByLabel('Address').fill(dashboard);
  await options.getByLabel('Admin token (ADMIN_TOKEN on the server)').fill('e2e-admin');
  await options.getByRole('button', { name: 'Connect' }).click();
  await options.getByText('Connected').waitFor();
  const exp = Math.floor((Date.now() + 28 * 86400_000) / 1000);
  const payload = Buffer.from(JSON.stringify({ exp, SubscribedProduct: 'F1 TV Access' })).toString(
    'base64url',
  );
  await browser.addCookies([
    {
      name: 'login-session',
      value: encodeURIComponent(JSON.stringify({ data: { subscriptionToken: `e30.${payload}.c2ln` } })),
      domain: '.formula1.com',
      path: '/',
      secure: true,
    },
  ]);
  await options.getByTestId('dashboard-token').getByText('Valid until').waitFor();
  await options.screenshot({ path: path.join(out, 'screenshot-settings.jpg'), type: 'jpeg', quality: 92 });

  // The popup, over the dashboard's token settings, where it opens from the toolbar.
  const popup = await browser.newPage();
  await popup.setViewportSize({ width: 420, height: 600 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup.getByText('Valid until').first().waitFor();
  const popupShot = await popup.locator('body').screenshot();
  const page = await browser.newPage();
  await page.goto(`${dashboard}/settings`);
  await page.getByRole('radio', { name: 'English' }).click();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'F1 TV token' })
    .click();
  await page.getByText('Valid until').first().waitFor();
  const back = await page.screenshot();
  await page.setContent(`<body style="margin:0;width:1280px;height:800px;position:relative;overflow:hidden">
    <img src="data:image/png;base64,${back.toString('base64')}" style="filter:brightness(.55)">
    <img src="data:image/png;base64,${popupShot.toString('base64')}"
      style="position:absolute;top:24px;right:48px;border-radius:10px;box-shadow:0 18px 50px #000c">
  </body>`);
  await page.screenshot({ path: path.join(out, 'screenshot-popup.jpg'), type: 'jpeg', quality: 92 });

  // The small promo tile: the mark and the name.
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`<body style="margin:0;width:440px;height:280px;display:flex;flex-direction:column;
      align-items:center;justify-content:center;gap:18px;background:#15151e;color:#fff;
      font:700 34px/1 system-ui,sans-serif">
    <svg viewBox="${viewBox}" width="120"><path d="${d}" transform="${transform}" fill="#e10600" fill-rule="evenodd"/></svg>
    <div>Gapline token</div>
    <div style="font-weight:500;font-size:17px;color:#b9b9c6">Your F1 TV token, to your own dashboard</div>
  </body>`);
  await page.screenshot({ path: path.join(out, 'promo-small.jpg'), type: 'jpeg', quality: 92 });
  await browser.close();
} finally {
  process.kill(-server.pid);
  await fs.rm(dir, { recursive: true, force: true });
}
