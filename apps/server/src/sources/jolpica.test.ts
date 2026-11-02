import { applyEvents, createState, selectDriverRows } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { lapModeEvents, parseJolpicaSessionId, type JolpicaRace } from './jolpica';

const driver = (id: string, code: string, family: string) => ({
  driverId: id,
  code,
  givenName: 'X',
  familyName: family,
});
const result = (
  num: string,
  pos: string,
  grid: string,
  id: string,
  code: string,
  status = 'Finished',
  laps = '3',
) => ({
  number: num,
  position: pos,
  positionText: pos,
  points: '0',
  grid,
  laps,
  status,
  Driver: driver(id, code, code),
  Constructor: { constructorId: 'mercedes', name: 'Mercedes' },
});

const race: JolpicaRace = {
  season: '2021',
  round: '1',
  raceName: 'Test Grand Prix',
  date: '2021-03-28',
  time: '15:00:00Z',
  Circuit: {
    circuitId: 'x',
    circuitName: 'Test Circuit',
    Location: { lat: '0', long: '0', locality: 'Town', country: 'Land' },
  },
  Results: [
    result('44', '1', '2', 'ham', 'HAM'),
    result('33', '2', '1', 'ver', 'VER'),
    result('9', '3', '3', 'maz', 'MAZ', 'Accident', '1'),
  ],
};

// HAM: 90 + 89 + 88 s; VER: 89 + 91 + 89 s; MAZ crashes after lap 1.
const laps = [
  {
    number: 1,
    Timings: [
      { driverId: 'ver', position: '1', time: '1:29.000' },
      { driverId: 'ham', position: '2', time: '1:30.000' },
      { driverId: 'maz', position: '3', time: '1:40.000' },
    ],
  },
  {
    number: 2,
    Timings: [
      { driverId: 'ham', position: '1', time: '1:29.000' },
      { driverId: 'ver', position: '2', time: '1:31.000' },
    ],
  },
  {
    number: 3,
    Timings: [
      { driverId: 'ham', position: '1', time: '1:28.000' },
      { driverId: 'ver', position: '2', time: '1:29.000' },
    ],
  },
];

describe('lapModeEvents', () => {
  const { meta, events } = lapModeEvents(race, laps, [
    { driverId: 'ver', lap: '2', stop: '1', time: '15:04:00', duration: '22.500' },
  ]);
  const end = applyEvents(createState(), events);

  it('identifies the session', () => {
    expect(meta).toMatchObject({
      id: 'jolpica-2021-1',
      year: 2021,
      round: 1,
      kind: 'race',
      meetingName: 'Test Grand Prix',
    });
    expect(parseJolpicaSessionId('jolpica-2021-1')).toEqual({ year: 2021, round: 1 });
  });

  it('computes gaps from cumulative lap times', () => {
    const rows = selectDriverRows(end);
    expect(rows.map((r) => r.tla)).toEqual(['HAM', 'VER', 'MAZ']);
    // HAM 267 s, VER 269 s after three laps.
    expect(rows[1]!.gapToLeader).toBe('+2.000');
    expect(rows[1]!.interval).toBe('+2.000');
    expect(rows[0]!.bestLap.value).toBe('1:28.000');
    expect(rows[2]!.retired).toBe(true);
    expect(rows[2]!.showPosition).toBe(false);
  });

  it('marks overall fastest laps and records pit stops and laps', () => {
    expect(end.derived.pitStops['33']).toMatchObject([{ lap: 2, laneMs: 22500 }]);
    expect(end.derived.laps['44']!.map((l) => l.time)).toEqual([90000, 89000, 88000]);
    expect(end.derived.lapStarts.map((l) => l.lap)).toEqual([1, 2, 3]);
    expect(end.derived.sessionStatusLog.map((s) => s.status)).toEqual([
      'Inactive',
      'Started',
      'Finished',
      'Finalised',
    ]);
  });
});
