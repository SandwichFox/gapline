import { describe, expect, it } from 'vitest';
import { boxStats, fastestLaps, filterLaps, qualiProgression } from './lapanalysis';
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

describe('qualiProgression', () => {
  it('computes Q1-Q3 cut-off margins, best sectors and ideal laps', () => {
    const prog = qualiProgression({
      meta: {
        id: 'q',
        year: 2026,
        meetingName: 'Demo GP',
        sessionName: 'Qualifying',
        sessionType: 'Qualifying',
        kind: 'qualifying',
      },
      noEntries: [4, 3, 2],
      telemetry: false,
      drivers: [
        {
          num: '4',
          tla: 'RIV',
          name: 'Alex RIVERA',
          team: 'Aurora',
          color: '#3671C6',
          position: 1,
          qualiTimes: ['1:27.700', '1:27.500', '1:27.300'],
          bestSectors: [27_000, 31_400, 28_800],
        },
        {
          num: '7',
          tla: 'DUB',
          name: 'Jules DUBOIS',
          team: 'Comet',
          color: '#E8002D',
          position: 2,
          qualiTimes: ['1:27.820', '1:27.620', '1:27.420'],
          bestSectors: [27_100, 31_300, 28_900],
        },
        {
          num: '21',
          tla: 'SAN',
          name: 'Teo SANTOS',
          team: 'Comet',
          color: '#E8002D',
          position: 3,
          qualiTimes: ['1:28.080', '1:27.880', undefined],
          bestSectors: [27_200, 31_600, 29_080],
        },
        {
          num: '33',
          tla: 'OKA',
          name: 'Ren OKAFOR',
          team: 'Nimbus',
          color: '#27F4D2',
          position: 4,
          qualiTimes: ['1:28.220', undefined, undefined],
          bestSectors: [27_300, 31_700, 29_220],
        },
      ],
      laps: {},
    })!;
    expect(
      prog.parts.map((p) => [p.part, p.fastest?.tla, p.cutoff?.tla, p.firstOut?.tla, p.firstOut?.gapMs]),
    ).toEqual([
      [1, 'RIV', 'SAN', 'OKA', 140],
      [2, 'RIV', 'DUB', 'SAN', 260],
      [3, 'RIV', undefined, undefined, undefined],
    ]);
    expect(prog.bestSectors).toEqual([27_000, 31_300, 28_800]);
    expect(prog.bestIdealMs).toBe(87_200);
    expect(prog.rows.map((r) => [r.tla, r.knockedOutIn, r.gapMs, r.idealMs, r.gainMs])).toEqual([
      ['RIV', undefined, undefined, 87_200, 100],
      ['DUB', undefined, 120, 87_300, 120],
      ['SAN', 2, 260, 87_880, 0],
      ['OKA', 1, 140, 88_220, 0],
    ]);
  });
});
