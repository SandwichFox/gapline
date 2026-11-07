import { expect, test } from '@playwright/test';

test('the track map enlarges to the window with the selected driver’s data', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=6');
  const panel = page.getByTestId('panel-map');
  await panel.getByTestId('map-expand').click();

  const view = page.getByTestId('map-expanded');
  await expect(view).toBeVisible();
  await expect(view.getByTestId('track-map')).toBeVisible();
  // The panel keeps a way back; the map itself moved to the enlarged view.
  await expect(panel.getByTestId('track-map')).toHaveCount(0);

  // Nobody selected: the card offers the drivers.
  const card = view.getByTestId('map-driver-card');
  await expect(card.getByTestId('map-driver-pick').first()).toBeVisible();
  await card.getByTestId('map-driver-pick').first().click();
  await expect(card.getByTestId('map-driver-position')).toContainText('P');
  await expect(card.getByTestId('map-driver-speed')).toHaveText(/^\d+$/);
  await expect(card).toContainText('Lap');
  await expect(card.getByTestId('map-driver-tyre')).toBeVisible();

  // Escape goes back to the dashboard, the driver still selected.
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(panel.getByTestId('track-map')).toBeVisible();

  // And the button does too.
  await panel.getByTestId('map-expand').click();
  await expect(card.getByTestId('map-driver-position')).toBeVisible();
  await view.getByTestId('map-collapse').click();
  await expect(view).toHaveCount(0);
});

test('the stream overlay’s map can’t be enlarged', async ({ page }) => {
  await page.goto('/overlay/map?replay=demo-race&lap=6');
  await expect(page.getByTestId('track-map')).toBeVisible();
  await expect(page.getByTestId('map-expand')).toHaveCount(0);
});
