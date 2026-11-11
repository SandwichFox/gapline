import fs from 'node:fs/promises';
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
  // The figures: the session's fastest lap, as in the table.
  await expect(analysis.getByTestId('lap-figures')).toContainText(/Fastest lap\s*1:28\.836\s*RIV · lap 14/);
});

test('the session header: the weekend’s other sessions a click away, its replay and summary', async ({
  page,
}) => {
  await page.goto('/analysis/laps?year=2026&session=demo-race');
  const header = page.getByTestId('analysis-header');
  await expect(header).toContainText('Demo Grand Prix (synthetic)');
  await expect(header.getByRole('link', { name: 'Replay' })).toHaveAttribute('href', '/replays/demo-race');
  await expect(header.getByRole('link', { name: 'Summary' })).toHaveAttribute('href', '/summary/demo-race');
  await header.getByRole('button', { name: 'Qualifying' }).click();
  await expect(page).toHaveURL(/session=demo-quali/);
  await expect(header.getByRole('button', { name: 'Qualifying' })).toHaveAttribute('aria-pressed', 'true');
});

test('qualifying analysis shows the progression, margins and best sectors', async ({ page }) => {
  await page.goto('/analysis/laps?year=2026&session=demo-quali');
  const progression = page.getByTestId('quali-progression');
  await expect(progression.getByTestId('quali-parts')).toContainText('Q1');
  await expect(progression.getByTestId('quali-parts')).toContainText('Q2');
  await expect(progression.getByTestId('quali-parts')).toContainText('Q3');
  await expect(progression.getByTestId('quali-parts')).toContainText('First out');
  await expect(progression.getByTestId('quali-table')).toContainText('Ideal lap');
  await expect(progression.getByTestId('quali-table')).toContainText('Potential gain');
  await expect(progression.getByTestId('quali-table').locator('tbody tr')).toHaveCount(12);
});

test('telemetry: several laps over the lap distance', async ({ page }) => {
  await page.goto('/analysis/telemetry?year=2026&session=demo-race');
  const analysis = page.getByTestId('telemetry-analysis');
  await expect(analysis.getByTestId('telemetry-pick')).toHaveCount(2);
  await expect(analysis.getByTestId('telemetry-speed')).toBeVisible();
  // Each lap with its time, the second with its gap to the first, both with their top speed.
  const info = analysis.getByTestId('telemetry-lap-info');
  await expect(info.nth(0)).toContainText(/1:28\.836\s*reference\s*top \d+ km\/h/);
  await expect(info.nth(1)).toContainText(/1:28\.897\s*\+0\.061/);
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

test('lap times and one lap’s telemetry download as CSV files', async ({ page }) => {
  await page.goto('/analysis/laps?year=2026&session=demo-race');
  const [laps] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('analysis-header').getByTestId('analysis-laps-csv').click(),
  ]);
  expect(laps.suggestedFilename()).toBe('gapline_2026_demo-grand-prix-synthetic_race_laps.csv');
  const lapsCsv = await fs.readFile((await laps.path())!, 'utf8');
  expect(lapsCsv.startsWith('\uFEFFdriver,number,name,team,lap,lap_time_s,')).toBe(true);
  const rows = lapsCsv.trim().split('\r\n');
  expect(rows.length).toBeGreaterThan(50);
  // The session's fastest lap, as the analysis shows it: 1:28.836 by RIV on lap 14.
  expect(rows.some((r) => /^RIV,.*,14,88\.836,/.test(r))).toBe(true);

  await page.goto('/analysis/telemetry?year=2026&session=demo-race');
  const [trace] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('telemetry-csv').first().click(),
  ]);
  expect(trace.suggestedFilename()).toBe(
    'gapline_2026_demo-grand-prix-synthetic_race_riv-lap14-telemetry.csv',
  );
  const traceCsv = await fs.readFile((await trace.path())!, 'utf8');
  expect(traceCsv.startsWith('\uFEFF')).toBe(true);
  const samples = traceCsv.trim().split('\r\n');
  expect(samples[0]).toBe('driver,lap,time_s,distance_m,speed_kmh,throttle_pct,brake,gear,rpm,drs,x,y,z');
  expect(samples.length).toBeGreaterThan(50);
  expect(samples[1]).toMatch(/^RIV,14,0\.000,0,/);
  expect(samples.at(-1)).toMatch(/^RIV,14,88\.836,/);
});

test('spoiler mode hides the analysis, and with it the CSV downloads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'gapline.settings',
      JSON.stringify({ state: { language: 'en', spoilerFree: true }, version: 3 }),
    );
  });
  await page.goto('/analysis/laps?year=2026&session=demo-race');
  await expect(page.getByTestId('spoiler-notice')).toBeVisible();
  await expect(page.getByTestId('analysis-laps-csv')).toHaveCount(0);
});
