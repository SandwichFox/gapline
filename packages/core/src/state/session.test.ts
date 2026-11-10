import { describe, expect, it } from 'vitest';
import { metaFromSessionInfo, trackLocalToUtc } from './session';

describe('trackLocalToUtc', () => {
  it('converts track-local times with the GMT offset', () => {
    expect(trackLocalToUtc('2026-10-25T15:00:00', '-05:00:00')).toBe('2026-10-25T20:00:00.000Z');
    expect(trackLocalToUtc('2026-12-06T17:00:00', '04:00:00')).toBe('2026-12-06T13:00:00.000Z');
    expect(trackLocalToUtc('2026-03-08T15:00:00', '+11:00:00')).toBe('2026-03-08T04:00:00.000Z');
  });

  it('keeps times that already have a zone', () => {
    expect(trackLocalToUtc('2026-10-25T20:00:00+00:00', '-05:00:00')).toBe('2026-10-25T20:00:00.000Z');
    expect(trackLocalToUtc('2026-10-25T20:00:00Z', undefined)).toBe('2026-10-25T20:00:00.000Z');
    expect(trackLocalToUtc(undefined, '-05:00:00')).toBeUndefined();
    expect(trackLocalToUtc('not a date', '-05:00:00')).toBeUndefined();
  });

  it('is used for live session metadata', () => {
    const meta = metaFromSessionInfo({
      Key: 11396,
      Name: 'Race',
      Type: 'Race',
      StartDate: '2026-10-25T15:00:00',
      EndDate: '2026-10-25T17:00:00',
      GmtOffset: '-05:00:00',
    });
    expect(meta).toMatchObject({
      id: '11396',
      year: 2026,
      start: '2026-10-25T20:00:00.000Z',
      end: '2026-10-25T22:00:00.000Z',
    });
  });
});
