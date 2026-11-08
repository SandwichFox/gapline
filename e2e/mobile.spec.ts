import { expect, test, type Page } from '@playwright/test';
import { pitStopsFixture, seasonFixture } from './fixtures/season';

// The app on a phone: nothing may make the page wider than the screen.
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

/** How far the page reaches past the right edge of the screen, without the page's safety clip. */
async function sidewaysOverflow(page: Page) {
  await page.addStyleTag({ content: 'body { overflow-x: visible !important }' });
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test('pages fit the width of a phone', async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(2025) }));
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: pitStopsFixture(2025) }));
  // Sessions from the F1 25 game, whose rows once widened the replays page on narrow phones.
  const day = 86_400_000;
  await page.route('**/api/game/sessions', (route) =>
    route.fulfill({
      json: [1, 2, 3].map((i) => ({
        id: `game-${i}`,
        year: 2026,
        meetingName: 'Belgian Grand Prix (F1 25)',
        sessionName: 'Time Trial',
        kind: 'practice',
        start: new Date(Date.now() - i * day).toISOString(),
        complete: i !== 1,
        live: false,
      })),
    }),
  );
  for (const [route, ready] of [
    ['/', () => expect(page.getByTestId('tower-row')).toHaveCount(10)],
    [
      '/home',
      async () => {
        await expect(page.getByTestId('championship')).toBeVisible();
        // The stored sessions arrive last; their rows once widened the page on narrow phones.
        await expect(page.getByTestId('recent-sessions').locator('li a').first()).toBeVisible();
      },
    ],
    ['/replays/demo-race?lap=12', () => expect(page.getByTestId('replay-lap')).toContainText('12')],
    ['/replays', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
    ['/schedule', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
    ['/standings', () => expect(page.getByTestId('season-stats')).toBeVisible()],
    ['/season?view=matrix', () => expect(page.getByTestId('season-matrix')).toBeVisible()],
    ['/season?view=distribution', () => expect(page.getByTestId('season-distribution')).toBeVisible()],
    ['/drivers?year=2025', () => expect(page.getByTestId('driver-card').first()).toBeVisible()],
    ['/drivers/leclerc?year=2025', () => expect(page.getByTestId('profile-results')).toBeVisible()],
    ['/drivers/compare?year=2025', () => expect(page.getByTestId('compare-figures')).toBeVisible()],
    ['/drivers/consistency?year=2025', () => expect(page.getByTestId('consistency-table')).toBeVisible()],
    ['/teams/pitstops?year=2025', () => expect(page.getByTestId('pit-season-figures')).toBeVisible()],
    ['/teams/ferrari?year=2025', () => expect(page.getByTestId('team-results')).toBeVisible()],
    ['/settings', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
    ['/stream', () => expect(page.getByTestId('overlay-card-full')).toBeVisible()],
    ['/summary/demo-race', () => expect(page.getByTestId('summary-result')).toBeVisible()],
    [
      '/analysis/laps?year=2026&session=demo-race',
      () => expect(page.getByTestId('lap-evolution')).toBeVisible(),
    ],
  ] as const) {
    // Down to the narrowest phones in use.
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(route);
      await ready();
      expect(await sidewaysOverflow(page), `${width} ${route}`).toBeLessThanOrEqual(0);
    }
  }
});

test('nothing wider than the screen moves the tab bar off it', async ({ page }) => {
  // The browser on a phone would widen its layout to take in a page wider than the screen, and the
  // tab bar, docked to its bottom, would slip below the screen: the root clips instead.
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/replays');
  await expect(page.locator('main')).toBeVisible();
  await page.evaluate(() => {
    const wide = document.createElement('div');
    wide.style.cssText = 'width: 600px; height: 10px';
    document.querySelector('main')!.prepend(wide);
  });
  const view = await page.evaluate(() => [innerWidth, innerHeight]);
  expect(view).toEqual([360, 760]);
  const bar = (await page.getByRole('navigation', { name: 'Pages' }).boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(760);
});

test('the tab bar fits a phone, and the site header stays one slim line', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=3');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const tabs = page.getByRole('navigation', { name: 'Pages' });
  const header = page.getByTestId('site-header');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const box = (await tabs.boundingBox())!;
    expect(box.x, `${width}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(width);
    // The four most used with their names, and More for the rest.
    for (const name of ['Home', 'Live', 'Replays', 'Schedule'])
      await expect(tabs.getByRole('link', { name })).toBeInViewport();
    await expect(tabs.getByRole('button', { name: 'More' })).toBeInViewport();
    await expect(tabs.getByRole('link', { name: 'Standings' })).toBeHidden();
    // The mark at the top, the pages only at the bottom.
    await expect(header.getByRole('link', { name: /^Gapline/ })).toBeInViewport();
    await expect(header.getByRole('navigation')).toBeHidden();
    expect((await header.boundingBox())!.height, `${width}`).toBeLessThanOrEqual(64);
  }
});

test('on a phone, More opens the other pages as a sheet from the bottom', async ({ page }) => {
  await page.goto('/home');
  const tabs = page.getByRole('navigation', { name: 'Pages' });
  await tabs.getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  for (const name of ['Standings', 'Season', 'Analysis', 'Settings', 'Stream overlay'])
    await expect(sheet.getByRole('link', { name })).toBeInViewport();
  await sheet.getByRole('link', { name: 'Season' }).click();
  await expect(page).toHaveURL(/\/season/);
  await expect(sheet).toHaveCount(0);
  // More stands for the page shown from it.
  await expect(tabs.getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page');
  // Escape shuts it too.
  await tabs.getByRole('button', { name: 'More' }).click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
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
});
