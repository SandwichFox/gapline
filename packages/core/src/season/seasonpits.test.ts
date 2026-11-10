import { describe, expect, it } from 'vitest';
import type { PitStopsResponse, SeasonResponse, SeasonResult } from '../protocol/api';
import { seasonPitStops } from './seasonpits';

const res = (team: string): SeasonResult => ({ pos: 1, text: '1', outcome: 'finished', points: 0, team });

const season: SeasonResponse = {
  year: 2026,
  drivers: [
    { id: 'a', name: 'Anna A', team: 'red' },
    { id: 'b', name: 'Ben B', team: 'red' },
    { id: 'c', name: 'Cara C', team: 'blue' },
  ],
  teams: [
    { id: 'red', name: 'Red' },
    { id: 'blue', name: 'Blue' },
  ],
  rounds: [
    {
      round: 1,
      name: 'One',
      date: '2026-03-01',
      podium: [],
      race: { a: res('red'), b: res('red'), c: res('blue') },
    },
    { round: 2, name: 'Two', date: '2026-03-08', podium: [], race: { a: res('red'), c: res('blue') } },
  ],
};

const stop = (driver: string, duration: number, lap = 20) => ({ driver, lap, stop: 1, duration });

// Round 1 has a short pit lane (median 20 s), round 2 a long one (median 30 s) and a red-flag stop.
const pits: PitStopsResponse = {
  year: 2026,
  rounds: [
    { round: 1, stops: [stop('a', 19), stop('b', 20), stop('c', 21)] },
    { round: 2, stops: [stop('a', 29), stop('c', 31), stop('c', 30, 40), stop('a', 80, 50)] },
  ],
};

describe('season pit stops', () => {
  const s = seasonPitStops(season, pits);

  it('leaves out stops far longer than the race’s median', () => {
    expect(s.count).toBe(6);
    expect(s.excluded).toBe(1);
  });

  it('lists the quickest against their race’s median', () => {
    expect(s.fastest.map((x) => [x.driver, x.round, x.duration, x.delta])).toEqual([
      ['a', 1, 19, -1],
      ['a', 2, 29, -1],
      ['b', 1, 20, 0],
      ['c', 2, 30, 0],
      ['c', 1, 21, 1],
      ['c', 2, 31, 1],
    ]);
  });

  it('ranks teams against each race’s median, and how steady they were', () => {
    expect(s.teams.map((t) => [t.id, t.stops, t.delta, t.best.duration])).toEqual([
      ['red', 3, -1, 19],
      ['blue', 3, 1, 30],
    ]);
    expect(s.teams[0]!.spread).toBeCloseTo(Math.sqrt(((1 / 3) ** 2 + (2 / 3) ** 2 + (1 / 3) ** 2) / 3));
  });

  it('gives each race its median and fastest stop', () => {
    expect(s.rounds.map((r) => [r.round, r.median, r.fastest.driver, r.stops])).toEqual([
      [1, 20, 'a', 3],
      [2, 30, 'a', 3],
    ]);
  });

  it('is empty without stops', () => {
    expect(seasonPitStops(season, { year: 2026, rounds: [] })).toMatchObject({
      count: 0,
      teams: [],
      fastest: [],
    });
  });
});

describe('stationary times', () => {
  const timed: PitStopsResponse = {
    year: 2026,
    rounds: [
      {
        round: 1,
        stops: [
          { ...stop('a', 19), stationary: 2.1 },
          { ...stop('b', 20), stationary: 2.5 },
          { ...stop('c', 21), stationary: 2.3 },
        ],
      },
      {
        round: 2,
        stops: [
          { ...stop('a', 29), stationary: 8.4 },
          { ...stop('c', 31), stationary: 2.2 },
          stop('c', 30, 40),
        ],
      },
    ],
  };
  const s = seasonPitStops(season, timed).stationary!;

  it('lists the quickest by time standing still', () => {
    expect(s.count).toBe(5);
    expect(s.fastest.map((x) => [x.driver, x.stationary])).toEqual([
      ['a', 2.1],
      ['c', 2.2],
      ['c', 2.3],
      ['b', 2.5],
      ['a', 8.4],
    ]);
  });

  it('ranks teams by their average, leaving slow stops out of it', () => {
    expect(s.teams.map((t) => [t.id, t.stops, t.median, t.slow, t.best.stationary])).toEqual([
      ['blue', 2, 2.25, 0, 2.2],
      ['red', 3, 2.3, 1, 2.1],
    ]);
  });

  it('is missing without any stationary times', () => {
    expect(seasonPitStops(season, pits).stationary).toBeUndefined();
  });
});

describe('DHL standing times', () => {
  const video = { url: 'https://media.example/a.mp4' };
  const timed: PitStopsResponse = {
    year: 2026,
    rounds: [
      {
        round: 1,
        // OpenF1's tenths give way to DHL's hundredths where DHL has the race.
        stops: [{ ...stop('a', 19), stationary: 2.1 }, stop('b', 20), stop('c', 21)],
        dhl: [
          { driver: 'a', lap: 20, stationary: 2.04, video },
          { driver: 'c', lap: 20, stationary: 2.31 },
          { driver: 'b', lap: 20, stationary: 2.5, irregular: true },
        ],
      },
      // DHL alone, before Jolpica has the stops, and without laps as before 2019.
      { round: 2, stops: [], dhl: [{ driver: 'c', stationary: 1.98 }] },
    ],
  };
  const s = seasonPitStops(season, timed).stationary!;

  it('ranks DHL’s stops, irregular ones left out, with the pit lane time where Jolpica has it', () => {
    expect(s.dhl).toBe(true);
    expect(s.count).toBe(4);
    expect(s.fastest.map((x) => [x.driver, x.round, x.stationary, x.duration, x.video])).toEqual([
      ['c', 2, 1.98, undefined, undefined],
      ['a', 1, 2.04, 19, video],
      ['c', 1, 2.31, 21, undefined],
    ]);
  });

  it('gives each race its quickest, video and all', () => {
    expect(s.rounds[1]).toMatchObject({ driver: 'a', stationary: 2.04, video });
    expect(s.rounds[2]).toMatchObject({ driver: 'c', stationary: 1.98 });
  });

  it('still counts the irregular stops in the team figures', () => {
    expect(s.teams.find((t) => t.id === 'red')).toMatchObject({ stops: 2, best: { stationary: 2.04 } });
  });
});

describe('red flags', () => {
  it('leaves out cars held in the pit lane, even when most of the field was', () => {
    const held: PitStopsResponse = {
      year: 2026,
      rounds: [
        {
          round: 1,
          stops: [
            stop('a', 24),
            stop('b', 25),
            stop('c', 26),
            stop('a', 1840, 30),
            stop('b', 1842, 30),
            stop('c', 1843, 30),
            stop('b', 1845, 30),
          ],
        },
      ],
    };
    const s = seasonPitStops(season, held);
    expect(s.count).toBe(3);
    expect(s.excluded).toBe(4);
    expect(s.rounds[0]).toMatchObject({ median: 25, stops: 3 });
    expect(s.fastest.map((x) => x.delta)).toEqual([-1, 0, 1]);
  });
});
