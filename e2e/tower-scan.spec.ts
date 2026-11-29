import { expect, test, type Page } from '@playwright/test';
import { DRIVERS } from '../apps/server/src/cli/demo-data';

// Finding the stream's delay by scanning the broadcast's timing tower, on the simulated live demo
// session (see e2e/serve.mjs). The camera is a stand-in: a canvas playing a "TV" that shows the
// tower as live timing had it a while back, redrawn as the race goes on.

/** How far behind live timing the stand-in TV runs, on the session's clock. */
const BEHIND_MS = 20_000;

/** Replaces the camera with the stand-in TV; `tower: false` films a picture without a tower. */
async function fakeCamera(page: Page, tower: boolean) {
  await page.addInitScript(
    ({ tla, behind, tower, laps }) => {
      type Track = [number, number | null][];
      type Log = { to: number; drivers: Record<string, { pos: Track; int: Track }>; laps?: Track };
      const at = (track: Track, t: number) => {
        let v: number | null = null;
        for (const [ts, x] of track) if (ts <= t) v = x;
        return v;
      };
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d')!;
      let log: Log | undefined;
      const poll = async () => {
        try {
          log = (await (await fetch('/api/live/tower-log')).json()) as Log;
        } catch {
          // Not yet.
        }
      };
      const draw = () => {
        ctx.fillStyle = '#3d5c45';
        ctx.fillRect(0, 0, 1280, 720);
        if (!tower || !log) return;
        const t = log.to - behind;
        const rows = Object.entries(log.drivers)
          .map(([num, d]) => ({ num, pos: at(d.pos, t), int: at(d.int, t) }))
          .filter((r) => r.pos !== null)
          .sort((a, b) => a.pos! - b.pos!);
        ctx.fillStyle = '#15151e';
        ctx.fillRect(30, 60, 230, 40 + rows.length * 34);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px sans-serif';
        const lap = log.laps ? at(log.laps, t) : null;
        if (lap !== null) ctx.fillText(`LAP ${lap}/${laps}`, 70, 92);
        rows.forEach((r, i) => {
          const y = 134 + i * 34;
          ctx.fillText(String(r.pos), 42, y);
          ctx.fillText(tla[r.num] ?? '', 80, y);
          if (i > 0 && r.int !== null) ctx.fillText(`+${(Math.floor(r.int / 100) / 10).toFixed(1)}`, 160, y);
        });
      };
      setInterval(() => void poll(), 300);
      setInterval(draw, 100);
      navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(10);
    },
    { tla: Object.fromEntries(DRIVERS.map((d) => [d.num, d.tla])), behind: BEHIND_MS, tower, laps: 20 },
  );
}

const delayShown = async (page: Page) =>
  Number((await page.getByTestId('sync-delay').textContent())?.replace(' s', '')) * 1000;

test('scanning the TV finds the delay and applies it', async ({ page }) => {
  // The field has to spread out first: gaps of a few tenths fit too many moments.
  test.setTimeout(180_000);
  await fakeCamera(page, true);
  await page.goto('/');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await page.getByTestId('sync-button').click();
  await expect(page.getByTestId('sync-tab-scan')).toHaveAttribute('aria-selected', 'true');

  const scan = page.getByTestId('tower-scan');
  await scan.getByRole('button', { name: /camera/i }).click();
  // What the reader sees, boxed over the video.
  const overlay = scan.getByTestId('tower-scan-overlay');
  await expect(overlay.locator('rect').first()).toBeVisible({ timeout: 45_000 });
  await expect(overlay.getByText(/^LAP \d+$/)).toBeVisible();

  // Applied by itself once the pictures leave no doubt.
  await expect(scan.getByTestId('tower-scan-applied')).toBeVisible({ timeout: 150_000 });
  const delay = await delayShown(page);
  // Only roughly: the simulation runs ten times faster than real time, which neither the stand-in
  // TV (drawing from the log it fetched last) nor the browser's live clock (which runs at real
  // time between the server's clock messages) quite keeps up with. Live, both run at real time.
  expect(delay).toBeGreaterThanOrEqual(BEHIND_MS - 8000);
  expect(delay).toBeLessThanOrEqual(BEHIND_MS + 12_000);
});

test('scanning says when there is no tower in the picture', async ({ page }) => {
  await fakeCamera(page, false);
  await page.goto('/');
  await page.getByTestId('sync-button').click();
  const scan = page.getByTestId('tower-scan');
  await scan.getByRole('button', { name: /camera/i }).click();
  await expect(scan.getByTestId('tower-scan-status')).toHaveText(/No timing tower/, { timeout: 45_000 });
});

test('the races offer the lap counter by hand, and delays can be saved', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('sync-button').click();
  await page.getByTestId('sync-tab-manual').click();
  const dialog = page.getByTestId('broadcast-sync');
  await expect(dialog.getByText('Lap counter', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Session clock', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: /Lap went up/ }).click();
  await expect.poll(() => delayShown(page)).toBeGreaterThan(0);

  await page.getByTestId('sync-tab-saved').click();
  await dialog.getByLabel('Name, e.g. Sky DE').fill('Sky');
  await dialog.getByRole('button', { name: /^Save .* s$/ }).click();
  await expect(dialog.getByText('Sky', { exact: true })).toBeVisible();
});
