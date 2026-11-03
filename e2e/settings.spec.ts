import { expect, test } from '@playwright/test';

// The settings: six sections down the side, one at a time, each a list of rows.

test('the settings show one section at a time, as chosen or linked', async ({ page }) => {
  // English to start with; kept as set from then on.
  await page.addInitScript(() => {
    if (!localStorage.getItem('gapline.settings'))
      localStorage.setItem('gapline.settings', JSON.stringify({ state: { language: 'en' }, version: 3 }));
  });
  await page.goto('/settings');
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(nav.getByRole('button')).toHaveText([
    'General',
    'Appearance',
    'Live timing',
    'Notifications',
    'F1 TV token',
    'About',
  ]);
  // General first: language, where the app opens, times and units.
  await expect(nav.getByRole('button', { name: 'General' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 2, name: 'General' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Language' })).toBeVisible();
  await expect(page.getByTestId('theme-picker')).toHaveCount(0);

  // Another section replaces it, in the address too, so a reload stays there.
  await nav.getByRole('button', { name: 'Live timing' }).click();
  await expect(page).toHaveURL(/\/settings#timing$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Live timing' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Language' })).toHaveCount(0);
  const chime = page.getByRole('switch', { name: 'Chime on new messages' });
  await expect(chime).not.toBeChecked();
  await chime.click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Live timing' })).toBeVisible();
  await expect(chime).toBeChecked();

  // Links lead to their section.
  await page.goto('/settings#f1tv-token');
  await expect(nav.getByRole('button', { name: 'F1 TV token' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('extension')).toBeVisible();
});

test('settings saved under the F1 Dash name carry over to Gapline', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('f1dash.settings', JSON.stringify({ state: { language: 'de' }, version: 3 }));
  });
  await page.goto('/settings');
  await expect(page.getByRole('navigation', { name: 'Bereiche der Einstellungen' })).toBeVisible();
  const stored = await page.evaluate(() => [
    localStorage.getItem('f1dash.settings'),
    localStorage.getItem('gapline.settings'),
  ]);
  expect(stored[0]).toBeNull();
  expect(JSON.parse(stored[1]!).state.language).toBe('de');
});
