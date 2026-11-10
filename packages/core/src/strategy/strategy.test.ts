import { describe, expect, it } from 'vitest';
import type { DriverRow } from '../state/selectors';
import { pointKey, type LapRecord } from '../state/state';
import { detectBattles, closingRate } from './battles';
import { gapAtCommonPoint, gapsToLeader } from './gaps';
import { cleanLaps, fitDegradation, observedFreshGain, referencePace } from './pace';
import { currentPitLoss, observedPitLoss, pitLossMode } from './pitloss';
import { predictRejoin, wrapDelta } from './rejoin';
import { lapTimes, simulateExchange, type CarModel } from './undercut';

const lap = (n: number, time: number | undefined, extra: Partial<LapRecord> = {}): LapRecord => ({
  lap: n,
  t: n * 100_000,
  time,
  sectors: [],
  trackStatus: '1',
  ...extra,
});

const row = (num: string, position: number, extra: Partial<DriverRow> = {}): DriverRow =>
  ({ num, tla: num, position, retired: false, inPit: false, ...extra }) as DriverRow;

describe('gaps', () => {
  // A leads; B passed the same points 2.5 s later; C is a lap down (passed lap 9's line 95 s after A).
  const points = {
    A: { [pointKey(10, 0)]: 1_000_000, [pointKey(10, 1)]: 1_040_000, [pointKey(9, 2)]: 905_000 },
    B: { [pointKey(10, 0)]: 1_002_500, [pointKey(9, 2)]: 907_000 },
    C: { [pointKey(9, 2)]: 1_000_000 },
  };

  it('uses the latest common timing point', () => {
    expect(gapAtCommonPoint(points, 'A', 'B')).toBe(2500);
    expect(gapAtCommonPoint(points, 'A', 'C')).toBe(95_000);
    expect(gapAtCommonPoint(points, 'A', 'X')).toBeUndefined();
  });

  it('falls back to feed gaps and summed intervals', () => {
    const rows = [
      row('A', 1),
      row('B', 2),
      row('D', 3, { interval: '+1.500' }),
      row('E', 4, { gapToLeader: '+9.000' }),
    ];
    expect([...gapsToLeader(rows, points)]).toEqual([
      ['A', 0],
      ['B', 2500],
      ['D', 4000],
      ['E', 9000],
    ]);
  });
});

describe('pace', () => {
  const laps = [
    lap(1, 110_000),
    lap(2, 100_000, { compound: 'MEDIUM', tyreAge: 2 }),
    lap(3, 100_200, { compound: 'MEDIUM', tyreAge: 3 }),
    lap(4, 100_400, { compound: 'MEDIUM', tyreAge: 4 }),
    lap(5, 125_000, { compound: 'MEDIUM', tyreAge: 5, trackStatus: '4' }),
    lap(6, 100_800, { compound: 'MEDIUM', tyreAge: 6 }),
    lap(7, 118_000, { compound: 'MEDIUM', tyreAge: 7, pitIn: true }),
  ];

  it('keeps clean laps only', () => {
    expect(cleanLaps(laps).map((l) => l.lap)).toEqual([2, 3, 4, 6]);
    expect(referencePace(laps)).toBe(100_400);
  });

  it('fits degradation per lap of tyre age', () => {
    const deg = fitDegradation(laps.slice(0, 6))!;
    expect(deg.slopeMs).toBeCloseTo(200, 5);
    expect(deg.currentMs).toBeCloseTo(100_800, 5);
    expect(deg.laps).toBe(4);
  });

  it('measures fresh-tyre gain around stops', () => {
    const d = [
      lap(2, 101_000),
      lap(3, 101_200),
      lap(4, 101_400),
      lap(5, 120_000, { pitIn: true }),
      lap(6, 118_000, { pitOut: true, compound: 'HARD' }),
      lap(7, 100_100, { compound: 'HARD' }),
      lap(8, 100_300, { compound: 'HARD' }),
    ];
    // Before: median(101.2, 101.4) = 101.3; after: median(100.1, 100.3) = 100.2
    expect(observedFreshGain({ X: d }, 'HARD')).toBe(1100);
  });
});

describe('pit loss', () => {
  it('switches by track status and prefers overrides', () => {
    expect(pitLossMode('4')).toBe('sc');
    expect(pitLossMode('6')).toBe('vsc');
    expect(pitLossMode('2')).toBe('normal');
    const circuit = { normal: 20_810, sc: 13_500, vsc: 14_340 };
    expect(currentPitLoss({ trackStatus: '1', circuit })).toEqual({
      ms: 20_810,
      mode: 'normal',
      source: 'circuit',
    });
    expect(currentPitLoss({ trackStatus: '4', circuit })).toEqual({
      ms: 13_500,
      mode: 'sc',
      source: 'circuit',
    });
    expect(currentPitLoss({ trackStatus: '1', circuit, observedMs: 22_000 })).toEqual({
      ms: 22_000,
      mode: 'normal',
      source: 'observed',
    });
    expect(currentPitLoss({ trackStatus: '4', circuit, overrideMs: 10_000 }).source).toBe('override');
    expect(currentPitLoss({}).source).toBe('default');
  });

  it('observes pit loss from in- and out-laps', () => {
    const laps = (inLap: number, outLap: number) => [
      lap(2, 100_000),
      lap(3, 100_000),
      lap(4, 100_000),
      lap(5, inLap, { pitIn: true }),
      lap(6, outLap, { pitOut: true }),
    ];
    const stops = { A: [{ lap: 5, inT: 0 }], B: [{ lap: 5, inT: 0 }] };
    expect(observedPitLoss({ A: laps(110_000, 111_000), B: laps(111_000, 112_000) }, stops)).toBe(22_000);
  });
});

describe('rejoin', () => {
  const cars = [
    { num: 'A', gapMs: 0 },
    { num: 'B', gapMs: 5_000 },
    { num: 'C', gapMs: 18_000 },
    { num: 'D', gapMs: 24_000 },
    { num: 'E', gapMs: 121_000 }, // a lap down on a 100 s lap: physically 21 s behind the leader
  ];

  it('places the ghost in race order with neighbours', () => {
    const r = predictRejoin(cars, 'B', 20_000, 100_000)!;
    expect(r.ghostGapMs).toBe(25_000);
    expect(r.position).toBe(4);
    expect(r.ahead).toEqual({ num: 'D', ms: 1_000 });
    expect(r.behind).toEqual({ num: 'E', ms: 96_000 });
  });

  it('flags traffic on track, including lapped cars', () => {
    const r = predictRejoin(cars, 'A', 21_500, 100_000)!;
    expect(r.traffic.map((x) => x.num)).toEqual(['E']);
    expect(wrapDelta(21_500, 121_000, 100_000)).toBe(-500);
  });
});

describe('undercut', () => {
  const car = (paceMs: number, degMs = 0): CarModel => ({
    paceMs,
    degMs,
    freshGainMs: 1000,
    freshDegMs: 0,
    warmupMs: 0,
  });

  it('builds lap times around a stop', () => {
    expect(lapTimes(car(100_000, 100), 1, 4, 20_000)).toEqual([100_100, 119_000, 99_000, 99_000]);
  });

  it('is the fresh-tyre gain on equal pace (hand-computed)', () => {
    // Attacker 0.8 s behind, both 100 s laps, no deg: undercut with k=1 gains one fresh lap (1 s).
    const r = simulateExchange({
      attacker: car(100_000),
      defender: car(100_000),
      gapMs: 800,
      pitLossMs: 20_000,
      k: 1,
      kind: 'undercut',
    });
    expect(r.gapAfterMs).toBe(-200);
    expect(r.verdict).toBe('close');
    const k2 = simulateExchange({
      attacker: car(100_000),
      defender: car(100_000),
      gapMs: 800,
      pitLossMs: 20_000,
      k: 2,
      kind: 'undercut',
    });
    expect(k2.gapAfterMs).toBe(-1200);
    expect(k2.verdict).toBe('yes');
  });

  it('rewards the defender’s degradation and punishes a too-large gap', () => {
    const r = simulateExchange({
      attacker: car(100_000),
      defender: car(100_000, 300),
      gapMs: 1500,
      pitLossMs: 20_000,
      k: 1,
      kind: 'undercut',
    });
    // Defender's old laps: 100.3 then pit lap; extra 0.3 s deg on lap 1 (lap 2/3 equal fresh): 1.5 - 1.0 - 0.3
    expect(r.gapAfterMs).toBe(200);
    expect(r.verdict).toBe('close');
    const far = simulateExchange({
      attacker: car(100_000),
      defender: car(100_000),
      gapMs: 5000,
      pitLossMs: 20_000,
      k: 1,
      kind: 'undercut',
    });
    expect(far.verdict).toBe('no');
  });

  it('overcut works when the defender’s tyres warm up slowly', () => {
    const slowWarmup = { ...car(100_000), warmupMs: 2000 };
    const r = simulateExchange({
      attacker: car(100_000),
      defender: slowWarmup,
      gapMs: 500,
      pitLossMs: 20_000,
      k: 1,
      kind: 'overcut',
    });
    // Defender pits first: loses 1 s fresh advantage window but pays 2 s warm-up -> attacker gains 1 s.
    expect(r.gapAfterMs).toBe(-500);
  });
});

describe('battles', () => {
  it('chains cars within a second and estimates laps to DRS', () => {
    const rows = [
      row('A', 1),
      row('B', 2, { interval: '+0.600' }),
      row('C', 3, { interval: '+0.900' }),
      row('D', 4, { interval: '+2.400' }),
      row('E', 5, { interval: '+8.000' }),
    ];
    // D crosses the line 3.0, 2.8, 2.6, 2.4 s after C on laps 10-13.
    const cross = (n: number, t: number) => ({ ...lap(n, 1), t });
    const laps = {
      C: [cross(10, 1_000_000), cross(11, 1_100_000), cross(12, 1_200_000), cross(13, 1_300_000)],
      D: [cross(10, 1_003_000), cross(11, 1_102_800), cross(12, 1_202_600), cross(13, 1_302_400)],
    };
    expect(closingRate(laps.C, laps.D)).toBeCloseTo(200, 5);
    // A pit stop on the way breaks the comparison.
    expect(closingRate(laps.C, [...laps.D.slice(0, 3), { ...laps.D[3]!, pitIn: true }], 3)).toBeCloseTo(
      200,
      5,
    );
    const { battles, pairs } = detectBattles(rows, laps);
    expect(battles).toHaveLength(1);
    expect(battles[0]!.cars).toEqual(['A', 'B', 'C']);
    expect(pairs.find((p) => p.behind === 'D')).toMatchObject({ intervalMs: 2400, lapsToDrs: 7 });
    expect(pairs.some((p) => p.behind === 'E')).toBe(false);
  });
});
