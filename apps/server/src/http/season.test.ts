import { describe, expect, it } from 'vitest';
import type { JolpicaQualifying, JolpicaRace, JolpicaResult } from '../sources/jolpica';
import { classifyResult, normalizeSeason } from './season';

type Extra = Partial<JolpicaRace> & {
  SprintResults?: JolpicaResult[];
  QualifyingResults?: JolpicaQualifying[];
};
const race = (round: string, extra: Extra = {}): JolpicaRace & Extra => ({
  season: '2025',
  round,
  raceName: `Race ${round}`,
  date: `2025-03-0${round}`,
  Circuit: {
    circuitId: 'x',
    circuitName: 'X',
    Location: { lat: '0', long: '0', locality: 'X', country: 'Y' },
  },
  ...extra,
});
const result = (
  driverId: string,
  team: string,
  positionText: string,
  extra: Partial<JolpicaResult> = {},
): JolpicaResult => ({
  number: '1',
  position: positionText,
  positionText,
  points: '0',
  grid: '0',
  laps: '50',
  status: 'Finished',
  Driver: {
    driverId,
    givenName: driverId,
    familyName: driverId.toUpperCase(),
    code: driverId.slice(0, 3).toUpperCase(),
  },
  Constructor: { constructorId: team, name: team },
  ...extra,
});

describe('classifyResult', () => {
  it('reads the published position', () => {
    expect(
      ['1', '17', 'R', 'D', 'E', 'W', 'F', 'N'].map((positionText) => classifyResult({ positionText })),
    ).toEqual(['finished', 'finished', 'dnf', 'dsq', 'dsq', 'dns', 'dns', 'nc']);
  });
});

describe('normalizeSeason', () => {
  it('builds rounds with pole, sprint and podium, and the latest team of each driver', () => {
    const s = normalizeSeason(
      2025,
      [race('1'), race('2'), race('3')],
      [
        race('1', {
          Results: [
            result('norris', 'mclaren', '1', {
              points: '25',
              grid: '2',
              FastestLap: { rank: '1', lap: '40' },
            }),
            result('lawson', 'red_bull', '2', { points: '18', grid: '1', status: 'Lapped' }),
            result('stroll', 'aston_martin', 'R', { status: 'Accident' }),
          ],
        }),
        race('2', { Results: [result('lawson', 'rb', '1', { points: '25', number: '30' })] }),
      ],
      [race('2', { SprintResults: [result('lawson', 'rb', '1', { points: '8', grid: '1', number: '30' })] })],
      [
        race('1', {
          QualifyingResults: [
            {
              number: '4',
              position: '1',
              Driver: result('norris', 'mclaren', '1').Driver,
              Constructor: { constructorId: 'mclaren', name: 'McLaren' },
              Q1: '1:30.1',
              Q2: '1:29.8',
              Q3: '1:29.5',
            },
            {
              number: '18',
              position: '16',
              Driver: result('stroll', 'aston_martin', 'R').Driver,
              Constructor: { constructorId: 'aston_martin', name: 'Aston Martin' },
              Q1: '1:31.0',
            },
          ],
        }),
      ],
    );
    expect(s.rounds.map((r) => r.round)).toEqual([1, 2, 3]);
    const [r1, r2, r3] = s.rounds;
    expect(r1).toMatchObject({ pole: 'norris', podium: ['norris', 'lawson'], fastestLap: 'norris' });
    expect(r1!.race.lawson).toMatchObject({ pos: 2, outcome: 'finished', points: 18, team: 'red_bull' });
    expect(r1!.race.stroll).toMatchObject({ pos: undefined, outcome: 'dnf', text: 'R' });
    expect(r1!.quali).toEqual({ norris: { pos: 1, reached: 3 }, stroll: { pos: 16, reached: 1 } });
    expect(r2!.quali).toBeUndefined();
    expect(r2).toMatchObject({ sprintPole: 'lawson', sprintWinner: 'lawson', pole: undefined });
    expect(r3).toMatchObject({ race: {}, podium: [] });
    expect(s.drivers.find((d) => d.id === 'lawson')).toMatchObject({ team: 'rb', code: 'LAW', number: '30' });
    expect(s.teams.map((t) => t.id).sort()).toEqual(['aston_martin', 'mclaren', 'rb', 'red_bull']);
  });
});
