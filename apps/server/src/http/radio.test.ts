import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { RadioClips } from '../radio/clips';
import { RadioService } from '../radio/service';
import { TranscriptStore } from '../radio/transcripts';
import { registerRadio } from './radio';

const P = '2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/TeamRadio/VER_3_20261025_155317.mp3';

describe('team radio routes', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-radio-http-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server() {
    const clips = new RadioClips(dir, () => undefined);
    const store = new TranscriptStore(clips.dir);
    await store.put(P, { raw: 'Box box', en: 'Box, box.', de: 'Box, Box.', model: 'm', at: 1 });
    // Cached, so the clip route does not go to F1.
    await fs.mkdir(path.dirname(clips.file(P)), { recursive: true });
    await fs.writeFile(clips.file(P), 'mp3');
    const radio = new RadioService({
      mode: 'off',
      clips,
      store,
      translate: true,
      model: 'm',
      log: silentLogger,
    });
    const app = Fastify();
    registerRadio(app, clips, radio);
    await app.ready();
    return app;
  }

  it('serves the clips', async () => {
    const app = await server();
    const res = await app.inject(`/api/radio?path=${encodeURIComponent(P)}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.body).toBe('mp3');
    expect((await app.inject('/api/radio?path=../etc/passwd')).statusCode).toBe(400);
  });

  it('answers with the transcripts there are', async () => {
    const app = await server();
    const other = P.replace('VER_3', 'NOR_1');
    const res = await app.inject(`/api/radio/transcripts?paths=${P},${other},../x`);
    expect(res.json()).toEqual({
      status: 'off',
      items: { [P]: { state: 'done', en: 'Box, box.', de: 'Box, Box.' } },
    });
    const post = await app.inject({
      method: 'POST',
      url: '/api/radio/transcripts',
      payload: { paths: [P, other] },
    });
    expect(post.json()).toEqual(res.json());
    const bad = await app.inject({ method: 'POST', url: '/api/radio/transcripts', payload: { paths: 'x' } });
    expect(bad.statusCode).toBe(400);
    const many = Array.from({ length: 101 }, () => P);
    expect(
      (await app.inject({ method: 'POST', url: '/api/radio/transcripts', payload: { paths: many } }))
        .statusCode,
    ).toBe(400);
  });
});
