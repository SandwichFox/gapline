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
  /** Direction the wind blows from, in degrees clockwise from north (0–360). */
  windDeg?: number;
  windGustsKmh?: number;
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

/** The next `count` hourly forecasts from the hour containing `now` onwards. */
export function upcomingForecastHours(
  hours: readonly ForecastHour[],
  now: number,
  count = 6,
): ForecastHour[] {
  const from = Math.floor(now / 3600_000) * 3600_000;
  return hours.filter((h) => h.t >= from).slice(0, count);
}

export const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type CompassPoint = (typeof COMPASS_POINTS)[number];

/** Eight-point compass direction for an angle in degrees from north. */
export function compassPoint(deg: number | undefined): CompassPoint | undefined {
  if (deg === undefined || !Number.isFinite(deg)) return undefined;
  const idx = ((Math.round(deg / 45) % 8) + 8) % 8;
  return COMPASS_POINTS[idx];
}

export type TrackTempLevel = 'cold' | 'cool' | 'warm' | 'hot';
export function trackTempLevel(c: number | undefined): TrackTempLevel | undefined {
  if (c === undefined || !Number.isFinite(c)) return undefined;
  if (c < 20) return 'cold';
  if (c < 32) return 'cool';
  if (c < 42) return 'warm';
  return 'hot';
}

export type AirTempLevel = 'cold' | 'mild' | 'warm' | 'hot';
export function airTempLevel(c: number | undefined): AirTempLevel | undefined {
  if (c === undefined || !Number.isFinite(c)) return undefined;
  if (c < 14) return 'cold';
  if (c < 24) return 'mild';
  if (c < 30) return 'warm';
  return 'hot';
}

export type HumidityLevel = 'dry' | 'moderate' | 'humid' | 'veryHumid';
export function humidityLevel(pct: number | undefined): HumidityLevel | undefined {
  if (pct === undefined || !Number.isFinite(pct)) return undefined;
  if (pct < 40) return 'dry';
  if (pct < 65) return 'moderate';
  if (pct < 85) return 'humid';
  return 'veryHumid';
}

export type PressureLevel = 'low' | 'normal' | 'high';
export function pressureLevel(hPa: number | undefined): PressureLevel | undefined {
  if (hPa === undefined || !Number.isFinite(hPa)) return undefined;
  if (hPa < 1000) return 'low';
  if (hPa <= 1022) return 'normal';
  return 'high';
}

export type WindLevel = 'calm' | 'light' | 'moderate' | 'strong';
export function windLevel(kmh: number | undefined): WindLevel | undefined {
  if (kmh === undefined || !Number.isFinite(kmh)) return undefined;
  if (kmh < 2) return 'calm';
  if (kmh < 12) return 'light';
  if (kmh < 28) return 'moderate';
  return 'strong';
}
