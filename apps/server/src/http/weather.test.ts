import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { LiveSource } from '../live/live-service';
import type { Jolpica, JolpicaRace } from '../sources/jolpica';
import { parseForecast, type OpenMeteo } from '../sources/openmeteo';
import { registerWeather } from './weather';

const NOW = Date.UTC(2026, 9, 22, 12);
const HOUR = 3600_000;

const race: JolpicaRace = {
  season: '2026',
  round: '19',
  raceName: 'United States Grand Prix',
  date: '2026-10-25',
  time: '19:00:00Z',
  Circuit: {
    circuitId: 'americas',
    circuitName: 'Circuit of the Americas',
    Location: { lat: '30.1328', long: '-97.6411', locality: 'Austin', country: 'USA' },
  },
  FirstPractice: { date: '2026-10-23', time: '17:30:00Z' },
  Qualifying: { date: '2026-10-24', time: '21:00:00Z' },
};
const later: JolpicaRace = {
  ...race,
  round: '20',
  date: '2026-11-08',
  FirstPractice: undefined,
  Qualifying: undefined,
};

// Open-Meteo's answer: hourly values for the next days, in unix seconds.
const raw = {
  hourly: {
    time: Array.from({ length: 16 * 24 }, (_, i) => (NOW + i * HOUR) / 1000),
    temperature_2m: Array.from({ length: 16 * 24 }, (_, i) => 20 + (i % 24) / 2),
    precipitation_probability: Array.from({ length: 16 * 24 }, () => 10),
    precipitation: Array.from({ length: 16 * 24 }, () => 0),
    weather_code: Array.from({ length: 16 * 24 }, () => 2),
    wind_speed_10m: Array.from({ length: 16 * 24 }, () => null),
  },
  current: { time: NOW / 1000, temperature_2m: 21.5, precipitation: 0, weather_code: 3, wind_speed_10m: 12 },
};

async function server(liveStart?: string) {
  let calls = 0;
  const app = Fastify();
  registerWeather(app, {
    jolpica: { schedule: async () => [race, later] } as unknown as Jolpica,
    openMeteo: {
      forecast: async () => {
        calls++;
        return parseForecast(raw);
      },
    } as unknown as OpenMeteo,
    live: { timeline: liveStart ? { meta: { start: liveStart } } : undefined } as unknown as LiveSource,
    now: () => NOW,
  });
  await app.ready();
  return { app, calls: () => calls };
}

describe('GET /api/weather', () => {
  it('forecasts the sessions within ten days', async () => {
    const { app } = await server();
    const res = await app.inject('/api/weather/2026/19');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.sessions.map((s: { name: string }) => s.name)).toEqual(['Practice 1', 'Qualifying', 'Race']);
    // Race at 19:00 UTC on Sunday: 79 hours after "now".
    expect(body.sessions[2].forecast).toEqual({
      t: Date.UTC(2026, 9, 25, 19),
      tempC: 20 + 7 / 2,
      rainChance: 10,
      rainMm: 0,
      code: 2,
    });
    expect(body.current).toBeUndefined();
  });

  it('asks nobody for a weekend too far ahead', async () => {
    const { app, calls } = await server();
    const res = await app.inject('/api/weather/2026/20');
    expect(res.json().sessions[0].forecast).toBeUndefined();
    expect(calls()).toBe(0);
    expect((await app.inject('/api/weather/2026/99')).statusCode).toBe(404);
  });

  it('gives the weather now at the live session’s circuit', async () => {
    const { app } = await server('2026-10-23T17:30:00Z');
    const body = (await app.inject('/api/weather/live')).json();
    expect(body.round).toBe(19);
    expect(body.current).toMatchObject({ tempC: 21.5, code: 3, windKmh: 12 });
    expect((await (await server()).app.inject('/api/weather/live')).statusCode).toBe(404);
  });
});
