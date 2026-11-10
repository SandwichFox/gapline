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
