import { expect, test, type Page } from '@playwright/test';
import { DEMO_QUALI_FOCUS } from '../apps/server/src/cli/demo-sessions';

// The timing tower's views on the synthetic demo sessions (see e2e/serve.mjs).

const row = (page: Page, tla: string) => page.locator(`[data-testid=tower-row][data-driver=${tla}]`);
const cell = (page: Page, tla: string, n: number) => row(page, tla).getByRole('cell').nth(n);
const headers = (page: Page) => page.getByRole('table', { name: 'Timing' }).getByRole('columnheader');

test('sector, tyre, car and grid views of a race', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=15');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page.getByTestId('tower-view-quali')).toHaveCount(0);

  await page.getByTestId('tower-view-sector').click();
  await expect(headers(page)).toHaveText(['Pos', 'Driver', 'Last', 'S1', 'S2', 'S3', 'I1', 'I2', 'FL', 'ST']);
  await expect(cell(page, 'RIV', 6)).toHaveText(/^\d{3}$/);
  // Sector times sit level with the other numbers; their mini-sectors hang below them.
  const middle = async (n: number) => {
    const box = (await cell(page, 'RIV', n).locator('span').first().boundingBox())!;
    return box.y + box.height / 2;
  };
  expect(Math.abs((await middle(3)) - (await middle(6)))).toBeLessThan(1);

  // RIV pitted at the end of lap 12 for hards: second stint.
  await page.getByTestId('tower-view-tire').click();
  await expect(cell(page, 'RIV', 4)).toHaveText('2');
  await expect(cell(page, 'RIV', 6)).toHaveText('13');
  await expect(cell(page, 'RIV', 8)).toHaveText('12');

  await page.getByTestId('tower-view-car').click();
  await page.getByTestId('play-toggle').click();
  await expect(cell(page, 'RIV', 2)).toHaveText(/^\d{2,3}$/);
  await expect(cell(page, 'RIV', 3)).toHaveText(/^[2-8]$/);

  await page.getByTestId('tower-view-grid').click();
  await expect(cell(page, 'RIV', 2)).toHaveText('1');
  await expect(cell(page, 'MAR', 2)).toHaveText('10');
  // The view is remembered.
  await page.reload();
  await expect(page.getByTestId('tower-view-grid')).toHaveAttribute('aria-selected', 'true');
});

test('the quali view marks the cars knocked out', async ({ page }) => {
  // Early in Q2: three cars went out at the end of Q1.
  await page.goto(`/replays/demo-quali?t=${DEMO_QUALI_FOCUS + 9 * 60_000}`);
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page.getByTestId('tower-view-grid')).toHaveCount(0);
  await page.getByTestId('tower-view-quali').click();
  await expect(headers(page)).toHaveText(['Pos', 'Driver', 'Q1', 'Q2', 'Q3', 'Cut-off', 'Laps']);
  await expect(page.getByTestId('tower-row').getByText('KO', { exact: true })).toHaveCount(3);
});

test('the column labels stay in their columns, in German and in a wider font', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('gapline.settings', JSON.stringify({ state: { language: 'de' }, version: 3 })),
  );
  await page.goto('/replays/demo-race?lap=15');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const heads = page.getByTestId('panel-timing').getByRole('columnheader');
  await expect(heads.nth(2)).toHaveText('Intervall');
  // With the app's fonts they fit, uncut.
  const cut = () =>
    heads.evaluateAll((els) =>
      els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    );
  expect(await cut()).toEqual([]);
  // A much wider font (F1's own, where installed) is cut off in its column instead of running on.
  await page.addStyleTag({ content: '[role=columnheader] { letter-spacing: 0.35em }' });
  expect((await cut()).length).toBeGreaterThan(0);
  const spill = await heads.evaluateAll((els) =>
    els.filter((e) => getComputedStyle(e).overflow !== 'hidden').map((e) => e.textContent),
  );
  expect(spill).toEqual([]);
});
