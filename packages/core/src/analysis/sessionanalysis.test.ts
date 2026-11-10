import { describe, expect, it } from 'vitest';
import { detectLongRuns, longRunsByCompound, projectQualifying, theoreticalBest } from './sessionanalysis';
import { applyEvents, createState, type LapRecord } from '../state/state';
import type { FeedEvent } from '../state/types';

const lap = (n: number, time: number | undefined, extra: Partial<LapRecord> = {}): LapRecord => ({
  lap: n,
  t: n * 100_000,
  time,
  sectors: [],
  trackStatus: '1',
  compound: 'MEDIUM',
  tyreAge: n,
  ...extra,
});

describe('detectLongRuns', () => {
  it('finds a steady run, skipping one traffic lap, and fits the degradation', () => {
    const laps = [
      lap(1, undefined, { pitOut: true }),
      ...[2, 3, 4, 5].map((n) => lap(n, 100_000 + n * 80)),
      lap(6, 103_400), // traffic
      ...[7, 8, 9, 10, 11].map((n) => lap(n, 100_000 + n * 80)),
      lap(12, 125_000), // cool-down
      lap(13, undefined, { pitIn: true }),
    ];
    const runs = detectLongRuns('4', laps);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ num: '4', compound: 'MEDIUM', fromLap: 2, toLap: 11, startAge: 2 });
    expect(runs[0]!.laps.map((l) => l.lap)).toEqual([2, 3, 4, 5, 7, 8, 9, 10, 11]);
    expect(runs[0]!.degMs).toBeCloseTo(80, 5);
  });

  it('ignores qualifying runs with cool-down laps and short stints', () => {
    const push = [lap(1, undefined, { pitOut: true })];
    for (let n = 2; n <= 12; n++) push.push(lap(n, n % 2 ? 140_000 : 96_000));
    expect(detectLongRuns('4', push)).toEqual([]);
    const short = [2, 3, 4, 5].map((n) => lap(n, 100_000));
    expect(detectLongRuns('4', short)).toEqual([]);
  });

  it('splits stints at pit stops and drops laps under yellow flags', () => {
    const laps = [
      ...[1, 2, 3, 4, 5, 6].map((n) => lap(n, 100_000, { compound: 'SOFT' })),
      lap(7, undefined, { pitIn: true, compound: 'SOFT' }),
      lap(8, 130_000, { pitOut: true, compound: 'HARD', tyreAge: 0 }),
      ...[9, 10, 11, 12, 13].map((n) => lap(n, 101_000, { compound: 'HARD', tyreAge: n - 8 })),
      lap(14, 101_000, { compound: 'HARD', trackStatus: '2' }),
    ];
    const runs = detectLongRuns('4', laps);
    expect(runs.map((r) => [r.compound, r.fromLap, r.toLap, r.laps.length])).toEqual([
      ['SOFT', 1, 6, 6],
      ['HARD', 9, 13, 5],
    ]);
    expect(longRunsByCompound(runs)).toEqual({
      SOFT: { degMs: 0, paceMs: 100_000, runs: 1, laps: 6 },
      HARD: { degMs: 0, paceMs: 101_000, runs: 1, laps: 5 },
    });
  });
});

const T0 = Date.UTC(2026, 9, 24, 21);
const ev = (s: number, topic: FeedEvent['topic'], data: unknown, full = false): FeedEvent => ({
  t: T0 + s * 1000,
  topic,
  data,
  ...(full ? { full } : {}),
});

describe('theoreticalBest', () => {
  it('sums the best sectors from the timing stats', () => {
    const state = applyEvents(createState(), [
      ev(0, 'TimingData', { Lines: { '1': { BestLapTime: { Value: '1:34.035' } } } }, true),
      ev(
        0,
        'TimingStats',
        { Lines: { '1': { BestSectors: [{ Value: '25.292' }, { Value: '37.185' }, { Value: '31.428' }] } } },
        true,
      ),
    ]);
    expect(theoreticalBest(state, '1')).toEqual({ ms: 93_905, bestMs: 94_035, gainMs: 130 });
    expect(theoreticalBest(state, '2')).toBeUndefined();
  });
});

describe('projectQualifying', () => {
  // Q1 with five cars, three go through. E is on a push lap that will beat B and C.
  const best = (q1: string) => ({ BestLapTimes: [{ Value: q1 }] });
  const snapshot = ev(
    0,
    'TimingData',
    {
      SessionPart: 1,
      NoEntries: [5, 3, 2],
      Lines: {
        A: { ...best('1:35.000'), NumberOfLaps: 5 },
        B: { ...best('1:35.200'), NumberOfLaps: 5 },
        C: { ...best('1:35.400'), NumberOfLaps: 5 },
        D: { ...best('1:35.600'), NumberOfLaps: 5, InPit: true },
        E: { ...best('1:35.800'), NumberOfLaps: 5 },
      },
    },
    true,
  );
  const stats = ev(
    0,
    'TimingStats',
    {
      Lines: {
        E: { BestSectors: [{ Value: '25.000' }, { Value: '38.000' }, { Value: '32.000' }] },
      },
    },
    true,
  );

  it('ranks laps in progress with the driver’s best sectors for the rest of the lap', () => {
    const state = applyEvents(createState(), [
      snapshot,
      stats,
      ev(10, 'TimingData', { Lines: { E: { Sectors: { '0': { Value: '25.100' } } } } }),
    ]);
    const p = projectQualifying(state)!;
    expect(p).toMatchObject({ part: 1, advance: 3, cutoffMs: 95_400, projectedCutoffMs: 95_200 });
    const e = p.rows.find((r) => r.num === 'E')!;
    expect(e).toMatchObject({
      projectedLapMs: 95_100,
      projectedBestMs: 95_100,
      position: 5,
      projectedPosition: 2,
      rescue: true,
    });
    const c = p.rows.find((r) => r.num === 'C')!;
    expect(c).toMatchObject({ position: 3, projectedPosition: 4, danger: true, toCutoffMs: 200 });
    // A is 0.4 s clear of the first car out (C, projected).
    expect(p.rows.find((r) => r.num === 'A')!.toCutoffMs).toBe(-400);
  });

  it('does not project slow first sectors or cars in the pit', () => {
    const state = applyEvents(createState(), [
      snapshot,
      stats,
      ev(10, 'TimingData', { Lines: { E: { Sectors: { '0': { Value: '26.000' } } } } }),
    ]);
    const p = projectQualifying(state)!;
    expect(p.rows.every((r) => r.projectedLapMs === undefined)).toBe(true);
    expect(p.rows.some((r) => r.danger || r.rescue)).toBe(false);
  });
});
