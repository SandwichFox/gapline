import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { registerDesigns } from './designs';

describe('the designs API', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-designs-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server(designsDir = dir) {
    const app = Fastify();
    registerDesigns(app, { dir: designsDir, log: silentLogger });
    await app.ready();
    return app;
  }

  it('lists the folder’s designs, with why a refused one is refused', async () => {
    const midnight = '/* @name Midnight\n * @base broadcast */\n:root{}';
    const leaky = 'a { background: url(https://example.com/x.png) }';
    await fs.writeFile(path.join(dir, 'midnight.css'), midnight);
    await fs.writeFile(path.join(dir, 'leaky.css'), leaky);
    await fs.writeFile(path.join(dir, 'notes.txt'), 'not a design');
    await fs.writeFile(path.join(dir, 'Bad Name.css'), ':root{}');
    const app = await server();
    const res = await app.inject({ url: '/api/designs' });
    expect(res.statusCode).toBe(200);
    expect(res.json().designs).toEqual([
      { id: 'leaky', bytes: Buffer.byteLength(leaky), base: 'f1', error: 'url' },
      { id: 'midnight', bytes: Buffer.byteLength(midnight), name: 'Midnight', base: 'broadcast' },
    ]);
  });

  it('serves a design’s stylesheet, never a refused one or a path outside the folder', async () => {
    await fs.writeFile(path.join(dir, 'midnight.css'), ':root { --page: #000 }');
    await fs.writeFile(path.join(dir, 'leaky.css'), '@import "https://example.com/x.css";');
    const app = await server();
    const ok = await app.inject({ url: '/api/designs/midnight' });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('text/css; charset=utf-8');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.body).toBe(':root { --page: #000 }');
    expect((await app.inject({ url: '/api/designs/midnight.css' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/designs/leaky' })).statusCode).toBe(422);
    expect((await app.inject({ url: '/api/designs/nothing' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/designs/..%2Fsecret' })).statusCode).toBe(404);
  });

  it('lists none without a folder', async () => {
    const app = await server(path.join(dir, 'missing'));
    expect((await app.inject({ url: '/api/designs' })).json()).toEqual({ designs: [] });
  });
});
