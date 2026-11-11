// Weather forecasts from Open-Meteo (https://open-meteo.com, free, no key, CC BY 4.0). Requests
// are cached for half an hour; the free service limits requests per day and IP.

import type { ForecastHour } from '@gapline/core';
import type { DiskCache } from '../cache/disk-cache';

const BASE = process.env.OPEN_METEO_URL ?? 'https://api.open-meteo.com/v1/forecast';
const HOURLY =
  'temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const CURRENT = 'temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m';

interface Raw {
  hourly?: {
    time: number[];
    temperature_2m?: (number | null)[];
    precipitation_probability?: (number | null)[];
    precipitation?: (number | null)[];
    weather_code?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    wind_direction_10m?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
  };
  current?: {
    time: number;
    temperature_2m?: number;
    precipitation?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    wind_gusts_10m?: number;
  };
}

export interface Forecast {
  hours: ForecastHour[];
  current?: ForecastHour;
}

const value = (v: number | null | undefined) => (v === null || v === undefined ? undefined : v);

export function parseForecast(raw: Raw): Forecast {
  const h = raw.hourly;
  const hours: ForecastHour[] = (h?.time ?? []).map((t, i) => ({
    t: t * 1000,
    tempC: value(h?.temperature_2m?.[i]),
    rainChance: value(h?.precipitation_probability?.[i]),
    rainMm: value(h?.precipitation?.[i]),
    windKmh: value(h?.wind_speed_10m?.[i]),
    windDeg: value(h?.wind_direction_10m?.[i]),
    windGustsKmh: value(h?.wind_gusts_10m?.[i]),
    code: value(h?.weather_code?.[i]),
  }));
  const c = raw.current;
  return {
    hours,
    current: c
      ? {
          t: c.time * 1000,
          tempC: c.temperature_2m,
          rainMm: c.precipitation,
          windKmh: c.wind_speed_10m,
          windDeg: c.wind_direction_10m,
          windGustsKmh: c.wind_gusts_10m,
          code: c.weather_code,
        }
      : undefined,
  };
}

export class OpenMeteo {
  constructor(
    private readonly cache: DiskCache,
    private readonly base = BASE,
  ) {}

  /** Hourly forecast for 16 days and the current weather at a place (rounded to ~1 km). */
  async forecast(lat: number, lon: number): Promise<Forecast> {
    const url =
      `${this.base}?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}` +
      `&hourly=${HOURLY}&current=${CURRENT}&forecast_days=16&timezone=UTC&timeformat=unixtime`;
    return parseForecast(await this.cache.json<Raw>(url, 30 * 60_000));
  }
}
