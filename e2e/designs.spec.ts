import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// Custom designs: from the test server's designs folder (DATA_DIR/designs) and uploaded in the
// browser; each needs the user's yes once, is marked unofficial, and `?design=f1` turns it off.
const DESIGNS = path.resolve(import.meta.dirname, '.data', 'designs');

test.beforeAll(async () => {
  await fs.mkdir(DESIGNS, { recursive: true });
  await fs.writeFile(
    path.join(DESIGNS, 'e2e-midnight.css'),
    `/*
 * @name E2E Midnight
 * @author Tests
 * @base broadcast
 */
:root[data-custom-design] body { outline: 3px solid rgb(1, 2, 3); }`,
  );
  await fs.writeFile(path.join(DESIGNS, 'e2e-leaky.css'), 'a { background: url(https://example.com/x.png) }');
});

test('a design from the server: asked for once, marked unofficial, off with ?design=f1', async ({ page }) => {
  await page.goto('/settings#appearance');
  const root = page.locator('html');
  const designs = page.getByTestId('custom-designs');
  const midnight = designs.locator('[data-key="server:e2e-midnight"]');
  await expect(midnight).toContainText('E2E Midnight');
  await expect(midnight).toContainText('Unofficial');
  await expect(midnight).toContainText('over Broadcast');
  // One that would load from elsewhere is listed with why, and can't be chosen.
  const leaky = designs.locator('[data-key="server:e2e-leaky"]');
  await expect(leaky).toContainText("Can't be used");
  await expect(leaky.getByRole('button', { name: 'Use' })).toBeDisabled();

  // Choosing it asks first; cancelling leaves the design as it was.
  await midnight.getByRole('button', { name: 'Use' }).click();
  const consent = page.getByRole('dialog', { name: 'Use an unofficial design?' });
  await expect(consent).toContainText('not made or checked by Gapline');
  await consent.getByRole('button', { name: 'Cancel' }).click();
  await expect(root).not.toHaveAttribute('data-custom-design');

  await midnight.getByRole('button', { name: 'Use' }).click();
  await consent.getByRole('button', { name: 'Use this design' }).click();
  await expect(root).toHaveAttribute('data-custom-design', 'server:e2e-midnight');
  // Laid over the design it names.
  await expect(root).toHaveAttribute('data-design', 'broadcast');
  await expect(page.locator('body')).toHaveCSS('outline-color', 'rgb(1, 2, 3)');
  await expect(page.getByTestId('custom-design-active')).toContainText('E2E Midnight');
  // The built-in designs are no longer the one chosen.
  await expect(page.getByTestId('design-picker').getByRole('radio', { name: 'Broadcast' })).toHaveAttribute(
    'aria-checked',
    'false',
  );

  // Kept across reloads; the address turns it off again and leaves itself clean.
  await page.reload();
  await expect(page.locator('body')).toHaveCSS('outline-color', 'rgb(1, 2, 3)');
  await page.goto('/home?design=f1');
  await expect(root).not.toHaveAttribute('data-custom-design');
  await expect(root).not.toHaveAttribute('data-design');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator('#gapline-custom-design')).toHaveCount(0);
});

test('a design uploaded in the browser, refused when it would load from elsewhere', async ({ page }) => {
  await page.goto('/settings#appearance');
  const designs = page.getByTestId('custom-designs');
  const file = page.getByTestId('custom-design-file');
  const message = page.getByTestId('custom-design-message');

  await file.setInputFiles({
    name: 'leaky.css',
    mimeType: 'text/css',
    buffer: Buffer.from('@\\69mport "https://example.com/x.css";'),
  });
  await expect(message).toContainText('@import');
  await expect(designs.locator('[data-key^="local:"]')).toHaveCount(0);

  await file.setInputFiles({
    name: 'paddock-night.css',
    mimeType: 'text/css',
    buffer: Buffer.from(
      '/* @name Paddock Night */\n:root[data-custom-design] body { outline: 2px solid rgb(4, 5, 6); }',
    ),
  });
  await expect(message).toContainText('Added Paddock Night');
  const mine = designs.locator('[data-key="local:paddock-night"]');
  await expect(mine).toContainText('over F1');
  await mine.getByRole('button', { name: 'Use' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use this design' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-custom-design', 'local:paddock-night');
  await expect(page.locator('body')).toHaveCSS('outline-color', 'rgb(4, 5, 6)');

  // Removing the design in use turns it off.
  await mine.getByRole('button', { name: 'Remove Paddock Night' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-custom-design');
  await expect(page.locator('#gapline-custom-design')).toHaveCount(0);
});
