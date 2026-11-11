import { describe, expect, it } from 'vitest';
import {
  airTempLevel,
  compassPoint,
  forecastAt,
  humidityLevel,
  pressureLevel,
  trackTempLevel,
  upcomingForecastHours,
  weatherCondition,
  windLevel,
} from './weather';

describe('weatherCondition', () => {
  it('groups WMO codes', () => {
    expect([0, 1, 2, 3, 45, 53, 63, 80, 82, 73, 95, 99, 10].map(weatherCondition)).toEqual([
      'clear',
      'mainlyClear',
      'partlyCloudy',
      'cloudy',
      'fog',
      'drizzle',
      'rain',
      'showers',
      'showers',
      'snow',
      'thunderstorm',
      'thunderstorm',
      undefined,
    ]);
    expect(weatherCondition(undefined)).toBeUndefined();
  });
});

describe('forecastAt', () => {
  const h = (hour: number, tempC: number) => ({ t: Date.UTC(2026, 9, 25, hour), tempC });
  const hours = [h(18, 25), h(19, 26), h(20, 24)];
  it('takes the nearest hour within 90 minutes', () => {
    expect(forecastAt(hours, Date.UTC(2026, 9, 25, 19, 20))?.tempC).toBe(26);
    expect(forecastAt(hours, Date.UTC(2026, 9, 25, 19, 40))?.tempC).toBe(24);
    expect(forecastAt(hours, Date.UTC(2026, 9, 25, 21, 29))?.tempC).toBe(24);
    expect(forecastAt(hours, Date.UTC(2026, 9, 25, 21, 31))).toBeUndefined();
    expect(forecastAt([], 0)).toBeUndefined();
  });
});

describe('upcomingForecastHours', () => {
  const h = (hour: number) => ({ t: Date.UTC(2026, 10, 11, hour), tempC: 20 - (hour % 3) });
  const hours = Array.from({ length: 12 }, (_, i) => h(18 + i));
  it('returns the next six hours from the current hour', () => {
    const out = upcomingForecastHours(hours, Date.UTC(2026, 10, 11, 20, 10));
    expect(out).toHaveLength(6);
    expect(out[0]?.t).toBe(Date.UTC(2026, 10, 11, 20));
    expect(out[5]?.t).toBe(Date.UTC(2026, 10, 12, 1));
  });
});

describe('weather descriptors and compass points', () => {
  it('classifies FIA track, air, humidity, pressure and wind levels', () => {
    expect(trackTempLevel(28.1)).toBe('cool');
    expect(trackTempLevel(18)).toBe('cold');
    expect(trackTempLevel(36)).toBe('warm');
    expect(trackTempLevel(45)).toBe('hot');
    expect(airTempLevel(20.4)).toBe('mild');
    expect(humidityLevel(91)).toBe('veryHumid');
    expect(pressureLevel(921)).toBe('low');
    expect(pressureLevel(1013)).toBe('normal');
    expect(windLevel(9.4)).toBe('light');
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(135)).toBe('SE');
    expect(compassPoint(225)).toBe('SW');
    expect(compassPoint(350)).toBe('N');
  });
});
