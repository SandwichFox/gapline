import { expect, test } from '@playwright/test';

// The F1 design, after formula1.com: its fonts and colours; the appearance options apply at once.

test("the F1 design's fonts and colours, and the options", async ({ page }) => {
  await page.goto('/settings#appearance');
  const root = page.locator('html');
  const panel = page.locator('#appearance');
  // Titillium Web for text, the Formula1 face (Saira standing in) for headlines; F1 carbon panels.
  await expect(page.locator('body')).toHaveCSS('font-family', /^"Titillium Web"/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
    'font-family',
    /^"F1 Display", "Saira Variable"/,
  );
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
