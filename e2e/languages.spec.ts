import { expect, test, type Page } from '@playwright/test';
import { seasonFixture } from './fixtures/season';

// The app and the overlays in Spanish, French, Italian and Portuguese besides English and German.

test('the language menu switches the app, and it stays so', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Español' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ajustes');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Calendario' }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Français' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages');
});

test('the browser’s language is the app’s when it has it', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'pt-BR' });
  const page = await context.newPage();
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Configurações');
  await context.close();
});

test('the overlay manager picks the overlays’ language by its flag', async ({ page }) => {
  await page.goto('/stream');
  const flags = page.getByTestId('overlay-language');
  await expect(flags.getByRole('radio')).toHaveCount(6);
  await flags.getByRole('radio', { name: 'Italiano' }).click();
  await expect(flags.getByRole('radio', { name: 'Italiano' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('overlay-card-full').getByTestId('overlay-url')).toHaveValue(/[?&]lang=it\b/);
});

test('an overlay speaks the language in its URL', async ({ page }) => {
  await page.goto('/overlay/results?replay=demo-race&at=end&pause=1&lang=it');
  await expect(page.getByTestId('ov-results')).toContainText('Classifica');
});

/** How far the page reaches past the right edge of the screen, without the page's safety clip. */
async function sidewaysOverflow(page: Page) {
  await page.addStyleTag({ content: 'body { overflow-x: visible !important }' });
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const lang of ['es', 'fr', 'it', 'pt'] as const) {
  test(`pages fit the width of a phone in ${lang}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: lang,
    });
    const page = await context.newPage();
    await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(2025) }));
    for (const [route, ready] of [
      ['/', () => expect(page.getByTestId('tower-row')).toHaveCount(10)],
      ['/home', () => expect(page.getByTestId('championship')).toBeVisible()],
      ['/replays/demo-race?lap=12', () => expect(page.getByTestId('key-moments')).toBeVisible()],
      ['/standings', () => expect(page.getByTestId('season-stats')).toBeVisible()],
      ['/settings', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible()],
      ['/stream', () => expect(page.getByTestId('overlay-card-full')).toBeVisible()],
      ['/summary/demo-race', () => expect(page.getByTestId('summary-result')).toBeVisible()],
    ] as const) {
      await page.goto(route);
      await ready();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(await sidewaysOverflow(page), `${lang} ${route}`).toBeLessThanOrEqual(0);
    }
    await context.close();
  });
}
