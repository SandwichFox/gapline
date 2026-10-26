import { describe, expect, it } from 'vitest';
import { forecastAt, weatherCondition } from './weather';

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
