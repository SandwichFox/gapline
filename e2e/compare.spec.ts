import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { seasonFixture, standingsFixture } from './fixtures/season';

// Two drivers side by side, and everyone's consistency, with the season stood in for (no network).

const YEAR = 2025;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(YEAR) }));
  await page.route('**/api/standings?**', (route) => route.fulfill({ json: standingsFixture(YEAR) }));
  await page.route('**/api/headshots/*', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/media/media.formula1.com/**', (route) => route.fulfill({ status: 404 }));
});

test('the top two side by side, then any other pair', async ({ page }) => {
  await page.goto(`/drivers?year=${YEAR}`);
  await page.getByTestId('drivers-compare').click();
  await expect(page.getByTestId('compare-a')).toContainText(/Max\s*Verstappen.*66/);
  await expect(page.getByTestId('compare-b')).toContainText(/Charles\s*Leclerc.*64/);
  await expect(page.getByTestId('compare-row-q3')).toContainText(/3\s*Q3 appearances\s*3/);
  await expect(page.getByTestId('compare-row-bestQuali')).toContainText(/2\s*Best qualifying\s*1/);
  const duel = page.getByTestId('head-to-head');
  await expect(duel).toContainText(/2\s*Ahead in the Grand Prix\s*1/);
  await expect(duel).toContainText(/1\s*Ahead in qualifying\s*2/);
  await expect(duel).toContainText('3 weekends both raced');
  await expect(page.getByText('Max Verstappen leads Charles Leclerc by 2 points.')).toBeVisible();
  await expect(page.getByTestId('compare-gap')).toBeVisible();

  await page.getByTestId('compare-pick-b').selectOption('hamilton');
  await expect(page).toHaveURL(/b=hamilton/);
  await expect(page.getByTestId('compare-b')).toContainText(/Lewis\s*Hamilton/);
  await page.getByRole('button', { name: 'Swap sides' }).click();
  await expect(page.getByTestId('compare-a')).toContainText(/Lewis\s*Hamilton/);
  await expect(page).toHaveURL(/a=hamilton&b=verstappen|b=verstappen.*a=hamilton|a=hamilton.*b=verstappen/);
});

test('the teammate duel leads to the full comparison', async ({ page }) => {
  await page.goto(`/drivers/norris?year=${YEAR}`);
  await page.getByTestId('profile-compare').click();
  await expect(page).toHaveURL(/\/drivers\/compare\?.*a=norris&b=piastri/);
  await expect(page.getByTestId('compare-a')).toContainText(/Lando\s*Norris/);
  await expect(page.getByTestId('compare-b')).toContainText(/Oscar\s*Piastri/);
});

test('how often everyone finished and qualified where', async ({ page }) => {
  await page.goto(`/drivers?year=${YEAR}`);
  await page.getByTestId('drivers-consistency').click();
  const rows = page.getByTestId('consistency-row');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText('Max Verstappen');
  await expect(rows.first()).toContainText(/2\.0\s*0\.8$/);
  await expect(page.getByTestId('consistency-table')).toContainText('Podium');

  // The steadiest: Russell finished both his races fifth.
  await page.getByRole('button', { name: 'Spread' }).click();
  await expect(rows.first()).toContainText(/George Russell.*0\.0$/);

  await page.getByRole('button', { name: 'Avg' }).click();
  await page.getByTestId('consistency-quali').click();
  await expect(rows.first()).toContainText(/Charles Leclerc.*1\.7/);
  const table = page.getByTestId('consistency-table');
  await expect(table).toContainText('Q3');
  await expect(table).toContainText('Q2');
});

test('driver comparison and standings export PNG cards', async ({ page }) => {
  await page.route('**/api/schedule?**', (route) => route.fulfill({ json: { year: YEAR, rounds: [] } }));
  await page.goto(`/drivers/compare?year=${YEAR}`);
  const [comparison] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('compare-share-card').click(),
  ]);
  const comparePng = await fs.readFile((await comparison.path())!);
  expect([comparePng.readUInt32BE(16), comparePng.readUInt32BE(20)]).toEqual([1600, 900]);

  await page.goto(`/standings?year=${YEAR}`);
  const [standings] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('standings-share-card').click(),
  ]);
  const standingsPng = await fs.readFile((await standings.path())!);
  expect([standingsPng.readUInt32BE(16), standingsPng.readUInt32BE(20)]).toEqual([1600, 900]);
});
