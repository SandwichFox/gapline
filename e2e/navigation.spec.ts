import { expect, test } from '@playwright/test';

// The pages are in a tab bar at the bottom; everything else is in one bar at the top.

test('the pages are in a tab bar at the bottom, the session in one bar at the top', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=5');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const tabs = page.getByRole('navigation', { name: 'Pages' });
  // Docked along the bottom edge across the whole width, like the F1 app's.
  const dock = (await tabs.boundingBox())!;
  const view = page.viewportSize()!;
  expect(Math.abs(view.height - (dock.y + dock.height))).toBeLessThan(1);
  expect(dock.width).toBe(view.width);

  // One bar: the logo with the connection, the session, its tools and the player.
  const bar = page.getByTestId('session-header');
  await expect(bar.getByRole('link', { name: /^F1 Dash/ })).toBeVisible();
  await expect(bar.getByTestId('layout-toolbar')).toBeVisible();
  await expect(bar.getByTestId('replay-controls')).toBeVisible();
  // Wide enough, the title, the numbers and the tools share the first line, the player the second.
  const player = (await bar.getByTestId('replay-controls').boundingBox())!;
  const line = (await bar.getByRole('link', { name: /^F1 Dash/ }).boundingBox())!;
  for (const el of [
    bar.getByRole('heading', { level: 1 }),
    bar.getByTestId('session-clock'),
    bar.getByTestId('preset-select'),
  ]) {
    const box = (await el.boundingBox())!;
    const middle = box.y + box.height / 2;
    expect(middle).toBeGreaterThan(line.y);
    expect(middle).toBeLessThan(line.y + line.height);
    expect(box.y + box.height).toBeLessThanOrEqual(player.y);
  }

  // The last panel scrolls clear of the tab bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const grid = (await page.getByTestId('dashboard-grid').boundingBox())!;
  expect(grid.y + grid.height).toBeLessThanOrEqual(dock.y);

  // Fullscreen is for watching: the tab bar goes, the bar with the controls stays.
  await page.getByTestId('fullscreen-toggle').click();
  await expect(tabs).toBeHidden();
  await expect(bar).toBeVisible();
  await page.getByTestId('fullscreen-toggle').click();
  await expect(tabs).toBeVisible();

  // The tabs lead to the pages, which have their title and controls in the same kind of bar.
  await tabs.getByRole('link', { name: 'Schedule' }).click();
  await expect(page).toHaveURL(/\/schedule/);
  const pageBar = page.getByTestId('top-bar');
  await expect(pageBar.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible();
  await expect(pageBar.getByRole('link', { name: /^F1 Dash/ })).toBeVisible();
  await expect(pageBar.getByRole('combobox')).toHaveValue(String(new Date().getFullYear()));
});
