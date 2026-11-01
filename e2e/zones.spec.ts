import { expect, test } from '@playwright/test';

// The demo race's cars open their DRS twice early in each lap (see generate-demo.ts), with no
// detection point in the data; with the server's answer stood in, the map draws the rest.

test('the demo race shows the DRS zones its cars used', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('map-zone')).toHaveCount(2);
  await expect(map.getByTestId('map-detection')).toHaveCount(0);
  const legend = map.getByTestId('map-zone-legend');
  await expect(legend).toContainText('DRS zones');
  await expect(legend).not.toContainText('Detection');
  await expect(legend).not.toContainText('approx.');
});

test('the track map draws DRS zones and detection points, and hides them on request', async ({ page }) => {
  await page.route('**/api/analysis/demo-race/zones', (route) =>
    route.fulfill({
      json: {
        zones: {
          kind: 'drs',
          zones: [
            [0.9, 0.05],
            [0.4, 0.5],
          ],
          detection: [0.85],
          activation: [],
          source: 'telemetry',
        },
      },
    }),
  );
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('map-zone')).toHaveCount(2);
  await expect(map.getByTestId('map-detection')).toHaveCount(1);
  await expect(map.getByTestId('map-activation')).toHaveCount(0);
  const legend = map.getByTestId('map-zone-legend');
  await expect(legend).toContainText('DRS zones');
  await expect(legend).toContainText('Detection');
  await expect(legend).not.toContainText('approx.');

  await legend.getByTestId('map-zones-toggle').click();
  await expect(map.getByTestId('map-zone')).toHaveCount(0);
  await expect(map.getByTestId('map-detection')).toHaveCount(0);
  await expect(legend.getByTestId('map-zones-toggle')).toHaveText('Show DRS zones');

  // The choice is kept.
  await page.reload();
  await expect(map.getByTestId('map-zones-toggle')).toHaveText('Show DRS zones');
  await map.getByTestId('map-zones-toggle').click();
  await expect(map.getByTestId('map-zone')).toHaveCount(2);
});

test('published 2026 zones are marked approximate', async ({ page }) => {
  await page.route('**/api/analysis/demo-race/zones', (route) =>
    route.fulfill({
      json: {
        zones: {
          kind: 'aero2026',
          zones: [[0.9, 0.05]],
          detection: [0.85],
          activation: [0.88],
          source: 'published',
          note: 'From the circuit guide',
        },
      },
    }),
  );
  await page.goto('/replays/demo-race?lap=6');
  const map = page.getByTestId('panel-map');
  await expect(map.getByTestId('map-activation')).toHaveCount(1);
  const legend = map.getByTestId('map-zone-legend');
  await expect(legend).toContainText('Straight Mode');
  await expect(legend).toContainText('Overtake activation');
  await expect(legend.getByText('approx.')).toHaveAttribute('title', /From the circuit guide/);
});
