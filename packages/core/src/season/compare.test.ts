import { describe, expect, it } from 'vitest';
import type { SeasonResponse, SeasonResult } from '../protocol/api';
import { compareDrivers, positionSpread, qualiCutoffs } from './compare';

const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const res = (pos: number | undefined, team: string): SeasonResult => ({
  pos,
  text: pos ? String(pos) : 'R',
  outcome: pos ? 'finished' : 'dnf',
  points: pos ? (POINTS[pos - 1] ?? 0) : 0,
  team,
});
const q = (pos: number, reached: 1 | 2 | 3) => ({ pos, reached });

// A (red) and C (blue) are compared. Round 1: A wins from pole; round 2: A retires, C wins the race
// and A the sprint. Round 3 is still to come.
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
      pole: 'a',
      podium: ['a', 'b', 'c'],
      race: { a: res(1, 'red'), b: res(2, 'red'), c: res(3, 'blue') },
      quali: { a: q(1, 3), c: q(2, 3), b: q(3, 2) },
    },
    {
      round: 2,
      name: 'Two',
      date: '2026-03-08',
      pole: 'c',
      podium: ['c', 'b'],
      race: { c: res(1, 'blue'), b: res(2, 'red'), a: res(undefined, 'red') },
      sprint: { a: { ...res(1, 'red'), points: 8 }, c: { ...res(2, 'blue'), points: 7 } },
      quali: { c: q(1, 3), b: q(2, 3), a: q(3, 2) },
    },
    { round: 3, name: 'Three', date: '2026-03-15', podium: [], race: {} },
  ],
};

describe('compare drivers', () => {
  const c = compareDrivers(season, 'a', 'c');

  it('adds up both seasons, qualifying and sprints included', () => {
    expect(c.a).toMatchObject({
      points: 33,
      races: 2,
      wins: 1,
      poles: 1,
      dnfs: 1,
      q3: 1,
      bestQuali: 1,
      avgQuali: 2,
      bestFinish: 1,
      sprintPoints: 8,
      sprintWins: 1,
    });
    expect(c.b).toMatchObject({ points: 47, wins: 1, podiums: 2, q3: 2, avgQuali: 1.5, avgFinish: 2 });
  });

  it('counts who was ahead, whichever team they drove for', () => {
    expect(c.h2h).toMatchObject({ race: [1, 1], weekends: 2, points: [33, 47] });
    expect(c.quali).toEqual([1, 1]);
  });

  it('follows the points gap round by round', () => {
    expect(c.gap).toEqual([
      { round: 1, a: 25, b: 15, gap: 10 },
      { round: 2, a: 33, b: 47, gap: -14 },
    ]);
  });
});

describe('position spread', () => {
  it('counts every place and orders by the average', () => {
    const { field, rows } = positionSpread(season, 'race');
    expect(field).toBe(3);
    expect(rows.map((r) => [r.id, r.counts, r.out, r.avg])).toEqual([
      ['a', [1, 0, 0], 1, 1],
      ['b', [0, 2, 0], 0, 2],
      ['c', [1, 0, 1], 0, 2],
    ]);
    expect(rows[1]!.spread).toBe(0);
    expect(rows[2]!.spread).toBe(1);
  });

  it('covers sprints and qualifying', () => {
    expect(positionSpread(season, 'sprint').rows.map((r) => r.id)).toEqual(['a', 'c']);
    expect(positionSpread(season, 'quali').rows.map((r) => [r.id, r.avg])).toEqual([
      ['c', 1.5],
      ['a', 2],
      ['b', 2.5],
    ]);
  });

  it('finds the usual Q3 and Q2 cut-offs', () => {
    expect(qualiCutoffs(season)).toEqual({ q3: 2, q2: 3 });
    expect(qualiCutoffs({ ...season, rounds: [season.rounds[2]!] })).toEqual({});
  });
});
