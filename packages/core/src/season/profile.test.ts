import { describe, expect, it } from 'vitest';
import type { SeasonResponse, SeasonResult } from '../protocol/api';
import { championshipOrder, driverProfile, headToHead, teamProfile } from './profile';

const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const res = (
  pos: number | undefined,
  team: string,
  grid: number,
  extra: Partial<SeasonResult> = {},
): SeasonResult => ({
  pos,
  text: pos ? String(pos) : 'R',
  outcome: pos ? 'finished' : 'dnf',
  points: pos ? (POINTS[pos - 1] ?? 0) : 0,
  grid,
  team,
  ...extra,
});

// A and B drive for Red, C for Blue. Round 1 is a Red one-two; in round 2 A retires from pole but
// wins the sprint. Round 3 is still to come. Points: A 33, B 43, C 40.
const season: SeasonResponse = {
  year: 2026,
  drivers: [
    { id: 'a', name: 'Anna A', code: 'AAA', team: 'red' },
    { id: 'b', name: 'Ben B', code: 'BBB', team: 'red' },
    { id: 'c', name: 'Cara C', code: 'CCC', team: 'blue' },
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
      pole: 'b',
      podium: ['a', 'b', 'c'],
      race: { a: res(1, 'red', 2), b: res(2, 'red', 1), c: res(3, 'blue', 3) },
    },
    {
      round: 2,
      name: 'Two',
      date: '2026-03-08',
      pole: 'a',
      podium: ['b', 'c'],
      race: { b: res(1, 'red', 2), c: res(2, 'blue', 3), a: res(undefined, 'red', 1) },
      sprint: { a: { ...res(1, 'red', 1), points: 8 }, c: { ...res(2, 'blue', 2), points: 7 } },
    },
    { round: 3, name: 'Three', date: '2026-03-15', podium: [], race: {} },
  ],
};

describe('driver profile', () => {
  const p = driverProfile(season, 'a')!;

  it('places the driver in the championship, against the one ahead and the leader', () => {
    expect(p.standing).toEqual({ position: 3, points: 33, rival: { id: 'c', gap: 7 }, behindLeader: 10 });
    expect(driverProfile(season, 'b')!.standing.rival).toEqual({ id: 'c', gap: 3 });
  });

  it('lists every weekend, with the one still to come', () => {
    expect(p.rounds.map((r) => [r.round, r.race?.text, r.sprint?.pos, r.pole, r.upcoming])).toEqual([
      [1, '1', undefined, false, false],
      [2, 'R', 1, true, false],
      [3, undefined, undefined, false, true],
    ]);
    expect(p.cumulative).toEqual([
      { round: 1, points: 25 },
      { round: 2, points: 33 },
    ]);
    expect(p.stats).toMatchObject({ wins: 1, sprintWins: 1, poles: 1, dnfs: 1, points: 33 });
  });

  it('compares the driver with the teammate', () => {
    expect(p.teamPoints).toBe(76);
    expect(p.teamShare).toBeCloseTo(33 / 76);
    expect(p.teammate).toEqual({
      id: 'b',
      points: 43,
      h2h: { race: [1, 1], grid: [1, 1], points: [33, 43], weekends: 2 },
    });
  });

  it('knows no driver who did not race', () => {
    expect(driverProfile(season, 'nobody')).toBeUndefined();
  });
});

describe('team profile', () => {
  const p = teamProfile(season, 'red')!;

  it('places the team and counts its one-twos', () => {
    expect(p.standing).toEqual({ position: 1, points: 76, rival: { id: 'blue', gap: 36 }, behindLeader: 0 });
    expect(p.oneTwos).toBe(1);
    expect(p.stats).toMatchObject({ wins: 2, podiums: 3, dnfs: 1 });
  });

  it('shares the points between its drivers and pits them against each other', () => {
    expect(p.drivers).toEqual([
      { id: 'b', points: 43, races: 2, share: 43 / 76 },
      { id: 'a', points: 33, races: 2, share: 33 / 76 },
    ]);
    expect(p.h2h).toEqual({
      a: 'b',
      b: 'a',
      result: { race: [1, 1], grid: [1, 1], points: [43, 33], weekends: 2 },
    });
  });

  it('lists its cars each weekend, best finish first', () => {
    expect(p.rounds[1]!.results.map((r) => r.driver)).toEqual(['b', 'a']);
    expect(p.rounds.map((r) => r.points)).toEqual([43, 33, 0]);
    expect(p.cumulative.map((c) => c.points)).toEqual([43, 76]);
  });
});

describe('championship order and head to head', () => {
  it('orders drivers and teams by the standings', () => {
    expect(championshipOrder(season, 'driver').map((x) => [x.id, x.position, x.points])).toEqual([
      ['b', 1, 43],
      ['c', 2, 40],
      ['a', 3, 33],
    ]);
    expect(championshipOrder(season, 'team').map((x) => x.id)).toEqual(['red', 'blue']);
  });

  it('keeps entrants without results in the order they came in', () => {
    const empty = { ...season, rounds: [season.rounds[2]!] };
    expect(championshipOrder(empty, 'driver').map((x) => [x.id, x.position, x.points])).toEqual([
      ['a', undefined, 0],
      ['b', undefined, 0],
      ['c', undefined, 0],
    ]);
  });

  it('counts only weekends on the same team when asked', () => {
    expect(headToHead(season, 'a', 'c').weekends).toBe(2);
    expect(headToHead(season, 'a', 'c', 'red').weekends).toBe(0);
  });
});
