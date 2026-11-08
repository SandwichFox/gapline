import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { JolpicaRace } from '../sources/jolpica';
import { parseDuration, registerPitStops } from './pitstops';

const race = (round: string, date: string) => ({ round, date }) as JolpicaRace;
const NOW = Date.parse('2026-05-10T00:00:00Z');

describe('pit stops', () => {
  it('reads durations with and without minutes', () => {
    expect(parseDuration('22.345')).toBe(22.345);
    expect(parseDuration('1:02.5')).toBe(62.5);
    expect(parseDuration('')).toBeUndefined();
    expect(parseDuration('n/a')).toBeUndefined();
  });

  it('gathers every race run, looking again soon at the latest', async () => {
    const asked: [number, number][] = [];
    const app = Fastify();
    registerPitStops(
      app,
      {
        seasonResults: async () => [race('1', '2026-03-08'), race('2', '2026-05-09')],
        pitStops: async (_year, round, maxAge) => {
          asked.push([round, maxAge!]);
          return round === 1
            ? [
                { driverId: 'norris', lap: '20', stop: '1', time: '', duration: '22.1' },
                { driverId: 'piastri', lap: '21', stop: '1', time: '', duration: 'bad' },
              ]
            : [];
        },
      },
      () => NOW,
    );
    const res = await app.inject('/api/pitstops/2026');
    expect(res.json()).toEqual({
      year: 2026,
      rounds: [
        { round: 1, stops: [{ driver: 'norris', lap: 20, stop: 1, duration: 22.1 }] },
        { round: 2, stops: [] },
      ],
    });
    expect(asked).toEqual([
      [1, 30 * 86400_000],
      [2, 3600_000],
    ]);
    expect((await app.inject('/api/pitstops/2005')).json()).toEqual({ year: 2005, rounds: [] });
    expect((await app.inject('/api/pitstops/x')).statusCode).toBe(400);
  });
});
