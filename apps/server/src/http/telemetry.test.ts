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
  const td = (s: number, lines: Record<string, unknown>, full = false): FeedEvent => ({
    t: T0 + s * 1000,
    topic: 'TimingData',
    data: { Lines: lines },
    ...(full ? { full } : {}),
  });
  tl.appendAll([
    { t: T0, topic: 'SessionStatus', data: { Status: 'Started' } },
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
