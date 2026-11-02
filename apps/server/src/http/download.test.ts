import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import Fastify from 'fastify';
import type { SessionMeta } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LiveSource } from '../live/live-service';
import { SessionStore, writeEvents } from '../timeline/store';
import { registerDownload } from './download';

const meta: SessionMeta = {
  id: '11396',
  year: 2026,
  meetingName: 'United States Grand Prix',
  sessionName: 'Race',
  kind: 'race',
};

describe('GET /api/replays/:id/download', () => {
  let dir: string;
  let store: SessionStore;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-dl-'));
    store = new SessionStore(dir);
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server(liveId?: string) {
    const app = Fastify();
    registerDownload(app, {
      store,
      live: { timeline: liveId ? { meta: { id: liveId } } : undefined } as unknown as LiveSource,
    });
    await app.ready();
    return app;
  }

  it('sends the stored session as a gzip attachment', async () => {
    await writeEvents(store.eventsFile('11396', 'f1-archive'), [
      { t: 1, topic: 'SessionInfo', data: { Name: 'Race' }, full: true },
    ]);
    await store.updateSource('11396', meta, 'f1-archive', { complete: true, updatedAt: 1 });
    const res = await (await server()).inject('/api/replays/11396/download');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/gzip');
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="gapline_2026_united-states-grand-prix_race_11396_f1-archive.ndjson.gz"',
    );
    const first = JSON.parse(gunzipSync(res.rawPayload).toString('utf8').split('\n')[0]!);
    expect(first).toMatchObject({ topic: 'SessionInfo' });
  });

  it('refuses unknown sessions and a recording still being written', async () => {
    const app = await server('11396');
    expect((await app.inject('/api/replays/11396/download')).statusCode).toBe(404);
    expect((await app.inject('/api/replays/..%2Fetc/download')).statusCode).toBe(400);
    await writeEvents(store.eventsFile('11396', 'recording'), []);
    await store.updateSource('11396', meta, 'recording', { complete: false, updatedAt: 1 });
    expect((await app.inject('/api/replays/11396/download')).statusCode).toBe(409);
  });
});
