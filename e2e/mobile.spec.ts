import { expect, test, type Page } from '@playwright/test';
import { seasonFixture } from './fixtures/season';

// The app on a phone: nothing may make the page wider than the screen.
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

/** How far the page reaches past the right edge of the screen, without the page's safety clip. */
async function sidewaysOverflow(page: Page) {
  await page.addStyleTag({ content: 'body { overflow-x: visible !important }' });
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test('pages fit the width of a phone', async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(2025) }));
  for (const [route, ready] of [
    ['/', () => expect(page.getByTestId('tower-row')).toHaveCount(10)],
    ['/home', () => expect(page.getByTestId('championship')).toBeVisible()],
    ['/replays/demo-race?lap=12', () => expect(page.getByTestId('replay-lap')).toContainText('12')],
    ['/replays', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
    ['/schedule', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
    ['/standings', () => expect(page.getByTestId('season-stats')).toBeVisible()],
    ['/season?view=matrix', () => expect(page.getByTestId('season-matrix')).toBeVisible()],
    ['/season?view=distribution', () => expect(page.getByTestId('season-distribution')).toBeVisible()],
    ['/settings', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
    ['/stream', () => expect(page.getByTestId('overlay-card-full')).toBeVisible()],
    [
      '/analysis/laps?year=2026&session=demo-race',
      () => expect(page.getByTestId('lap-evolution')).toBeVisible(),
    ],
  ] as const) {
    await page.goto(route);
    await ready();
    expect(await sidewaysOverflow(page), route).toBeLessThanOrEqual(0);
  }
});

test('the tab bar fits a phone, and the logo shares a line with the title', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=3');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const tabs = page.getByRole('navigation', { name: 'Pages' });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const box = (await tabs.boundingBox())!;
    expect(box.x, `${width}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(width);
    for (const name of ['Home', 'Live', 'Replays', 'Schedule', 'Standings', 'Season', 'Analysis', 'Settings'])
      await expect(tabs.getByRole('link', { name })).toBeInViewport();
  }
  const bar = page.getByTestId('session-header');
  const [logo, title] = await Promise.all([
    bar.getByRole('link', { name: /^F1 Dash/ }).boundingBox(),
    bar.getByRole('heading', { level: 1 }).boundingBox(),
  ]);
  expect(Math.abs(logo!.y + logo!.height / 2 - (title!.y + title!.height / 2))).toBeLessThan(16);
});

test('layout presets are a menu on a phone', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=3');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const toolbar = page.getByTestId('layout-toolbar');
  await expect(toolbar.getByRole('button', { name: 'Strategy' })).toBeHidden();
  await page.getByTestId('preset-select').selectOption('strategy');
  await expect(page.getByTestId('dashboard-grid')).toContainText('Cheap stop');
  // The panel list opens within the screen.
  await toolbar.getByRole('button', { name: 'Customise' }).tap();
  await toolbar.getByText(/^Panels \(/).tap();
  const list = await toolbar.getByTestId('panel-picker').locator('div').boundingBox();
  expect(list!.x).toBeGreaterThanOrEqual(0);
  expect(list!.x + list!.width).toBeLessThanOrEqual(390);
});

test('the timing tower keeps the drivers in view when scrolled sideways', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=12');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const driver = page.getByTestId('tower-row').first().getByRole('cell').nth(1);
  const tabs = page.getByRole('tablist', { name: /views/i });
  const before = (await driver.boundingBox())!;
  const tabsBefore = (await tabs.boundingBox())!;
  const body = page.getByRole('table', { name: 'Timing' }).locator('xpath=..');
  const scrolled = await body.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft;
  });
  // The tower is wider than the phone; the driver column and the views stay where they were.
  expect(scrolled).toBeGreaterThan(100);
  const after = (await driver.boundingBox())!;
  expect(after.x).toBeCloseTo(before.x, 0);
  await expect.poll(async () => (await tabs.boundingBox())!.x).toBeCloseTo(tabsBefore.x, 0);
  const onTop = await driver.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + 20, r.top + r.height / 2));
  });
  expect(onTop).toBe(true);
  // On glass nothing is painted over what passes under the driver: it is cut off at the edge.
  const gap = page.getByTestId('tower-row').first().getByRole('cell').nth(2);
  await expect(gap).toHaveCSS('clip-path', /^inset\(0px 0px 0px [1-9]/);
});
