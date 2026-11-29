import { expect, test } from '@playwright/test';
import { DRIVERS } from '../apps/server/src/cli/demo-data';
import { towerAt, type TowerLog } from '../packages/core/src/state/towersync';

// Finding the stream's delay from a picture of the broadcast's timing tower, on the simulated
// live demo session (see e2e/serve.mjs). The picture is drawn here from live timing a little
// while back, as a TV running behind would show it, and given to the dashboard as a photo.

test('a photo of the timing tower gives the stream delay', async ({ page }) => {
  // The field has to spread out first: gaps of a few tenths fit too many moments.
  test.setTimeout(150_000);
  await page.goto('/');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await page.getByTestId('sync-button').click();
  const scan = page.getByTestId('tower-scan');
  await expect(scan).toBeVisible();

  // Once the race is under way and the tower shows gaps that tell moments apart.
  const BEHIND_MS = 20_000;
  let log: TowerLog | undefined;
  await expect
    .poll(
      async () => {
        log = (await (await page.request.get('/api/live/tower-log')).json()) as TowerLog;
        return towerAt(log, log.to - BEHIND_MS).filter((r) => r.int !== null && r.int >= 500).length;
      },
      { timeout: 100_000, intervals: [2000] },
    )
    .toBeGreaterThanOrEqual(6);
  const tla = Object.fromEntries(DRIVERS.map((d) => [d.num, d.tla]));
  const rows = towerAt(log!, log!.to - BEHIND_MS).map((r) => ({
    pos: String(r.pos),
    tla: tla[r.num]!,
    time: r.pos === 1 ? 'Interval' : r.int === null ? '' : `+${(Math.floor(r.int / 100) / 10).toFixed(1)}`,
  }));
  expect(rows).toHaveLength(10);

  // A broadcast frame: the tower on the left, light text on dark, over a picture of the race.
  const png = await page.evaluate((lines) => {
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#3d5c45';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#15151e';
    ctx.fillRect(30, 60, 230, 40 + lines.length * 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('LAP 12/30', 70, 90);
    lines.forEach((l, i) => {
      const y = 134 + i * 34;
      ctx.fillText(l.pos, 42, y);
      ctx.fillText(l.tla, 80, y);
      ctx.fillText(l.time, 160, y);
    });
    return c.toDataURL('image/png').split(',')[1]!;
  }, rows);

  await page
    .getByTestId('tower-scan-photo')
    .setInputFiles({ name: 'tv.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });

  const use = scan.getByRole('button', { name: /^Use .* s$/ });
  await expect(use).toBeVisible({ timeout: 45_000 });
  // The delays that fit the photo include the one it was drawn at, plus the moment it took to get
  // here: the simulation runs ten times faster than real time.
  const status = scan.getByTestId('tower-scan-status');
  const from = Number(await status.getAttribute('data-from'));
  const to = Number(await status.getAttribute('data-to'));
  expect(from).toBeLessThanOrEqual(BEHIND_MS);
  expect(to).toBeGreaterThanOrEqual(BEHIND_MS);
  expect(to).toBeLessThan(BEHIND_MS + 60_000);
  const shown = (await use.textContent())!.replace(/^Use /, '');
  await use.click();
  await expect(page.getByTestId('sync-delay')).toHaveText(shown);
});

test('scanning says what it needs', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('sync-button').click();
  const scan = page.getByTestId('tower-scan');
  // A picture without a tower in it.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#3d5c45';
    ctx.fillRect(0, 0, 640, 360);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page
    .getByTestId('tower-scan-photo')
    .setInputFiles({ name: 'tv.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(scan.getByTestId('tower-scan-status')).toHaveText(/No timing tower/, { timeout: 45_000 });
});
