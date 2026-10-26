import { expect, test } from '@playwright/test';

// The analysis pages on the stored demo race (see e2e/serve.mjs).

test('lap times: evolution, consistency and the fastest laps', async ({ page }) => {
  await page.goto('/analysis/laps?year=2026&session=demo-race');
  const analysis = page.getByTestId('lap-analysis');
  await expect(analysis.getByTestId('lap-evolution')).toBeVisible();
  // The top five by position are chosen; the box plot ranks them by median lap.
  await expect(analysis.getByTestId('box-row')).toHaveCount(5);
  await expect(analysis.getByTestId('fastest-laps').locator('tbody tr')).toHaveCount(10);
  await analysis.getByRole('button', { name: 'All' }).click();
  await expect(analysis.getByTestId('box-row')).toHaveCount(10);
});

test('telemetry: several laps over the lap distance', async ({ page }) => {
  await page.goto('/analysis/telemetry?year=2026&session=demo-race');
  const analysis = page.getByTestId('telemetry-analysis');
  await expect(analysis.getByTestId('telemetry-pick')).toHaveCount(2);
  await expect(analysis.getByTestId('telemetry-speed')).toBeVisible();
  await analysis.getByRole('button', { name: 'Add a lap' }).click();
  await expect(analysis.getByTestId('telemetry-pick')).toHaveCount(3);
  for (const channel of ['delta', 'rpm', 'gLong', 'gLat'])
    await expect(analysis.getByTestId(`telemetry-${channel}`)).toBeVisible();
  // The demo track is flat: no elevation chart.
  await expect(analysis.getByTestId('telemetry-elevation')).toHaveCount(0);
  // The tab keeps the session.
  await page.getByRole('link', { name: 'Lap times' }).click();
  await expect(page).toHaveURL(/\/analysis\/laps\?.*session=demo-race/);
});
