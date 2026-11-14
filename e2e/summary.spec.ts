import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// A session in one page once it is over: the result, the fastest lap, the tyres, the penalties,
// who moved most and the last team radio, and a short text to share.

test('the summary of a race: the result with open penalties added, and the rest', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/replays/demo-race?lap=19');
  await page.getByTestId('replay-summary').click();
  await expect(page).toHaveURL(/\/summary\/demo-race$/);
  const summary = page.getByTestId('summary');
  await expect(summary.getByRole('heading', { level: 1 })).toContainText('Demo Grand Prix');
  // KOV wins; BRE's five seconds from lap 17, never served, drop it from third to fifth.
  const rows = page.getByTestId('summary-result').locator('tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText('KOV');
  await expect(rows.first()).toContainText('20 laps');
  await expect(rows.nth(4)).toContainText('BRE');
  await expect(rows.nth(4)).toContainText('+5s');
  await expect(summary).toContainText('Time penalties not served are added to the race result.');
  await expect(page.getByTestId('summary-penalties')).toContainText('BRE 5 s');
  await expect(page.getByTestId('summary-penalties')).toContainText('not served');
  await expect(page.getByTestId('summary-fastest')).toContainText(/1:\d\d\.\d{3}/);
  await expect(page.getByTestId('summary-strategies').locator('> div')).toHaveCount(10);
  // The demo race's team radio, with its words.
  await expect(page.getByTestId('summary-radio').locator('li').first()).toBeVisible();
  // As text, for a chat.
  await page.getByTestId('summary-copy').click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.split('\n')[0]).toBe('Demo Grand Prix (synthetic) – Race');
  expect(text).toContain('1 KOV 20 laps');
  expect(text).toContain('5 BRE');
});

test('a session the server does not have yet says so', async ({ page }) => {
  await page.goto('/summary/9999');
  await expect(page.getByText('This session is not on the server yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open its replay to fetch it.' })).toHaveAttribute(
    'href',
    '/replays/9999',
  );
});

test('qualifying summary shows each cut-off and exports a 16:9 PNG', async ({ page }) => {
  await page.route('**/api/media/media.formula1.com/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('/summary/demo-quali');
  const parts = page.getByTestId('summary-quali-parts');
  await expect(parts).toContainText('Q1');
  await expect(parts).toContainText('Q2');
  await expect(parts).toContainText('Q3');
  await expect(parts).toContainText('Cut-off');
  await expect(page.getByTestId('summary-ko-q1')).toBeVisible();
  await expect(page.getByTestId('summary-ko-q2')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('share-card').click(),
  ]);
  expect(download.suggestedFilename()).toBe('gapline_2026_demo-grand-prix-synthetic_qualifying_summary.png');
  const png = await fs.readFile((await download.path())!);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 900]);
});
