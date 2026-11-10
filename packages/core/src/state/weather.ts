// Weather forecasts for sessions: the F1 feed only measures (temperatures, wind, rain yes/no), so
// conditions and forecasts come from a weather service (Open-Meteo) by the circuit's location.

/** WMO weather interpretation codes, grouped the way a timetable shows them. */
export type WeatherCondition =
  | 'clear'
  | 'mainlyClear'
  | 'partlyCloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'showers'
  | 'snow'
  | 'thunderstorm';

export function weatherCondition(code: number | undefined): WeatherCondition | undefined {
  if (code === undefined || !Number.isFinite(code)) return undefined;
  if (code === 0) return 'clear';
  if (code === 1) return 'mainlyClear';
  if (code === 2) return 'partlyCloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || code === 80) return code === 80 ? 'showers' : 'rain';
  if (code === 81 || code === 82) return 'showers';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunderstorm';
  return undefined;
}

export interface ForecastHour {
  /** Start of the hour (ms). */
  t: number;
  tempC?: number;
  /** Chance of rain in percent. */
  rainChance?: number;
  rainMm?: number;
  windKmh?: number;
  code?: number;
}

/** How far ahead forecasts are shown; further out they say little (Open-Meteo itself goes to 16 days). */
export const FORECAST_HORIZON_DAYS = 10;

/** The forecast hour closest to t, if one is within 90 minutes. */
export function forecastAt(hours: readonly ForecastHour[], t: number): ForecastHour | undefined {
  let best: ForecastHour | undefined;
  for (const h of hours) if (!best || Math.abs(h.t - t) < Math.abs(best.t - t)) best = h;
  return best && Math.abs(best.t - t) <= 90 * 60_000 ? best : undefined;
}
