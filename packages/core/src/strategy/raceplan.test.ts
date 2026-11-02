import { describe, expect, it } from 'vitest';
import { simulateRacePlan, type RacePlanInput } from './raceplan';

const base: RacePlanInput = {
  startLap: 1,
  totalLaps: 5,
  paceMs: 90000,
  degMs: 0,
  penaltyMs: 0,
  currentCompound: 'SOFT',
  usedCompounds: ['SOFT'],
  requireTwoCompounds: true,
  compounds: { MEDIUM: { gainMs: 1000, degMs: 0, warmupMs: 300 } },
  stops: [],
};
const stop = (lap: number, pitLossMs = 20000) => ({ lap, compound: 'MEDIUM', pitLossMs });

describe('full-race plans', () => {
  it('charges each stop and warm-up once, and resets tyres against the anchor pace', () => {
    const one = simulateRacePlan({ ...base, stops: [stop(3)] });
    expect(one.totalMs).toBe(467300);
    expect(one.laps.map((l) => l.timeMs)).toEqual([90000, 90000, 109300, 89000, 89000]);
    expect(simulateRacePlan({ ...base, stops: [stop(2), stop(4)] }).totalMs).toBe(486600);
  });
  it('charges a time penalty once whether stopping zero, one or two times', () => {
    for (const stops of [[], [stop(3)], [stop(2), stop(4)]]) {
      const clean = simulateRacePlan({ ...base, stops });
      const penalty = simulateRacePlan({ ...base, stops, penaltyMs: 5000 });
      expect(penalty.totalMs - clean.totalMs).toBe(5000);
      expect(penalty.laps.at(-1)!.cumulativeMs).toBe(penalty.totalMs);
    }
  });
  it('compares a neutralised stop without applying it to other stops', () => {
    const green = simulateRacePlan({ ...base, stops: [stop(2), stop(4)] });
    const sc = simulateRacePlan({ ...base, stops: [stop(2, 13000), stop(4)] });
    expect(green.totalMs - sc.totalMs).toBe(7000);
  });
  it('checks actual compounds, including past stints, and exempts wet use and sprints', () => {
    expect(simulateRacePlan(base).compoundRuleMet).toBe(false);
    expect(simulateRacePlan({ ...base, stops: [stop(3)] }).compoundRuleMet).toBe(true);
    expect(simulateRacePlan({ ...base, usedCompounds: ['HARD'] }).compoundRuleMet).toBe(true);
    expect(simulateRacePlan({ ...base, usedCompounds: ['INTERMEDIATE'] }).compoundRuleMet).toBe(true);
    expect(simulateRacePlan({ ...base, requireTwoCompounds: false }).compoundRuleMet).toBe(true);
  });
  it('rejects unordered, duplicate, fractional and out-of-race stops', () => {
    for (const stops of [[stop(3), stop(2)], [stop(3), stop(3)], [stop(2.5)], [stop(0)], [stop(6)]])
      expect(() => simulateRacePlan({ ...base, stops })).toThrow();
    expect(() => simulateRacePlan({ ...base, paceMs: NaN })).toThrow();
  });
  it('starts at the chosen lap and handles a stop on the final lap', () => {
    const result = simulateRacePlan({ ...base, startLap: 5, stops: [stop(5)] });
    expect(result.laps).toHaveLength(1);
    expect(result.totalMs).toBe(109300);
  });
});
