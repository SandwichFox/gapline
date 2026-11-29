import Fastify from 'fastify';
import type { FeedEvent, TowerLog } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import type { LiveSource } from '../live/live-service';
import { Timeline } from '../timeline/timeline';
import { registerTowerLog } from './towerlog';

const T0 = Date.UTC(2026, 9, 25, 20);

function app(timeline?: Timeline) {
  const server = Fastify();
  registerTowerLog(server, { live: { timeline } as unknown as LiveSource });
  return server;
}

const td = (s: number, lines: Record<string, unknown>, full = false): FeedEvent => ({
  t: T0 + s * 1000,
  topic: 'TimingData',
  data: { Lines: lines },
  ...(full ? { full } : {}),
});

describe('GET /api/live/tower-log', () => {
  it('lists the tower changes over the last minutes', async () => {
    const tl = new Timeline();
    tl.appendAll([
      td(
        0,
        { '44': { Position: '1', GapToLeader: 'LAP 1' }, '1': { Position: '2', GapToLeader: '+1.200' } },
        true,
      ),
      td(200, { '1': { GapToLeader: '+1.500' } }),
      td(400, { '1': { GapToLeader: '+0.900' } }),
      td(500, {
        '1': { Position: '1', GapToLeader: 'LAP 3' },
        '44': { Position: '2', GapToLeader: '+0.300' },
      }),
    ]);
    const res = await app(tl).inject({ url: '/api/live/tower-log?window=300000' });
    expect(res.statusCode).toBe(200);
    const log = res.json<TowerLog>();
    expect([log.from, log.to]).toEqual([T0 + 200_000, T0 + 500_000]);
    // The state at the start, then each change after it.
    expect(log.drivers['1']!.gap).toEqual([
      [T0 + 200_000, 1500],
      [T0 + 400_000, 900],
      [T0 + 500_000, 0],
    ]);
    expect(log.drivers['44']!.pos).toEqual([
      [T0 + 200_000, 1],
      [T0 + 500_000, 2],
    ]);
  });

  it('says when there is no live session', async () => {
    expect((await app().inject({ url: '/api/live/tower-log' })).statusCode).toBe(404);
    expect((await app(new Timeline()).inject({ url: '/api/live/tower-log' })).statusCode).toBe(404);
  });

  it('turns down a window that makes no sense', async () => {
    const tl = new Timeline();
    tl.append(td(0, { '1': { Position: '1' } }, true));
    expect((await app(tl).inject({ url: '/api/live/tower-log?window=soon' })).statusCode).toBe(400);
  });
});
