import { expect, test } from '@playwright/test';

// The glass design is the default; the classic one stays available, and the appearance options
// apply at once.

test('switches between the glass and the classic design, and applies the options', async ({ page }) => {
  await page.goto('/settings');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-design', 'glass');
  await expect(page.locator('.app-backdrop')).toHaveCount(1);
  const panel = page.locator('#appearance');
  await expect(panel).toHaveCSS('backdrop-filter', /blur/);

  // Each background looks different: drifting colour fields, or one still sweep of colour.
  const backdrop = page.locator('.app-backdrop');
  const field = backdrop.locator('span').first();
  await expect(root).toHaveAttribute('data-backdrop', 'aurora');
  await expect(field).toHaveCSS('animation-name', 'drift-a');
  await page.getByRole('radio', { name: 'Gradient' }).click();
  await expect(root).toHaveAttribute('data-backdrop', 'gradient');
  await expect(backdrop).toHaveCSS('background-image', /^linear-gradient/);
  await expect(field).toBeHidden();
  await page.getByRole('radio', { name: 'Aurora' }).click();
  await expect(backdrop).toHaveCSS('background-image', 'none');
  await expect(field).toHaveCSS('animation-name', 'drift-a');

  // Accent, text size, corners and transparency end up as variables on the page.
  await page.getByTestId('accent').getByRole('button', { name: 'Papaya' }).click();
  expect(await root.evaluate((el) => el.style.getPropertyValue('--accent'))).toBe('#ff8000');
  await page.getByRole('slider', { name: 'Text size' }).fill('115');
  await expect(root).toHaveCSS('font-size', '18.4px');
  await page.getByRole('slider', { name: 'Corners' }).fill('4');
  await expect(panel).toHaveCSS('border-radius', '4px');
  // The lens is on in Chromium, and off with reduced transparency.
  await expect(root).toHaveAttribute('data-refraction', '');
  await page.getByText('Reduce transparency').click();
  await expect(root).toHaveAttribute('data-reduce-transparency', '');
  await expect(root).not.toHaveAttribute('data-refraction');
  await expect(panel).toHaveCSS('backdrop-filter', 'none');

  // The classic design: no backdrop, solid panels; reset keeps the design.
  await page.getByRole('radio', { name: 'Classic (legacy)' }).click();
  await expect(root).toHaveAttribute('data-design', 'classic');
  await expect(page.locator('.app-backdrop')).toHaveCount(0);
  await expect(page.getByRole('navigation').getByTestId('seg-indicator')).toBeHidden();
  await expect(page.getByRole('slider', { name: 'Glass' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset appearance' }).click();
  await expect(root).toHaveAttribute('data-design', 'classic');
  await expect(root).toHaveCSS('font-size', '16px');
  await expect(panel).toHaveCSS('border-radius', '8px');

  // Kept across reloads.
  await page.reload();
  await expect(root).toHaveAttribute('data-design', 'classic');
});

test('colour themes recolour the page, on dark or light', async ({ page }) => {
  await page.goto('/settings');
  const root = page.locator('html');
  const picker = page.getByTestId('theme-picker');
  const pageColour = () => root.evaluate((el) => getComputedStyle(el).getPropertyValue('--page').trim());

  await picker.getByRole('radio', { name: 'Midnight' }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-palette', 'midnight');
  expect(await pageColour()).toBe('#040916');

  await picker.getByRole('radio', { name: 'Paddock' }).click();
  await expect(root).toHaveAttribute('data-theme', 'light');
  expect(await pageColour()).toBe('#efe8dc');

  // OLED: true black and solid panels, whatever the glass settings.
  await picker.getByRole('radio', { name: 'High Contrast OLED Mode' }).click();
  expect(await pageColour()).toBe('#000');
  await expect(root).toHaveAttribute('data-reduce-transparency', '');
  await expect(page.locator('#appearance')).toHaveCSS('backdrop-filter', 'none');

  // Back to plain dark: no colour theme left on the page; kept across reloads.
  await picker.getByRole('radio', { name: 'Dark', exact: true }).click();
  await expect(root).not.toHaveAttribute('data-palette');
  await expect(root).not.toHaveAttribute('data-reduce-transparency');
  await picker.getByRole('radio', { name: 'Night race' }).click();
  await page.reload();
  await expect(root).toHaveAttribute('data-palette', 'nightrace');
  await expect(picker.getByRole('radio', { name: 'Night race' })).toHaveAttribute('aria-checked', 'true');
});

test('the dashboard grid grows with the text size', async ({ page }) => {
  await page.goto('/');
  const timing = page.getByTestId('panel-timing');
  const before = (await timing.boundingBox())!.height;
  await page.goto('/settings');
  await page.getByRole('slider', { name: 'Text size' }).fill('120');
  await page.goto('/');
  // Rows grow by a fifth; the 16 px gaps between them stay.
  await expect.poll(async () => (await timing.boundingBox())!.height).toBeGreaterThan(before * 1.12);
});

test('a tooltip over a glass panel appears at the pointer', async ({ page }) => {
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

test('the glass pill slides to the active item', async ({ page }) => {
  await page.goto('/settings');
  const nav = page.getByRole('navigation');
  const pill = nav.getByTestId('seg-indicator');
  const under = async (name: string) => {
    const [p, l] = await Promise.all([pill.boundingBox(), nav.getByRole('link', { name }).boundingBox()]);
    return Math.abs(p!.x - l!.x) < 1 && Math.abs(p!.width - l!.width) < 1;
  };
  await expect.poll(() => under('Settings')).toBe(true);
  await nav.getByRole('link', { name: 'Replays' }).click();
  await expect.poll(() => under('Replays')).toBe(true);
  // The tower's views too.
  await page.goto('/replays/demo-race?lap=10');
  const tabs = page.getByRole('tablist', { name: /views/i });
  await tabs.getByRole('tab', { name: 'Sectors' }).click();
  await expect
    .poll(async () => {
      const [p, t] = await Promise.all([
        tabs.getByTestId('seg-indicator').boundingBox(),
        tabs.getByRole('tab', { name: 'Sectors' }).boundingBox(),
      ]);
      return Math.abs(p!.x - t!.x) < 1;
    })
    .toBe(true);
});
