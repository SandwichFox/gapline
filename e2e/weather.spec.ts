import type { RoundWeather, ScheduleResponse } from '../packages/core/src/protocol/api';
import { expect, test } from '@playwright/test';

// The calendar's forecasts, with the schedule and Open-Meteo's answer stood in for (no network).

const DAY = 86_400_000;

test('the next session shows its forecast', async ({ page }) => {
  const now = Date.now();
  const iso = (t: number) => new Date(Math.round(t / 3600_000) * 3600_000).toISOString().slice(0, 19) + 'Z';
  const sessions = [
    { name: 'Practice 1', kind: 'practice' as const, start: iso(now + 2 * DAY) },
    { name: 'Qualifying', kind: 'qualifying' as const, start: iso(now + 3 * DAY) },
    { name: 'Race', kind: 'race' as const, start: iso(now + 4 * DAY) },
  ];
  const year = new Date(now).getFullYear();
  const schedule: ScheduleResponse = {
    year,
    rounds: [
      {
        round: 20,
        name: 'Mexico City Grand Prix',
        circuit: 'Autódromo Hermanos Rodríguez',
        locality: 'Mexico City',
        country: 'Mexico',
        lat: 19.4,
        lon: -99.09,
        sessions,
      },
    ],
  };
  const weather: RoundWeather = {
    year,
    round: 20,
    sessions: sessions.map((s, i) => ({
      ...s,
      forecast: {
        t: Date.parse(s.start),
        tempC: 21 + i,
        rainChance: i === 2 ? 60 : 5,
        code: i === 2 ? 61 : 2,
        windKmh: 9,
      },
    })),
  };
  await page.route('**/api/schedule?**', (route) => route.fulfill({ json: schedule }));
  await page.route('**/api/weather/**', (route) => route.fulfill({ json: weather }));

  await page.goto('/schedule');
  await expect(page.getByTestId('next-forecast')).toContainText('Partly cloudy');
  await expect(page.getByTestId('next-forecast')).toContainText('21°C');
  const race = page.getByTestId('schedule').getByRole('listitem').filter({ hasText: /^Race/ });
  await expect(race.getByTestId('forecast')).toContainText('60 % rain');
  await expect(page.getByRole('link', { name: 'Weather: Open-Meteo' })).toBeVisible();
});

test('the live weather panel copes without a forecast', async ({ page }) => {
  await page.route('**/api/weather/live', (route) => route.fulfill({ status: 404, json: { error: 'none' } }));
  await page.goto('/');
  await expect(page.getByTestId('weather')).toContainText('Dry');
});

test('radar opens from weather, scrubs frames and expands', async ({ page }) => {
  const now = Date.now();
  await page.route('**/api/weather/radar?**', (route) =>
    route.fulfill({
      json: {
        generated: now,
        host: 'https://tilecache.rainviewer.com',
        place: { id: 'br-1940', name: 'Interlagos', circuit: 'Interlagos', lat: -23.7, lon: -46.7 },
        frames: [
          { t: now - 600000, path: '/v2/radar/1', kind: 'past' },
          { t: now, path: '/v2/radar/2', kind: 'past' },
        ],
      },
    }),
  );
  const tile = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
    'base64',
  );
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tile }),
  );
  await page.route('https://tilecache.rainviewer.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tile }),
  );
  await page.goto('/');
  await page.getByTestId('weather').getByRole('button', { name: 'Weather radar' }).click();
  await expect(page.getByRole('dialog', { name: 'Weather radar' })).toBeVisible();
  const radar = page.getByTestId('weather-radar');
  await expect(radar).toContainText('Interlagos');
  const tiles = radar.locator('.radar-tile img');
  await expect(tiles.first()).toBeAttached();
  await expect
    .poll(() => tiles.first().evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(tiles.first()).toHaveAttribute('src', /radar\/2\/256/);
  await radar.getByRole('slider').fill('0');
  await expect(radar.getByRole('slider')).toHaveValue('0');
  await expect(tiles.first()).toHaveAttribute('src', /radar\/1\/256/);
  await radar.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(radar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await radar.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Weather radar' }).last()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Weather radar' })).not.toBeVisible();
});
