import type { RoundWeather, ScheduleResponse } from '../packages/core/src/protocol/api';
import { expect, test, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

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

/** A one-colour 256×256 PNG (RGBA), standing in for a radar or map tile. */
function png([r, g, b, a]: [number, number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const size = 256;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: size }, () => [r, g, b, a]).flat()),
  ]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** RainViewer and the base map stood in for: three frames, their tiles all one colour. */
async function fakeRadar(page: Page, rain: [number, number, number, number]) {
  const now = Date.now();
  await page.route('**/api/weather/radar?**', (route) =>
    route.fulfill({
      json: {
        generated: now,
        host: 'https://tilecache.rainviewer.com',
        place: {
          id: 'br-1940',
          name: 'Interlagos',
          circuit: 'Interlagos',
          lat: -23.7,
          lon: -46.7,
          path: [
            [-46.7, -23.7],
            [-46.69, -23.71],
          ],
        },
        frames: [
          { t: now - 1_200_000, path: '/v2/radar/1', kind: 'past' },
          { t: now - 600_000, path: '/v2/radar/2', kind: 'past' },
          { t: now, path: '/v2/radar/3', kind: 'past' },
        ],
      },
    }),
  );
  const base = png([40, 40, 48, 255]);
  await page.route('https://server.arcgisonline.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: base }),
  );
  const tile = png(rain);
  await page.route('https://tilecache.rainviewer.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tile, headers: { 'access-control-allow-origin': '*' } }),
  );
}

test('the weather panel says where the rain is and opens the radar full screen', async ({ page }) => {
  await fakeRadar(page, [0xc1, 0, 0, 255]);
  await page.goto('/');
  const button = page.getByTestId('weather').getByRole('button', { name: /Weather radar/ });
  await expect(button).toContainText('Heavy rain at the circuit');
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Weather radar' });
  await expect(dialog).toBeVisible();
  const radar = dialog.getByTestId('weather-radar');
  await expect(radar).toContainText('Interlagos');
  await expect(radar.getByTestId('radar-summary')).toContainText('Heavy rain at the circuit');
  await expect(radar.getByRole('list', { name: 'Rain intensity' })).toContainText('Extreme');

  // Every frame has its own layer; only the one picked shows.
  const active = radar.locator('.radar-tile[data-active="true"]');
  await expect(radar.locator('.radar-tile')).toHaveCount(3);
  await expect(active).toHaveAttribute('data-frame', '/v2/radar/3');
  await expect(active.locator('canvas').first()).toBeAttached();
  await expect(radar.getByTestId('radar-timeline')).toContainText('Now');

  await radar.getByRole('button', { name: 'Previous frame' }).click();
  await expect(active).toHaveAttribute('data-frame', '/v2/radar/2');
  await expect(radar.getByTestId('radar-timeline')).toContainText('10 min ago');
  await radar.getByRole('slider').fill('0');
  await expect(active).toHaveAttribute('data-frame', '/v2/radar/1');
  await radar.getByRole('button', { name: 'Next frame' }).click();
  await expect(active).toHaveAttribute('data-frame', '/v2/radar/2');

  await radar.getByRole('button', { name: 'Play' }).click();
  await expect(radar.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(active).toHaveAttribute('data-frame', '/v2/radar/3');
  await radar.getByRole('button', { name: 'Pause' }).click();

  await radar.getByRole('button', { name: 'Region' }).click();
  await expect(radar.getByRole('button', { name: 'Region' })).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await button.click();
  await radar.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toBeVisible();
});

test('the radar says when it is dry around the circuit', async ({ page }) => {
  await fakeRadar(page, [0, 0, 0, 0]);
  await page.goto('/');
  await expect(page.getByTestId('weather-radar-summary')).toContainText('No rain within 150 km');
});

test('the full-screen radar keeps its close action when no frames are available', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('gapline.settings', JSON.stringify({ state: { design: 'broadcast' }, version: 4 })),
  );
  await page.route('**/api/weather/radar?**', (route) =>
    route.fulfill({
      json: {
        generated: Date.now(),
        host: 'https://tilecache.rainviewer.com',
        place: {
          id: 'br-1940',
          name: 'Interlagos',
          circuit: 'Interlagos',
          lat: -23.7,
          lon: -46.7,
          path: [],
        },
        frames: [],
      },
    }),
  );

  await page.goto('/');
  await page
    .getByTestId('weather')
    .getByRole('button', { name: /Weather radar/ })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Weather radar' });
  const radar = dialog.getByTestId('weather-radar');
  await expect(dialog).toBeVisible();
  await expect(radar).toHaveAttribute('data-variant', 'full');
  await expect(radar).toHaveAttribute('data-state', 'empty');
  await expect(radar).toContainText('No radar frames are available right now.');
  await radar.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toBeVisible();
});
