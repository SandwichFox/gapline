import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatLapTime,
  parseClock,
  parseGap,
  parseGmtOffset,
  parseLapTime,
  parseUtc,
} from './time';

describe('time', () => {
  it('parses and formats lap times', () => {
    expect(parseLapTime('1:39.928')).toBe(99928);
    expect(parseLapTime('33.847')).toBe(33847);
    expect(parseLapTime('')).toBeUndefined();
    expect(parseLapTime('abc')).toBeUndefined();
    expect(formatLapTime(99928)).toBe('1:39.928');
    expect(formatLapTime(33847)).toBe('33.847');
    expect(formatLapTime(60005)).toBe('1:00.005');
  });

  it('parses session clocks', () => {
    expect(parseClock('01:10:28')).toBe((3600 + 10 * 60 + 28) * 1000);
    expect(formatClock(4228000)).toBe('1:10:28');
    expect(formatClock(59000)).toBe('00:59');
  });

  it('parses gaps', () => {
    expect(parseGap('+31.231')).toEqual({ kind: 'time', ms: 31231 });
    expect(parseGap('1L')).toEqual({ kind: 'laps', laps: 1 });
    expect(parseGap('+2 LAPS')).toEqual({ kind: 'laps', laps: 2 });
    expect(parseGap('LAP 31')).toEqual({ kind: 'leader', lap: 31 });
    expect(parseGap('')).toEqual({ kind: 'none' });
  });

  it('parses feed timestamps with 7 fractional digits and without zone', () => {
    expect(parseUtc('2026-10-25T20:40:21.7151486Z')).toBe(Date.UTC(2026, 9, 25, 20, 40, 21, 715));
    expect(parseUtc('2026-10-25T20:53:58')).toBe(Date.UTC(2026, 9, 25, 20, 53, 58));
    expect(parseGmtOffset('-05:00:00')).toBe(-5 * 3600 * 1000);
  });
});
