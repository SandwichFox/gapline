import { expect, test, type Page } from '@playwright/test';

// The 3D map needs a Mapbox token on the server and the circuit's place on Earth. The demo
// circuit is made up, so both are stood in here, and Mapbox itself turns the token down: no
// requests leave the test.

async function withMapbox(page: Page) {
  await page.route('**/api/status', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), mapboxToken: 'pk.test' } });
  });
  await page.route('**/api/circuits/*/*/geo', (route) =>
    route.fulfill({
      json: { origin: [50.51, 26.03], transform: [0.1, 0, 0, 0, 0.1, 0], rms: 1, source: 'bh-2002' },
    }),
  );
  await page.route(/mapbox\.com/, (route) =>
    route.fulfill({ status: 401, json: { message: 'Not Authorized' } }),
  );
}

// A status request can still be on its way when a short test ends.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

test('without a Mapbox token the track map stays 2D', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('track-map')).toBeVisible();
  await expect(map.getByTestId('map-3d-on')).toHaveCount(0);
});

test('the track map switches to 3D and back, and keeps the choice', async ({ page }) => {
  await withMapbox(page);
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('track-map')).toBeVisible();

  await map.getByTestId('map-3d-on').click();
  await expect(map.getByTestId('track-map-3d')).toBeVisible();
  await expect(map.getByTestId('track-map')).toHaveCount(0);
  // Mapbox turned the token down (or there is no WebGL): the map says so.
  await expect(map.getByTestId('map3d-error')).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(map.getByTestId('track-map-3d')).toBeVisible();
  await map.getByTestId('map-3d-off').click();
  await expect(map.getByTestId('track-map')).toBeVisible();
  await expect(map.getByTestId('track-map-3d')).toHaveCount(0);
});

test('the stream overlay never offers 3D', async ({ page }) => {
  await withMapbox(page);
  await page.goto('/overlay/map?replay=demo-race&lap=6');
  await expect(page.getByTestId('track-map')).toBeVisible();
  await expect(page.getByTestId('map-3d-on')).toHaveCount(0);
});

test('the 3D map’s car model is served', async ({ request }) => {
  const res = await request.get('/models/car.glb');
  expect(res.ok()).toBe(true);
  // A binary glTF, version 2.
  const head = await res.body();
  expect(head.subarray(0, 4).toString()).toBe('glTF');
  expect(head.readUInt32LE(4)).toBe(2);
});

test('the 3D map’s cameras: driver views wait for a selected driver', async ({ page }) => {
  await withMapbox(page);
  await page.goto('/replays/demo-race?lap=6');
  await page.getByTestId('panel-map').getByTestId('map-expand').click();
  const view = page.getByTestId('map-expanded');
  await view.getByTestId('map-3d-on').click();
  await expect(view.getByTestId('track-map-3d')).toBeVisible();

  await expect(view.getByTestId('map3d-view-global')).toHaveAttribute('aria-pressed', 'true');
  for (const v of ['heli', 'chase', 'onboard'])
    await expect(view.getByTestId(`map3d-view-${v}`)).toBeDisabled();
  await view.getByTestId('map3d-view-top').click();
  await expect(view.getByTestId('map3d-view-top')).toHaveAttribute('aria-pressed', 'true');

  // With a driver selected, the chase cam rides along, with a mini map of the circuit.
  await view.getByTestId('map-driver-pick').first().click();
  await view.getByTestId('map3d-view-chase').click();
  await expect(view.getByTestId('map3d-view-chase')).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByTestId('map3d-minimap')).toBeVisible();

  // The options set the light and hide the mini map.
  await view.getByTestId('map-options').click();
  await view.getByTestId('map-light-night').click();
  await expect(view.getByTestId('map-light-night')).toHaveAttribute('aria-pressed', 'true');
  await view.getByTestId('map-option-map3dMiniMap').uncheck();
  await expect(view.getByTestId('map3d-minimap')).toHaveCount(0);
});

test('the track map’s options hide corner numbers and driver codes', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('track-map')).toBeVisible();
  const corners = map.locator('.map-corner');
  await expect(corners.first()).toBeVisible();

  await map.getByTestId('map-options').click();
  await map.getByTestId('map-option-mapCorners').uncheck();
  await expect(corners).toHaveCount(0);
  await map.getByTestId('map-option-mapCodes').uncheck();
  await expect(map.getByTestId('map-option-mapCodes')).not.toBeChecked();
  // Escape closes the menu.
  await page.keyboard.press('Escape');
  await expect(map.getByTestId('map-options-menu')).toHaveCount(0);
});

test('the 3D map in the newer designs: its switch beside the title, Studio’s controls on white', async ({
  page,
}) => {
  await withMapbox(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      'gapline.settings',
      JSON.stringify({ state: { design: 'studio', theme: 'light', map3d: true }, version: 4 }),
    ),
  );
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('track-map-3d')).toBeVisible();
  // 2D and 3D in the panel's header, beside its title.
  await expect(map.locator('.panel-head').getByTestId('map-3d-off')).toBeVisible();
  // The camera's buttons in white with the chosen one in ink, as the design's other controls.
  const cameras = map.locator('.map-camera-controls');
  await expect(cameras).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.94)');
  await expect(cameras.locator('button[aria-pressed="true"]')).toHaveCSS(
    'background-color',
    'rgb(24, 23, 28)',
  );
});
