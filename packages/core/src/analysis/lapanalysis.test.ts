import { describe, expect, it } from 'vitest';
import { boxStats, fastestLaps, filterLaps } from './lapanalysis';
import type { LapRecord } from '../state/state';

const lap = (n: number, time: number | undefined, extra: Partial<LapRecord> = {}): LapRecord => ({
  lap: n,
  t: n * 90_000,
  time,
  sectors: [],
  ...extra,
});

const laps = [
  lap(1, 95_000),
  lap(2, 90_000),
  lap(3, 91_000, { pitIn: true }),
  lap(4, 112_000, { pitOut: true }),
  lap(5, 89_500),
  lap(6, 120_000, { trackStatus: '4' }),
  lap(7, undefined),
  lap(8, 97_000),
];

describe('filterLaps', () => {
  it('drops pit, neutralised and untimed laps unless asked to keep them', () => {
    expect(filterLaps(laps).map((l) => l.lap)).toEqual([1, 2, 5, 8]);
    expect(filterLaps(laps, { includePit: true }).map((l) => l.lap)).toEqual([1, 2, 3, 4, 5, 8]);
    expect(filterLaps(laps, { includeNeutralised: true }).map((l) => l.lap)).toEqual([1, 2, 5, 6, 8]);
  });

  it('cuts laps slower than a share of the best', () => {
    // 107 % of 89.5 s is 95.765 s.
    expect(filterLaps(laps, { cutoffRatio: 1.07 }).map((l) => l.lap)).toEqual([1, 2, 5]);
    expect(filterLaps(laps, { cutoffRatio: 1.03, referenceMs: 92_000 }).map((l) => l.lap)).toEqual([2, 5]);
  });
});

describe('boxStats', () => {
  it('gives quartiles, whiskers and outliers', () => {
    const b = boxStats([1, 2, 3, 4, 5, 6, 7, 8, 30])!;
    expect(b).toMatchObject({ n: 9, min: 1, q1: 3, median: 5, q3: 7, max: 30, whiskerLo: 1, whiskerHi: 8 });
    expect(b.outliers).toEqual([30]);
    expect(b.mean).toBeCloseTo(66 / 9);
    expect(boxStats([])).toBeUndefined();
    expect(boxStats([4])).toMatchObject({ q1: 4, median: 4, q3: 4, stdev: 0 });
  });
});

describe('fastestLaps', () => {
  it('lists the best lap of each driver, or the best laps overall', () => {
    const all = { '1': laps, '44': [lap(2, 89_800), lap(3, 89_600)] };
    expect(fastestLaps(all, 5)).toEqual([
      { num: '1', lap: 5, ms: 89_500 },
      { num: '44', lap: 3, ms: 89_600 },
    ]);
    expect(fastestLaps(all, 3, false).map((l) => `${l.num}/${l.lap}`)).toEqual(['1/5', '44/3', '44/2']);
  });
});
