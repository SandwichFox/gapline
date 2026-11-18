import { expect, test } from '@playwright/test';

// The F1 design, after formula1.com: its fonts and colours; the appearance options apply at once.

test("the F1 design's fonts and colours, and the options", async ({ page }) => {
  await page.goto('/settings#appearance');
  const root = page.locator('html');
  const panel = page.locator('#appearance');
  // Titillium Web for text, Saira for headlines (never a locally installed Formula1 face); F1 carbon panels.
  await expect(page.locator('body')).toHaveCSS('font-family', /^"Titillium Web"/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /^"Saira Variable"/);
  await expect.poll(() => page.evaluate(() => document.fonts.check("600 16px 'Titillium Web'"))).toBe(true);
  await expect(panel).toHaveCSS('background-color', 'rgb(31, 31, 39)');
  await expect(panel).toHaveCSS('border-radius', '8px');
  await expect(page.locator('.app-backdrop')).toHaveCount(0);

  // Accent, text size and corners end up as variables on the page.
  await page.getByTestId('accent').getByRole('button', { name: 'Papaya' }).click();
  expect(await root.evaluate((el) => el.style.getPropertyValue('--accent'))).toBe('#ff8000');
  await page.getByRole('slider', { name: 'Text size' }).fill('115');
  await expect(root).toHaveCSS('font-size', '18.4px');
  await page.getByRole('slider', { name: 'Corners' }).fill('4');
  await expect(panel).toHaveCSS('border-radius', '4px');

  // Reset; kept across reloads.
  await page.getByRole('button', { name: 'Reset appearance' }).click();
  await expect(root).toHaveCSS('font-size', '16px');
  await expect(panel).toHaveCSS('border-radius', '8px');
  await page.getByRole('slider', { name: 'Text size' }).fill('110');
  await page.reload();
  await expect(root).toHaveCSS('font-size', '17.6px');
});

test('colour themes recolour the page, on dark or light', async ({ page }) => {
  await page.goto('/settings#appearance');
  const root = page.locator('html');
  const picker = page.getByTestId('theme-picker');
  const pageColour = () => root.evaluate((el) => getComputedStyle(el).getPropertyValue('--page').trim());

  // Dark is F1 carbon, light its warm white.
  expect(await pageColour()).toBe('#15151e');
  await picker.getByRole('radio', { name: 'Light', exact: true }).click();
  expect(await pageColour()).toBe('#f7f4f1');

  await picker.getByRole('radio', { name: 'Midnight' }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-palette', 'midnight');
  expect(await pageColour()).toBe('#060c1c');

  await picker.getByRole('radio', { name: 'Paddock' }).click();
  await expect(root).toHaveAttribute('data-theme', 'light');
  expect(await pageColour()).toBe('#efe8dc');

  // OLED: true black, panels too.
  await picker.getByRole('radio', { name: 'High Contrast OLED Mode' }).click();
  expect(await pageColour()).toBe('#000');
  await expect(page.locator('#appearance')).toHaveCSS('background-color', 'rgb(0, 0, 0)');

  // Back to plain dark: no colour theme left on the page; kept across reloads.
  await picker.getByRole('radio', { name: 'Dark', exact: true }).click();
  await expect(root).not.toHaveAttribute('data-palette');
  await picker.getByRole('radio', { name: 'Night race' }).click();
  await page.reload();
  await expect(root).toHaveAttribute('data-palette', 'nightrace');
  await expect(picker.getByRole('radio', { name: 'Night race' })).toHaveAttribute('aria-checked', 'true');
});

test('the dashboard grid grows with the text size', async ({ page }) => {
  await page.goto('/');
  const timing = page.getByTestId('panel-timing');
  const before = (await timing.boundingBox())!.height;
  await page.goto('/settings#appearance');
  await page.getByRole('slider', { name: 'Text size' }).fill('120');
  await page.goto('/');
  // Rows grow by a fifth; the 16 px gaps between them stay.
  await expect.poll(async () => (await timing.boundingBox())!.height).toBeGreaterThan(before * 1.12);
});

test('a tooltip over a panel appears at the pointer', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=19');
  const chart = page.getByTestId('tyre-strategy');
  await chart.scrollIntoViewIfNeeded();
  const stint = (await chart.locator('g.cursor-pointer g rect').first().boundingBox())!;
  const at = { x: stint.x + 6, y: stint.y + stint.height / 2 };
  await page.mouse.move(at.x, at.y);
  const tip = (await page.getByRole('tooltip').boundingBox())!;
  expect(Math.abs(tip.x - (at.x + 12))).toBeLessThan(2);
  expect(Math.abs(tip.y - (at.y + 12))).toBeLessThan(2);
});

test('the Broadcast design: a compact session strip with the layouts as tabs', async ({ page }) => {
  await page.goto('/');
  const bar = page.getByTestId('session-header');
  await expect(page.getByTestId('panel-timing')).toBeVisible();
  const f1Height = (await bar.boundingBox())!.height;

  await page.goto('/settings#appearance');
  const root = page.locator('html');
  const picker = page.getByTestId('design-picker');
  await expect(picker.getByRole('radio', { name: 'F1' })).toHaveAttribute('aria-checked', 'true');
  await expect(root).not.toHaveAttribute('data-design');
  await picker.getByRole('radio', { name: 'Broadcast' }).click();
  await expect(root).toHaveAttribute('data-design', 'broadcast');
  // Its own corners while the setting is left alone, and on the default colours its near-black page.
  await expect(page.locator('#appearance')).toHaveCSS('border-radius', '12px');
  expect(await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--page').trim())).toBe('#101015');

  await page.goto('/');
  await expect(page.getByTestId('panel-timing')).toBeVisible();
  // The tools on a line of their own, the layouts as tabs there instead of a menu.
  const tools = bar.getByTestId('session-tools');
  await expect(tools.getByRole('group', { name: 'Layout presets' })).toBeVisible();
  await expect(tools.getByTestId('preset-select')).toBeHidden();
  await tools.getByRole('button', { name: 'Strategy' }).click();
  await expect(page.getByTestId('panel-wheel')).toBeVisible();
  // The Wheel of Doom as the TV's graphic: the time lost in the pits as a wedge, the summary on top.
  await expect(page.getByTestId('wheel-wedge')).toBeVisible();
  const wheel = page.getByTestId('wheel-of-doom');
  expect((await wheel.getByTestId('wheel-rejoin').boundingBox())!.y).toBeLessThan(
    (await wheel.getByRole('img', { name: 'Wheel of Doom' }).boundingBox())!.y,
  );
  // What did I miss? among the tools, opening as a menu rather than a line of the bar.
  const catchUp = tools.getByTestId('catch-up');
  await catchUp.locator('summary').click();
  await expect(catchUp.getByText('Battles developing now')).toBeVisible();
  await catchUp.locator('summary').click();
  // Smaller than the F1 design's bar with its line for What did I miss?
  expect((await bar.boundingBox())!.height).toBeLessThan(f1Height);
  // The darker tools band reaches both edges of the session strip.
  const barBox = (await bar.boundingBox())!;
  const toolsBox = (await tools.boundingBox())!;
  expect(Math.abs(toolsBox.x - barBox.x)).toBeLessThan(1);
  expect(Math.abs(toolsBox.x + toolsBox.width - (barBox.x + barBox.width))).toBeLessThan(1);
  // Sharing the view from the tools.
  await expect(tools.getByTestId('share-link')).toBeVisible();
  // Saving a layout is a first-class action and puts the cursor in the name field.
  await tools.getByTestId('save-layout').click();
  await expect(tools.getByRole('textbox', { name: 'Name for the current layout' })).toBeFocused();

  // The site header: Live marked while on air, search opening the command palette, and the
  // settings as a round button rather than among the pages.
  const header = page.getByTestId('site-header');
  await expect(header.getByTestId('nav-live-dot')).toBeVisible();
  await expect(header.getByRole('navigation').getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await header.getByRole('button', { name: /Search/ }).click();
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(header.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');

  // The tower as the TV's: its views as tabs in the panel's header, compact rows, the top three's
  // positions in white boxes, lap times as text rather than tiles.
  await tools.getByRole('button', { name: 'Race' }).click();
  const timing = page.getByTestId('panel-timing');
  await expect(timing.locator('.panel-head').getByRole('tab', { name: 'Sectors' })).toBeVisible();
  await expect(timing.getByTestId('tower-row').first()).toHaveCSS('height', '34px');
  await expect(timing.locator('.pos-box[data-pos="1"]').first()).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  await expect(timing.locator('.pos-box[data-pos="4"]').first()).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  await expect(timing.getByTestId('sectors-bar').first()).toHaveCSS('transform', 'none');
  // The drivers' photos stay, with the team's colour before them.
  await expect(timing.locator('.tower-face').first()).toBeVisible();
  // Other panels' views as tabs beside their titles too.
  await expect(
    page.getByTestId('panel-charts').locator('.panel-head').getByRole('tab', { name: 'Positions' }),
  ).toBeVisible();
  // The tyre strategy's lanes over the race distance, with the lap now marked.
  await expect(page.getByTestId('tyre-lane').first()).toBeVisible();
  await expect(page.getByTestId('tyre-now')).toHaveCount(1);
  const radioTabs = page.getByTestId('panel-radio').locator('.panel-head');
  await radioTabs.getByRole('tab', { name: 'Selected driver' }).click();
  await expect(radioTabs.getByRole('tab', { name: 'Selected driver' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(timing.getByTestId('last-lap').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  // The map's controls beside its title, its cars' codes on tags in the team's colour.
  const map = page.getByTestId('panel-map');
  await expect(map.locator('.panel-head').getByTestId('map-options')).toBeVisible();
  await expect(map.locator('.map-tag')).not.toHaveCount(0);

  // Other pages: the heading over a line, podiums as rounded slabs, menus as capsules.
  await page.goto('/replays');
  await expect(page.getByTestId('top-bar')).toHaveCSS('border-bottom-width', '1px');
  await expect(page.locator('.podium-card').first()).toHaveCSS('border-radius', '12px');
  await expect(page.locator('.pill-select').first()).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  // Pages headed by a card in the F1 design have the plain heading too, their badges as solid tags.
  await page.goto('/settings');
  const heading = page.locator('.page-top.hero-plain');
  await expect(heading.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(heading.locator('.hero-badge')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.accent-hero')).toHaveCount(0);

  // Kept across reloads; back to F1 takes it off the page.
  await page.reload();
  await expect(root).toHaveAttribute('data-design', 'broadcast');
  await page.goto('/settings#appearance');
  await picker.getByRole('radio', { name: 'F1' }).click();
  await expect(root).not.toHaveAttribute('data-design');
  await expect(page.locator('#appearance')).toHaveCSS('border-radius', '8px');
});

test('the Broadcast design floats the tab bar on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    localStorage.setItem('gapline.settings', JSON.stringify({ state: { design: 'broadcast' }, version: 4 })),
  );
  await page.goto('/home');
  const tabs = page.locator('.tab-bar');
  await expect(tabs).toBeVisible();
  await expect(tabs).toHaveCSS('border-radius', '999px');
  const box = (await tabs.boundingBox())!;
  // Clear of the screen's edges and its bottom.
  expect(box.x).toBeGreaterThan(8);
  expect(844 - (box.y + box.height)).toBeGreaterThan(8);

  // On Live, one panel at a time, picked from tabs.
  await page.goto('/');
  // Its session block stays short and every action remains in one horizontally scrollable strip.
  expect((await page.locator('.broadcast-mobile-session').boundingBox())!.height).toBeLessThan(100);
  const tools = page.getByTestId('session-tools');
  await expect(tools).toHaveCSS('flex-wrap', 'nowrap');
  expect((await tools.boundingBox())!.height).toBeLessThan(50);
  const panels = page.getByTestId('panel-tabs');
  await expect(panels.getByRole('tab', { name: 'Timing' })).toHaveAttribute('aria-selected', 'true');
  for (const name of ['Timing', 'Map', 'Strategy', 'Radio', 'More'])
    await expect(panels.getByRole('tab', { name, exact: true })).toBeVisible();
  await expect(page.getByTestId('panel-timing')).toBeVisible();
  await panels.getByRole('tab', { name: 'More', exact: true }).click();
  const more = panels.getByRole('menu');
  // The four primary panels are above; all nine others in the Race layout stay reachable here.
  await expect(more.getByRole('menuitemradio')).toHaveCount(9);
  await more.getByRole('menuitemradio', { name: 'Race control' }).click();
  await expect(page.getByTestId('panel-raceControl')).toBeVisible();
  await expect(page.getByTestId('panel-timing')).toHaveCount(0);
});

test('the Studio design: a sidebar, light paper and the session with its progress', async ({ page }) => {
  await page.goto('/settings#appearance');
  const root = page.locator('html');
  await page.getByTestId('design-picker').getByRole('radio', { name: 'Studio' }).click();
  await expect(root).toHaveAttribute('data-design', 'studio');
  await expect(page.locator('#appearance')).toHaveCSS('border-radius', '16px');

  // The pages in a sidebar by what they are for, the site header gone on a wide screen.
  const side = page.getByTestId('side-nav');
  await expect(side).toBeVisible();
  await expect(page.getByTestId('site-header')).toBeHidden();
  await expect(side.getByText('Watch', { exact: true })).toBeVisible();
  await expect(side.getByRole('link', { name: 'Standings' })).toBeVisible();
  // Light and dark from its foot; light is warm paper.
  await side.getByRole('button', { name: 'Light' }).click();
  await expect(root).toHaveAttribute('data-theme', 'light');
  expect(await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--page').trim())).toBe('#f3f0eb');

  // Live: the session with its progress, the layouts as tabs and the tower's views beside its title.
  await side.getByRole('link', { name: 'Live' }).click();
  await expect(page.getByTestId('panel-timing')).toBeVisible();
  await expect(page.getByTestId('session-progress')).toContainText('Lap');
  const tools = page.getByTestId('session-tools');
  await expect(tools.getByRole('group', { name: 'Layout presets' })).toBeVisible();
  await expect(
    page.getByTestId('panel-timing').locator('.panel-head').getByRole('tab', { name: 'Sectors' }),
  ).toBeVisible();
  // Sentence case rather than capitals.
  await expect(page.getByTestId('panel-timing').locator('.panel-title')).toHaveCSS('text-transform', 'none');

  // Phones keep the tab bar and lose the sidebar.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(side).toBeHidden();
  await expect(page.locator('.tab-bar')).toBeVisible();
});
