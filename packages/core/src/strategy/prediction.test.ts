import { describe, expect, it } from 'vitest';
import type { LapRecord } from '../state/state';
import {
  parseGapToLeader,
  predictionInput,
  predictRace,
  stopsLeft,
  type PredictionCar,
  type PredictionInput,
} from './prediction';

const car = (num: string, gapMs: number, over: Partial<PredictionCar> = {}): PredictionCar => ({
  num,
  gapMs,
  paceMs: 90_000,
  degMs: 50,
  spreadMs: 300,
  tyreAge: 10,
  compound: 'HARD',
  stops: 0,
  penaltyMs: 0,
  ...over,
});

const input = (cars: PredictionCar[], over: Partial<PredictionInput> = {}): PredictionInput => ({
  lap: 40,
  totalLaps: 50,
  kind: 'race',
  cars,
  out: [],
  pitLossMs: 22_000,
  scPitLossMs: 13_000,
  ...over,
});

const quiet = { scPerLap: 0, dnfPerLap: 0 };

describe('predictRace', () => {
  it('makes a big lead late in the race a near certain win', () => {
    const p = predictRace(input([car('1', 0), car('4', 15_000), car('16', 25_000)]), quiet);
    expect(p.odds[0]).toMatchObject({ num: '1' });
    expect(p.odds[0]!.win).toBeGreaterThan(0.99);
    expect(p.odds.reduce((a, o) => a + o.win, 0)).toBeCloseTo(1, 5);
    expect(p.odds.every((o) => o.podium === 1)).toBe(true);
  });

  it('gives a much faster car behind the better chance, and a stop still to make costs it', () => {
    const fast = predictRace(input([car('1', 0), car('4', 3_000, { paceMs: 89_000 })]), quiet);
    expect(fast.odds[0]!.num).toBe('4');
    const stop = predictRace(input([car('1', 0), car('4', 3_000, { paceMs: 89_000, stops: 1 })]), quiet);
    expect(stop.odds.find((o) => o.num === '4')!.win).toBeLessThan(0.05);
  });

  it('keeps a slightly faster car stuck behind: overtaking takes a clear pace advantage', () => {
    const p = predictRace(
      input([car('1', 0), car('4', 500, { paceMs: 89_900, spreadMs: 100 })], { lap: 30 }),
      quiet,
    );
    expect(p.odds.find((o) => o.num === '1')!.win).toBeGreaterThan(0.8);
  });

  it('adds open time penalties at the end', () => {
    const p = predictRace(input([car('1', 0, { penaltyMs: 10_000 }), car('4', 5_000)], { lap: 49 }), quiet);
    expect(p.odds[0]!.num).toBe('4');
  });

  it('counts retirements, and retired cars have no chance', () => {
    const p = predictRace(input([car('1', 0), car('4', 1_000)], { out: ['44'] }), {
      scPerLap: 0,
      dnfPerLap: 0.05,
      runs: 500,
    });
    expect(p.odds.find((o) => o.num === '1')!.dnf).toBeGreaterThan(0.2);
    expect(p.odds.find((o) => o.num === '44')).toMatchObject({ win: 0, dnf: 1, expected: 3 });
  });

  it('lets a safety car bring a car far behind back into it', () => {
    const cars = [car('1', 0), car('4', 20_000, { paceMs: 89_200 })];
    const green = predictRace(input(cars, { lap: 20 }), quiet);
    const sc = predictRace(input(cars, { lap: 20 }), { scPerLap: 0.1, dnfPerLap: 0 });
    expect(sc.odds.find((o) => o.num === '4')!.win).toBeGreaterThan(
      green.odds.find((o) => o.num === '4')!.win,
    );
  });

  it('comes out the same each time for the same lap', () => {
    const i = input([car('1', 0), car('4', 2_000, { paceMs: 89_800 })]);
    expect(predictRace(i, { runs: 300 })).toEqual(predictRace(i, { runs: 300 }));
  });
});

const lap = (n: number, over: Partial<LapRecord> = {}): LapRecord => ({
  lap: n,
  t: n * 90_000,
  time: 90_000 + n * 20,
  sectors: [],
  compound: 'MEDIUM',
  tyreAge: n,
  ...over,
});

describe('predictionInput', () => {
  it('builds the race as it stood after a lap, from the laps driven up to then', () => {
    const laps = {
      '1': Array.from({ length: 12 }, (_, i) => lap(i + 1, { gapToLeader: i ? 'LAP ' + (i + 1) : '' })),
      '4': Array.from({ length: 12 }, (_, i) => lap(i + 1, { gapToLeader: `+${2 + i * 0.1}` })),
      '44': [lap(1, { gapToLeader: '+5.0' }), lap(2, { gapToLeader: '+5.5' })],
      '63': Array.from({ length: 11 }, (_, i) => lap(i + 1, { gapToLeader: '1 LAP' })),
    };
    const p = predictionInput({
      laps,
      upToLap: 10,
      totalLaps: 50,
      kind: 'race',
      pitLossMs: 22_000,
      scPitLossMs: 13_000,
      penaltiesMs: { '4': 5_000 },
    })!;
    expect(p.lap).toBe(10);
    expect(p.cars.map((c) => c.num)).toEqual(['1', '4', '63']);
    expect(p.cars[1]).toMatchObject({ gapMs: 2900, stops: 1, penaltyMs: 5_000, compound: 'MEDIUM' });
    expect(p.cars[2]!.gapMs).toBeGreaterThan(80_000);
    expect(p.out).toEqual(['44']);
    expect(
      predictionInput({ laps, upToLap: 10, totalLaps: 50, kind: 'qualifying', pitLossMs: 1, scPitLossMs: 1 }),
    ).toBeUndefined();
    expect(
      predictionInput({
        laps,
        upToLap: 10,
        totalLaps: undefined,
        kind: 'race',
        pitLossMs: 1,
        scPitLossMs: 1,
      }),
    ).toBeUndefined();
  });

  it('reads the gaps as the feed gives them', () => {
    expect(parseGapToLeader('+1.234', 90_000)).toBe(1234);
    expect(parseGapToLeader('2 LAPS', 90_000)).toBe(180_000);
    expect(parseGapToLeader('LAP 12', 90_000)).toBe(0);
    expect(parseGapToLeader(undefined, 90_000)).toBe(0);
  });

  it('knows the stops still to make', () => {
    const one = [lap(1, { compound: 'MEDIUM', tyreAge: 1 })];
    expect(stopsLeft(one, 30, 'race')).toBe(1);
    expect(stopsLeft(one, 30, 'sprint')).toBe(0);
    const two = [lap(1, { compound: 'MEDIUM' }), lap(20, { compound: 'HARD', tyreAge: 5 })];
    expect(stopsLeft(two, 20, 'race')).toBe(0);
    expect(stopsLeft([lap(1, { compound: 'INTERMEDIATE' })], 30, 'race')).toBe(0);
    expect(
      stopsLeft(
        [lap(1, { compound: 'SOFT', tyreAge: 1 }), lap(2, { compound: 'HARD', tyreAge: 1 })],
        100,
        'race',
      ),
    ).toBe(2);
  });
});
