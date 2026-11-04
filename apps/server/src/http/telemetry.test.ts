import Fastify from 'fastify';
import type { FeedEvent } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import type { LiveSource } from '../live/live-service';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import { Timeline } from '../timeline/timeline';
import { registerTelemetry } from './telemetry';

const T0 = Date.UTC(2026, 9, 25, 20);

function timeline(): Timeline {
  const tl = new Timeline();
  tl.meta = {
    id: 'demo-race',
    year: 2026,
    meetingName: 'Mexico City Grand Prix',
    sessionName: 'Race',
    kind: 'race',
  };
  const td = (s: number, lines: Record<string, unknown>, full = false): FeedEvent => ({
    t: T0 + s * 1000,
    topic: 'TimingData',
    data: { Lines: lines },
    ...(full ? { full } : {}),
  });
  tl.appendAll([
    { t: T0, topic: 'SessionStatus', data: { Status: 'Started' } },
    { t: T0, topic: 'DriverList', data: { '44': { RacingNumber: '44', Tla: 'HAM' } }, full: true },
    td(0, { '44': { Line: 1, Position: '1' } }, true),
    td(100, { '44': { NumberOfLaps: 1 } }),
    td(190, { '44': { NumberOfLaps: 2, LastLapTime: { Value: '1:30.000' } } }),
  ]);
  const car = [];
  const pos = [];
  for (let s = 0; s <= 200; s += 0.5) {
    car.push([T0 + s * 1000, 11000, 250, 7, 100, 0, 0]);
    pos.push([T0 + s * 1000, s, s, 0]);
  }
  tl.append({ t: T0, topic: 'TelemetryCar', data: { '44': car } });
  tl.append({ t: T0, topic: 'TelemetryPos', data: { '44': pos } });
  return tl;
}

async function app(stored: boolean) {
  const tl = timeline();
  const server = Fastify();
  registerTelemetry(server, {
    live: { timeline: tl } as unknown as LiveSource,
    replays: { load: async () => tl } as unknown as ReplayService,
    store: { readMeta: async () => (stored ? {} : undefined) } as unknown as SessionStore,
  });
  await server.ready();
  return server;
}

describe('GET /api/telemetry', () => {
  it('returns the samples of one lap with a little padding', async () => {
    const server = await app(true);
    const res = await server.inject('/api/telemetry/demo-race/44/2');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      driver: '44',
      lap: 2,
      start: T0 + 100_000,
      end: T0 + 190_000,
      timeMs: 90_000,
    });
    // 99–191 s at 2 samples per second; the slice is (start-1 s, end+1 s].
    expect(body.car).toHaveLength(184);
    expect(body.pos).toHaveLength(184);
    expect(res.headers['cache-control']).toContain('max-age');
    expect((await server.inject('/api/telemetry/live/44/2')).statusCode).toBe(200);
  });

  it('rejects bad input and unknown laps', async () => {
    const server = await app(true);
    expect((await server.inject('/api/telemetry/demo-race/44/9')).statusCode).toBe(404);
    expect((await server.inject('/api/telemetry/demo-race/abc/2')).statusCode).toBe(400);
    expect((await server.inject('/api/telemetry/..%2Fetc/44/2')).statusCode).toBe(400);
    expect((await server.inject('/api/telemetry/demo-race/44/0')).statusCode).toBe(400);
    const unstored = await app(false);
    expect((await unstored.inject('/api/telemetry/demo-race/44/2')).statusCode).toBe(404);
  });
});

describe('GET /api/telemetry/.../csv', () => {
  it('sends the lap as a CSV attachment with the distance covered', async () => {
    const server = await app(true);
    const res = await server.inject('/api/telemetry/demo-race/44/2/csv');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="gapline_2026_mexico-city-grand-prix_race_ham-lap2-telemetry.csv"',
    );
    expect(res.headers['cache-control']).toContain('max-age');
    expect(
      res.body.startsWith(
        '\uFEFFdriver,lap,time_s,distance_m,speed_kmh,throttle_pct,brake,gear,rpm,drs,x,y,z\r\n',
      ),
    ).toBe(true);
    const rows = res.body.trim().split('\r\n').slice(1);
    // 90 s at 2 samples per second, plus the interpolated ends.
    expect(rows.length).toBeGreaterThan(170);
    expect(rows[0]).toMatch(/^HAM,2,0\.000,0,250,100,0,7,11000,0,/);
    const last = rows.at(-1)!.split(',');
    expect(last[2]).toBe('90.000');
    // 250 km/h for 90 s.
    expect(Number(last[3])).toBeGreaterThan(6200);
    expect((await server.inject('/api/telemetry/live/44/2/csv')).statusCode).toBe(200);
  });

  it('rejects bad input and unknown laps like the JSON endpoint', async () => {
    const server = await app(true);
    expect((await server.inject('/api/telemetry/demo-race/44/9/csv')).statusCode).toBe(404);
    expect((await server.inject('/api/telemetry/demo-race/abc/2/csv')).statusCode).toBe(400);
    expect((await (await app(false)).inject('/api/telemetry/demo-race/44/2/csv')).statusCode).toBe(404);
  });
});
