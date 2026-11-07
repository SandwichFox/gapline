import { expect, test, type Page } from '@playwright/test';

// The 3D map needs a Mapbox token on the server and the circuit's place on Earth. The demo
// circuit is made up, so both are stood in here, and Mapbox itself turns the token down: no
// requests leave the test.

async function withMapbox(page: Page) {
  await page.route('**/api/status', async (route) => {
    const res = await route.fetch();
    route.fulfill({ response: res, json: { ...(await res.json()), mapboxToken: 'pk.test' } });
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

test('the 3D map’s car models are served', async ({ request }) => {
  for (const part of ['body', 'wheels']) {
    const res = await request.get(`/models/car-${part}.glb`);
    expect(res.ok()).toBe(true);
    // A binary glTF, version 2.
    const head = await res.body();
    expect(head.subarray(0, 4).toString()).toBe('glTF');
    expect(head.readUInt32LE(4)).toBe(2);
  }
});
