import { expect, test } from '@playwright/test';

// A replay's key moments: passes, pit stops, fastest laps and race control in a strip under the
// player, one click from each.

test('key moments: jump to one, filter them, step through them, hide the strip', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=2');
  const strip = page.getByTestId('key-moments');
  await expect(strip).toBeVisible();
  const moments = strip.getByTestId('moment');
  // The demo race: two passes, the safety car, ten stops, a penalty and the flag, at least.
  await expect(moments.filter({ hasText: 'DUB passes KOV for P2' })).toHaveCount(1);
  await expect(moments.filter({ hasText: 'Safety car' })).toHaveCount(1);
  await expect(moments.filter({ hasText: 'BRE 5 s penalty' })).toHaveCount(1);

  // A click jumps to it: the start of the lap the pass came on.
  await moments.filter({ hasText: 'DUB passes KOV' }).click();
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 5');
  await expect(strip.locator('[data-testid=moment][aria-current]')).toContainText('DUB passes KOV');

  // Only the pit stops; the next one is a key away.
  await page.getByTestId('moments-filter').selectOption('pits');
  await expect(moments).toHaveCount(10);
  await expect(strip.locator('[data-testid=moment]:not([data-kind=pit])')).toHaveCount(0);
  await page.keyboard.press('>');
  await expect(strip.locator('[data-testid=moment][aria-current]')).toContainText('KOV pits');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 9');

  // Hidden, and still so after a reload.
  await page.getByTestId('moments-toggle').click();
  await expect(strip).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('replay-controls')).toBeVisible();
  await expect(page.getByTestId('key-moments')).toHaveCount(0);
  await page.getByTestId('moments-toggle').click();
  await expect(page.getByTestId('moments-filter')).toHaveValue('pits');
});
