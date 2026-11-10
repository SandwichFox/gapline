import { describe, expect, it } from 'vitest';
import type { SeasonResponse, SeasonResult } from '../protocol/api';
import { pointShare, resultDistribution, seasonStats, standingsProgression } from './season';

const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const res = (pos: number | undefined, team: string, extra: Partial<SeasonResult> = {}): SeasonResult => ({
  pos,
  text: pos ? String(pos) : 'R',
  outcome: pos ? 'finished' : 'dnf',
  points: pos ? (POINTS[pos - 1] ?? 0) : 0,
  team,
  ...extra,
});

// Three rounds: A and B tie on points after round 2, A ahead on countback (a win).
// C moves from Red to Blue after round 1. Round 2 has a sprint.
const season: SeasonResponse = {
  year: 2026,
  drivers: [
    { id: 'a', name: 'A', team: 'red' },
    { id: 'b', name: 'B', team: 'blue' },
    { id: 'c', name: 'C', team: 'blue' },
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
      pole: 'a',
      podium: ['a', 'c', 'b'],
      race: { a: res(1, 'red', { fastestLap: true }), c: res(2, 'red'), b: res(3, 'blue') },
    },
    {
      round: 2,
      name: 'Two',
      date: '2026-03-08',
      pole: 'b',
      podium: ['b', 'c'],
      race: { b: res(2, 'blue'), c: res(1, 'blue'), a: res(undefined, 'red') },
      sprint: { b: { ...res(1, 'blue'), points: 8 }, a: { ...res(2, 'red'), points: 7 } },
    },
    { round: 3, name: 'Three', date: '2026-03-15', podium: [], race: {} },
  ],
};

describe('season', () => {
  it('follows the standings round by round, with countback on ties', () => {
    const p = standingsProgression(season, 'driver');
    expect(p.rounds).toEqual([1, 2]);
    // After round 2: A 25 + 7 = 32, B 15 + 18 + 8 = 41, C 18 + 25 = 43.
    expect(p.points).toEqual({ a: [25, 32], b: [15, 41], c: [18, 43] });
    expect(p.positions).toEqual({ a: [1, 3], b: [3, 2], c: [2, 1] });
    expect(p.ids).toEqual(['c', 'b', 'a']);
    // Teams: C's points count for whichever team C drove for.
    expect(standingsProgression(season, 'team').points).toEqual({ red: [43, 50], blue: [15, 66] });
  });

  it('breaks a tie by most wins, then most second places', () => {
    const tie: SeasonResponse = {
      ...season,
      rounds: [
        {
          round: 1,
          name: 'x',
          date: '',
          podium: [],
          race: { a: res(2, 'red'), b: res(1, 'blue', { points: 18 }) },
        },
      ],
    };
    expect(standingsProgression(tie, 'driver').positions).toEqual({ b: [1], a: [2] });
  });

  it('shares the points and counts the statistics', () => {
    expect(pointShare(season, 'team')).toEqual([
      { id: 'blue', points: 66, share: 66 / 116 },
      { id: 'red', points: 50, share: 50 / 116 },
    ]);
    const a = seasonStats(season, 'driver').find((x) => x.id === 'a')!;
    expect(a).toMatchObject({
      points: 32,
      starts: 2,
      wins: 1,
      podiums: 1,
      poles: 1,
      dnfs: 1,
      fastestLaps: 1,
      sprintWins: 0,
      bestFinish: 1,
      avgFinish: 1,
    });
    const blue = seasonStats(season, 'team').find((x) => x.id === 'blue')!;
    expect(blue).toMatchObject({
      starts: 2,
      wins: 1,
      podiums: 3,
      poles: 1,
      sprintWins: 1,
      pointsFinishes: 3,
    });
  });

  it('counts how often each driver finished where', () => {
    const d = resultDistribution(season);
    expect(d.find((x) => x.id === 'a')).toEqual({ id: 'a', counts: [1], dnf: 1 });
    expect(d.find((x) => x.id === 'c')).toEqual({ id: 'c', counts: [1, 1], dnf: 0 });
    expect(resultDistribution(season, { sprints: true }).find((x) => x.id === 'a')!.counts).toEqual([1, 1]);
  });
});
