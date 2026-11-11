import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';

// Dashboard additions on the synthetic "Demo Grand Prix" (see e2e/serve.mjs).

async function addPanel(page: Page, name: string) {
  const toolbar = page.getByTestId('layout-toolbar');
  await toolbar.getByRole('button', { name: 'Customise' }).click();
  await toolbar.getByText(/^Panels \(/).click();
  await toolbar.getByLabel(name, { exact: true }).check();
  await toolbar.getByRole('button', { name: 'Done' }).click();
}

test('pit stops show the lane and stop averages, also by team', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=15');
  const avg = page.getByTestId('pit-avg');
  await expect(page.getByTestId('pit-lane-avg')).toHaveText('21.0');
  await expect(page.getByTestId('pit-stop-avg')).toHaveText(/^\d\.\d\d$/);
  await avg.getByRole('button', { name: 'By team' }).click();
  await expect(page.getByTestId('pit-teams').locator('tbody tr')).toHaveCount(5);
});

test('the header says when the race is expected to end', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=5');
  // Twenty laps at the leader's pace, well before the two-hour clock.
  await expect(page.getByTestId('session-end')).toHaveText(/^~\d{2}:\d{2}$/);
});

test('driver and starting grid panels', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=6');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await addPanel(page, 'Starting grid');
  const slots = page.getByTestId('grid-slot');
  await expect(slots).toHaveCount(10);
  await expect(slots.first()).toHaveAttribute('data-driver', 'RIV');
  await addPanel(page, 'Driver');
  const panel = page.getByTestId('driver-panel');
  await panel.getByLabel('Choose a driver').selectOption({ label: 'DUB' });
  await expect(panel.getByTestId('driver-header')).toContainText('DUBOIS');
  // The choice is the dashboard's selection: the grid highlights the same car.
  await expect(page.locator('[data-testid=grid-slot][data-driver=DUB]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a stored replay can be downloaded', async ({ page, request }) => {
  const res = await request.get('/api/replays/demo-race/download');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-disposition']).toMatch(
    /^attachment; filename="gapline_2026_.*demo-race.*\.ndjson\.gz"$/,
  );
  const first = JSON.parse(
    gunzipSync(await res.body())
      .toString('utf8')
      .split('\n')[0]!,
  );
  expect(first).toHaveProperty('topic');

  await page.goto('/replays?year=2026');
  const link = page.getByTestId('replay-download').first();
  await expect(link).toHaveAttribute('href', /\/api\/replays\/demo-[\w-]+\/download$/);
});

test('layouts can be saved under a name, and the dashboard goes fullscreen', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=3');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await page.keyboard.press('4');
  const menu = page.getByTestId('user-presets');
  await menu.locator('summary').click();
  await menu.getByLabel('Name for the current layout').fill('Sofa');
  await menu.getByRole('button', { name: 'Save' }).click();
  await expect(menu.locator('summary')).toHaveText('Sofa');

  // Back to the race layout, then key 7, the first saved layout, after a reload: Minimal's 4 panels.
  const panels = page.getByTestId('dashboard-grid').locator('section[data-testid^=panel-]');
  await page.keyboard.press('1');
  await expect(panels).toHaveCount(13);
  await page.reload();
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await page.keyboard.press('7');
  await expect(menu.locator('summary')).toHaveText('Sofa');
  await expect(panels).toHaveCount(4);

  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  const nav = page.getByRole('navigation', { name: 'Pages' });
  await expect(nav).toBeHidden();
  await page.keyboard.press('f');
  await expect(nav).toBeVisible();
});

test('the track map marks the line and the selected driver’s mini-sectors', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=6&drivers=RIV');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('sf-marker')).toHaveCount(1);
  // Seven mini-sectors per sector, at the demo track's own boundaries.
  await expect(map.getByTestId('mini-sector')).toHaveCount(21);
  await expect(map.getByTestId('mini-sector-legend')).toContainText('RIV');
  await expect(map.getByTestId('mini-sector-legend')).not.toContainText('approx.');
  // The demo race has car positions now: the dots are drawn.
  await page.getByTestId('play-toggle').click();
  await expect(
    map.locator('g[style*="cursor: pointer"]:not([style*="display: none"])').first(),
  ).toBeVisible();
});
