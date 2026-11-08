import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { DhlEvent } from '../sources/dhl';
import type { JolpicaRace } from '../sources/jolpica';
import type { OPit, OSession } from '../sources/openf1';
import { addStationary, parseDuration, raceSession, registerPitStops } from './pitstops';

const race = (round: string, date: string, numbers: [string, string, string?][] = []) =>
  ({
    round,
    date,
    Results: numbers.map(([number, driverId, familyName = driverId]) => ({
      number,
      Driver: { driverId, familyName },
    })),
  }) as unknown as JolpicaRace;
const session = (key: number, date: string, name = 'Race'): OSession => ({
  session_key: key,
  meeting_key: key,
  session_name: name,
  session_type: name,
  date_start: date,
  date_end: date,
  year: 2026,
});
const pit = (driver_number: number, lap_number: number, stop_duration: number | null): OPit => ({
  date: '',
  driver_number,
  lap_number,
  stop_duration,
});
const NOW = Date.parse('2026-05-10T00:00:00Z');

describe('pit stops', () => {
  it('reads durations with and without minutes', () => {
    expect(parseDuration('22.345')).toBe(22.345);
    expect(parseDuration('1:02.5')).toBe(62.5);
    expect(parseDuration('')).toBeUndefined();
    expect(parseDuration('n/a')).toBeUndefined();
  });

  it('finds OpenF1’s Grand Prix for a race, a night race included', () => {
    const sessions = [
      session(1, '2026-03-07T05:00:00+00:00', 'Qualifying'),
      session(2, '2026-03-08T04:00:00+00:00'),
      session(3, '2026-11-22T06:00:00+00:00'),
    ];
    expect(raceSession(sessions, { date: '2026-03-08' })?.session_key).toBe(2);
    expect(raceSession(sessions, { date: '2026-11-21' })?.session_key).toBe(3);
    expect(raceSession(sessions, { date: '2026-06-01' })).toBeUndefined();
  });

  it('adds stationary times to the same driver’s stop on the same lap', () => {
    const stops = [
      { driver: 'norris', lap: 20, stop: 1, duration: 22.1 },
      { driver: 'piastri', lap: 21, stop: 1, duration: 22.4 },
    ];
    const num = new Map([
      [4, 'norris'],
      [81, 'piastri'],
    ]);
    expect(
      addStationary(stops, [pit(4, 20, 2.3), pit(81, 22, 2.1), pit(1, 20, 2)], (n) => num.get(n)),
    ).toEqual([
      { driver: 'norris', lap: 20, stop: 1, duration: 22.1, stationary: 2.3 },
      { driver: 'piastri', lap: 21, stop: 1, duration: 22.4 },
    ]);
  });

  it('gathers every race run, looking again soon at the latest, with OpenF1’s stationary times', async () => {
    const asked: [string, number, number][] = [];
    const app = Fastify();
    registerPitStops(app, {
      jolpica: {
        seasonResults: async () => [race('1', '2026-03-08', [['4', 'norris']]), race('2', '2026-05-09')],
        pitStops: async (_year, round, maxAge) => {
          asked.push(['jolpica', round, maxAge!]);
          return round === 1
            ? [
                { driverId: 'norris', lap: '20', stop: '1', time: '', duration: '22.1' },
                { driverId: 'piastri', lap: '21', stop: '1', time: '', duration: 'bad' },
              ]
            : [];
        },
      },
      openf1: {
        sessions: async () => [session(10, '2026-03-08T04:00:00+00:00')],
        pits: async (key, maxAge) => {
          asked.push(['openf1', key, maxAge!]);
          return [pit(4, 20, 2.4)];
        },
      },
      now: () => NOW,
    });
    const res = await app.inject('/api/pitstops/2026');
    expect(res.json()).toEqual({
      year: 2026,
      rounds: [
        { round: 1, stops: [{ driver: 'norris', lap: 20, stop: 1, duration: 22.1, stationary: 2.4 }] },
        { round: 2, stops: [] },
      ],
    });
    expect(asked).toEqual([
      ['jolpica', 1, 30 * 86400_000],
      ['jolpica', 2, 3600_000],
      ['openf1', 10, 30 * 86400_000],
    ]);
    expect((await app.inject('/api/pitstops/2005')).json()).toEqual({ year: 2005, rounds: [] });
    expect((await app.inject('/api/pitstops/x')).statusCode).toBe(400);
  });

  it('keeps the stops when OpenF1 cannot be reached', async () => {
    const app = Fastify();
    registerPitStops(app, {
      jolpica: {
        seasonResults: async () => [race('1', '2026-03-08', [['4', 'norris']])],
        pitStops: async () => [{ driverId: 'norris', lap: '20', stop: '1', time: '', duration: '22.1' }],
      },
      openf1: {
        sessions: async () => [session(10, '2026-03-08T04:00:00+00:00')],
        pits: async () => {
          throw new Error('locked');
        },
      },
      now: () => NOW,
    });
    expect((await app.inject('/api/pitstops/2026')).json().rounds[0].stops).toEqual([
      { driver: 'norris', lap: 20, stop: 1, duration: 22.1 },
    ]);
  });

  it('takes DHL’s standing times and video where DHL has the race, without asking OpenF1', async () => {
    const asked: string[] = [];
    const ages: number[] = [];
    const dhlRace: DhlEvent = {
      date: '2026-03-08',
      title: 'AUSTRALIAN GRAND PRIX 2026',
      stops: [
        { team: 'Audi', lastName: 'Hulkenberg', time: 2.04, lap: 20 },
        { team: 'McLaren', lastName: 'Unknown', time: 2.1, lap: 20 },
        { team: 'McLaren', lastName: 'Norris', time: 2.31, lap: 21, irregular: true },
      ],
      video: { url: 'https://media.example/v.mp4' },
    };
    const app = Fastify();
    registerPitStops(app, {
      jolpica: {
        seasonResults: async () => [
          race('1', '2026-03-08', [
            ['27', 'hulkenberg', 'Hülkenberg'],
            ['4', 'norris', 'Norris'],
          ]),
          race('2', '2026-05-09', [['4', 'norris', 'Norris']]),
        ],
        pitStops: async () => [{ driverId: 'norris', lap: '21', stop: '1', time: '', duration: '22.1' }],
      },
      openf1: {
        sessions: async () => [
          session(10, '2026-03-08T04:00:00+00:00'),
          session(11, '2026-05-09T04:00:00+00:00'),
        ],
        pits: async (key) => {
          asked.push(`openf1:${key}`);
          return [];
        },
      },
      dhl: {
        season: async (_year, maxAge) => {
          ages.push(maxAge(dhlRace), maxAge({ title: '', stops: [] }));
          return [dhlRace, { title: 'not run yet', stops: [] }];
        },
      },
      now: () => NOW,
    });
    const res = (await app.inject('/api/pitstops/2026')).json();
    expect(res.rounds[0].dhl).toEqual([
      { driver: 'hulkenberg', lap: 20, stationary: 2.04, video: { url: 'https://media.example/v.mp4' } },
      { driver: 'norris', lap: 21, stationary: 2.31, irregular: true },
    ]);
    expect(res.rounds[1].dhl).toBeUndefined();
    expect(asked).toEqual(['openf1:11']);
    expect(ages).toEqual([30 * 86400_000, 3600_000]);
  });

  it('keeps the stops when DHL cannot be reached', async () => {
    const app = Fastify();
    registerPitStops(app, {
      jolpica: {
        seasonResults: async () => [race('1', '2026-03-08')],
        pitStops: async () => [{ driverId: 'norris', lap: '20', stop: '1', time: '', duration: '22.1' }],
      },
      dhl: {
        season: async () => {
          throw new Error('down');
        },
      },
      now: () => NOW,
    });
    expect((await app.inject('/api/pitstops/2026')).json().rounds[0]).toEqual({
      round: 1,
      stops: [{ driver: 'norris', lap: 20, stop: 1, duration: 22.1 }],
    });
  });
});
