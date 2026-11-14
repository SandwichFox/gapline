import { expect, test } from '@playwright/test';

// As on formula1.com: a site header across the top with the pages (in a tab bar at the bottom on
// smaller screens), the session in a strip under it, and pages with a big title of their own.

test('the pages are in the site header, the session in a strip under it', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=5');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const view = page.viewportSize()!;
  const header = page.getByTestId('site-header');
  const nav = header.getByRole('navigation', { name: 'Pages' });
  // The whole width at the top, the mark leading home, the pages next to it; no tab bar.
  const top = (await header.boundingBox())!;
  expect(top.y).toBe(0);
  expect(top.width).toBe(view.width);
  await expect(header.getByRole('link', { name: /^Gapline/ })).toHaveAttribute('href', '/home');
  await expect(nav.getByRole('link', { name: 'Replays' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(1);

  // The session strip, the whole width under it: the session, its tools and the player.
  const bar = page.getByTestId('session-header');
  const strip = (await bar.boundingBox())!;
  expect(strip.y).toBeCloseTo(top.y + top.height, 0);
  expect(strip.width).toBe(view.width);
  await expect(bar.getByTestId('layout-toolbar')).toBeVisible();
  await expect(bar.getByTestId('replay-controls')).toBeVisible();
  // Wide enough, the title, the numbers and the tools share the first line, the player the second.
  const player = (await bar.getByTestId('replay-controls').boundingBox())!;
  const middle = async (el: ReturnType<typeof bar.getByTestId>) => {
    const box = (await el.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(player.y);
    return box.y + box.height / 2;
  };
  const line = await middle(bar.getByTestId('preset-select'));
  for (const el of [bar.getByRole('heading', { level: 1 }), bar.getByTestId('session-clock')])
    expect(Math.abs((await middle(el)) - line)).toBeLessThan(20);

  // Fullscreen is for watching: the site header goes, the strip with the controls stays.
  await page.getByTestId('fullscreen-toggle').click();
  await expect(header).toBeHidden();
  await expect(bar).toBeVisible();
  await page.getByTestId('fullscreen-toggle').click();
  await expect(nav).toBeVisible();

  // The pages have their title as a big heading with their controls, under the same header.
  await nav.getByRole('link', { name: 'Schedule' }).click();
  await expect(page).toHaveURL(/\/schedule/);
  await expect(nav.getByRole('link', { name: 'Schedule' })).toHaveAttribute('aria-current', 'page');
  const head = page.getByTestId('top-bar');
  await expect(head.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible();
  await expect(head.getByRole('combobox')).toHaveValue(String(new Date().getFullYear()));
  expect((await head.boundingBox())!.y).toBeGreaterThan(top.height);
});

test('on a tablet the pages are in a tab bar at the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/replays/demo-race?lap=5');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page.getByTestId('site-header').getByRole('navigation')).toBeHidden();
  const tabs = page.getByRole('navigation', { name: 'Pages' });
  // Docked along the bottom edge across the whole width, like the F1 app's.
  const dock = (await tabs.boundingBox())!;
  const view = page.viewportSize()!;
  expect(Math.abs(view.height - (dock.y + dock.height))).toBeLessThan(1);
  expect(dock.width).toBe(view.width);

  // The last panel scrolls clear of the tab bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const grid = (await page.getByTestId('dashboard-grid').boundingBox())!;
  expect(grid.y + grid.height).toBeLessThanOrEqual(dock.y);

  // Fullscreen hides it too.
  await page.getByTestId('fullscreen-toggle').click();
  await expect(tabs).toBeHidden();
  await page.getByTestId('fullscreen-toggle').click();
  await tabs.getByRole('link', { name: 'Schedule' }).click();
  await expect(page).toHaveURL(/\/schedule/);
});

test('an unknown address shows an error page with a way back', async ({ page }) => {
  await page.goto('/no-such-page');
  const error = page.getByTestId('route-error');
  await expect(error).toBeVisible();
  await expect(error.getByRole('heading')).toHaveText("This page doesn't exist");
  await error.getByRole('link').click();
  await expect(page).toHaveURL(/\/home$/);
});

test('a red line marks the page in the header and slides to the page chosen', async ({ page }) => {
  await page.goto('/schedule');
  const nav = page.getByTestId('site-header').getByRole('navigation', { name: 'Pages' });
  const line = nav.getByTestId('nav-indicator');
  const under = async (name: string) => {
    const link = (await nav.getByRole('link', { name, exact: true }).boundingBox())!;
    await expect(line).toHaveAttribute('data-state', 'shown');
    await expect
      .poll(async () => {
        const box = (await line.boundingBox())!;
        return Math.abs(box.x - link.x) + Math.abs(box.width - link.width);
      })
      .toBeLessThan(1);
  };
  await under('Schedule');
  await nav.getByRole('link', { name: 'Replays', exact: true }).click();
  await expect(page).toHaveURL(/\/replays/);
  await under('Replays');
});
