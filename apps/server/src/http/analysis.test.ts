import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { generateDemo } from '../cli/generate-demo';
import type { LiveSource } from '../live/live-service';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore, StoredSession } from '../timeline/store';
import { Timeline } from '../timeline/timeline';
import { registerAnalysis } from './analysis';

describe('GET /api/analysis/:id/laps', () => {
  const demo = generateDemo();
  const tl = new Timeline();
  tl.meta = demo.meta;
  tl.appendAll(demo.events);

  async function server(stored: StoredSession | undefined) {
    let loads = 0;
    const app = Fastify();
    registerAnalysis(app, {
      live: { timeline: tl } as unknown as LiveSource,
      replays: {
        load: async () => {
          loads++;
          return tl;
        },
      } as unknown as ReplayService,
      store: { readMeta: async () => stored } as unknown as SessionStore,
    });
    await app.ready();
    return { app, loads: () => loads };
  }

  it('lists every driver’s laps of a stored session, once loaded', async () => {
    const { app, loads } = await server({
      meta: demo.meta,
      sources: { recording: { complete: true, updatedAt: 1 } },
    });
    const res = await app.inject('/api/analysis/demo-race/laps');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.id).toBe('demo-race');
    expect(body.telemetry).toBe(true);
    expect(body.drivers).toHaveLength(10);
    expect(body.drivers[0]).toMatchObject({ tla: expect.any(String), position: 1 });
    expect(body.laps['4']).toHaveLength(20);
    await app.inject('/api/analysis/demo-race/laps');
    expect(loads()).toBe(1);
    expect((await app.inject('/api/analysis/live/laps')).statusCode).toBe(200);
  });

  it('sums a session up: its result, fastest lap, tyres, penalties, movers and radio', async () => {
    const { app } = await server({
      meta: demo.meta,
      sources: { recording: { complete: true, updatedAt: 1 } },
    });
    const res = await app.inject('/api/analysis/demo-race/summary');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.id).toBe('demo-race');
    expect(body.kind).toBe('race');
    // BRE's five seconds from lap 17, never served.
    expect(body.penaltiesApplied).toBe(true);
    expect(body.result).toHaveLength(10);
    expect(body.result.find((r: { tla: string }) => r.tla === 'BRE')).toMatchObject({
      position: 5,
      penaltyMs: 5000,
    });
    expect(body.fastest).toMatchObject({ time: expect.stringMatching(/^1:\d\d\.\d{3}$/) });
    expect(body.strategies[0].stints.length).toBeGreaterThan(1);
    expect(body.penalties).toMatchObject([{ tla: 'BRE', penalty: '5 s', served: false }]);
  });

  it('previews a session before it is watched: what happened, its rating, the grid', async () => {
    const { app } = await server({
      meta: demo.meta,
      sources: { recording: { complete: true, updatedAt: 1 } },
    });
    const res = await app.inject('/api/analysis/demo-race/preview');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.id).toBe('demo-race');
    expect(body.counts).toMatchObject({ safetyCars: 1, pits: 10 });
    expect(body.rating).toBeGreaterThan(0);
    expect(body.curve).toHaveLength(20);
    expect(body.grid).toHaveLength(10);
    expect(body.podium).toHaveLength(3);
  });

  it('says when a session has to be downloaded first', async () => {
    const { app } = await server(undefined);
    const res = await app.inject('/api/analysis/11396/laps');
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('not-prepared');
    expect((await app.inject('/api/analysis/..%2F/laps')).statusCode).toBe(400);
  });
});

describe('GET /api/analysis/:id/laps.csv', () => {
  const demo = generateDemo();
  const tl = new Timeline();
  tl.meta = demo.meta;
  tl.appendAll(demo.events);

  async function server(stored: StoredSession | undefined) {
    const app = Fastify();
    registerAnalysis(app, {
      live: { timeline: tl } as unknown as LiveSource,
      replays: { load: async () => tl } as unknown as ReplayService,
      store: { readMeta: async () => stored } as unknown as SessionStore,
    });
    await app.ready();
    return app;
  }

  it('sends every lap as a CSV attachment', async () => {
    const app = await server({ meta: demo.meta, sources: { recording: { complete: true, updatedAt: 1 } } });
    const res = await app.inject('/api/analysis/demo-race/laps.csv');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="gapline_\d{4}_.+_laps\.csv"$/);
    expect(res.body.startsWith('\uFEFFdriver,number,name,team,lap,lap_time_s,')).toBe(true);
    const json = (await app.inject('/api/analysis/demo-race/laps')).json();
    const laps = Object.values(json.laps as Record<string, unknown[]>).reduce((n, l) => n + l.length, 0);
    expect(res.body.trim().split('\r\n')).toHaveLength(laps + 1);
    expect((await app.inject('/api/analysis/live/laps.csv')).statusCode).toBe(200);
  });

  it('rejects bad ids and sessions that are not stored', async () => {
    const app = await server(undefined);
    expect((await app.inject('/api/analysis/demo-race/laps.csv')).statusCode).toBe(404);
    expect((await app.inject('/api/analysis/..%2Fetc/laps.csv')).statusCode).toBe(400);
  });
});
