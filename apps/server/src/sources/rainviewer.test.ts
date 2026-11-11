import { describe, expect, it } from 'vitest';
import { parseRadar } from './rainviewer';

describe('radar manifest', () => {
  it('sorts observations and forecasts and drops incomplete frames', () => {
    expect(
      parseRadar({
        generated: 12,
        radar: {
          past: [{ time: 10, path: '/v2/radar/10' }, { time: 11 }],
          nowcast: [{ time: 20, path: '/v2/radar/20' }],
        },
      }),
    ).toEqual({
      generated: 12000,
      host: 'https://tilecache.rainviewer.com',
      frames: [
        { t: 10000, path: '/v2/radar/10', kind: 'past' },
        { t: 20000, path: '/v2/radar/20', kind: 'nowcast' },
      ],
    });
  });
  it('handles a manifest without radar coverage', () => {
    expect(parseRadar({ generated: 12 }).frames).toEqual([]);
  });
});
