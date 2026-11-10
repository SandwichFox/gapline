import { describe, expect, it } from 'vitest';
import { applyEvents, createState, type LapRecord } from './state';
import { latestCarAt, type CarSample } from './telemetry';
import { selectTyreInfo } from './tower';

describe('selectTyreInfo', () => {
  it('describes the current stint, its best lap and the last stop', () => {
    let s = applyEvents(createState(), [
      {
        t: 0,
        topic: 'TimingAppData',
        full: true,
        data: {
          Lines: {
            '4': {
              Stints: [
                { Compound: 'MEDIUM', New: 'true', StartLaps: 0, TotalLaps: 12 },
                { Compound: 'HARD', New: 'false', StartLaps: 3, TotalLaps: 8 },
              ],
            },
          },
        },
      },
    ]);
    const lap = (n: number, time: number, extra: Partial<LapRecord> = {}): LapRecord => ({
      lap: n,
      t: n * 90_000,
      time,
      sectors: [],
      ...extra,
    });
    s = {
      ...s,
      derived: {
        ...s.derived,
        laps: {
          '4': [
            lap(11, 89_000),
            lap(12, 110_000, { pitIn: true }),
            lap(13, 88_000, { pitOut: true }),
            lap(14, 90_100),
            lap(15, 89_900),
          ],
        },
        pitStops: { '4': [{ lap: 12, inT: 0, laneMs: 21_000 }] },
      },
    };
    expect(selectTyreInfo(s)['4']).toEqual({
      compound: 'HARD',
      isNew: false,
      age: 8,
      stint: 2,
      stintLaps: 5,
      stintStartLap: 13,
      bestStintLapMs: 89_900,
      bestStintLap: 15,
      pitStops: 1,
      lastPitLap: 12,
    });
  });
});

describe('latestCarAt', () => {
  const samples: CarSample[] = [
    [1000, 10000, 200, 6, 100, 0, 0],
    [1250, 10500, 210, 6, 100, 0, 0],
  ];
  it('takes the newest sample up to t while it is fresh', () => {
    expect(latestCarAt(samples, 1200)![0]).toBe(1000);
    expect(latestCarAt(samples, 4000)![0]).toBe(1250);
    expect(latestCarAt(samples, 5000)).toBeUndefined();
    expect(latestCarAt(samples, 500)).toBeUndefined();
    expect(latestCarAt(undefined, 500)).toBeUndefined();
  });
});
