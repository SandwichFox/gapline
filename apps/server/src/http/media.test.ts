import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { httpFetch } from '../http';
import { MediaCache, mediaUrl, registerMedia } from './media';

const LOGO =
  '/api/media/media.formula1.com/image/upload/c_fit,h_256/q_auto/v1/common/f1/2026/ferrari/logo.webp';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-media-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

function setup(answer: (url: string) => Response | Promise<Response>, now = () => 0) {
  const asked: string[] = [];
  const app = Fastify();
  registerMedia(
    app,
    new MediaCache(
      dir,
      async (url) => {
        asked.push(url);
        // The global Response stands in for undici's.
        return (await answer(url)) as unknown as Awaited<ReturnType<typeof httpFetch>>;
      },
      () => now(),
    ),
  );
  return { app, asked };
}

const image = () => new Response(PNG, { headers: { 'content-type': 'image/png' } });

describe('media', () => {
  it('passes only the dashboard’s image servers, as sent', () => {
    expect(mediaUrl(LOGO)).toBe(
      'https://media.formula1.com/image/upload/c_fit,h_256/q_auto/v1/common/f1/2026/ferrari/logo.webp',
    );
    expect(mediaUrl('/api/media/flagcdn.com/w80/ae.png')).toBe('https://flagcdn.com/w80/ae.png');
    expect(mediaUrl('/api/media/media.formula1.com/flags/United%20States.jpg')).toBe(
      'https://media.formula1.com/flags/United%20States.jpg',
    );
    expect(mediaUrl('/api/media/example.com/a.png')).toBeUndefined();
    expect(mediaUrl('/api/media/flagcdn.com/../x.png')).toBeUndefined();
    expect(mediaUrl('/api/media/flagcdn.com/%2e%2e/x.png')).toBeUndefined();
    expect(mediaUrl('/api/media/flagcdn.com/')).toBeUndefined();
  });

  it('fetches an image once and answers from disk after, for a year in browsers', async () => {
    const { app, asked } = setup(image);
    const [a, b] = await Promise.all([app.inject(LOGO), app.inject(LOGO)]);
    const c = await app.inject(LOGO);
    for (const res of [a, b, c]) {
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(res.rawPayload).toEqual(PNG);
    }
    expect(asked).toHaveLength(1);
  });

  it('remembers a missing image for a day', async () => {
    let t = 0;
    const { app, asked } = setup(
      () => new Response('', { status: 404 }),
      () => t,
    );
    expect((await app.inject(LOGO)).statusCode).toBe(404);
    expect((await app.inject(LOGO)).statusCode).toBe(404);
    expect(asked).toHaveLength(1);
    t = 86400_001;
    await app.inject(LOGO);
    expect(asked).toHaveLength(2);
  });

  it('keeps an old copy when the image server is out of reach', async () => {
    let t = 0;
    let up = true;
    const { app, asked } = setup(
      () => (up ? image() : Promise.reject(new Error('offline'))),
      () => t,
    );
    await app.inject(LOGO);
    up = false;
    t = 31 * 86400_000;
    const res = await app.inject(LOGO);
    expect(res.statusCode).toBe(200);
    expect(res.rawPayload).toEqual(PNG);
    expect(asked).toHaveLength(2);
  });

  it('sends the browser to the image server when there is no copy to fall back on', async () => {
    const { app } = setup(() => Promise.reject(new Error('offline')));
    const res = await app.inject(LOGO);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(mediaUrl(LOGO));
  });

  it('refuses other servers and anything but images', async () => {
    const { app, asked } = setup(() => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    expect((await app.inject('/api/media/example.com/a.png')).statusCode).toBe(404);
    expect(asked).toHaveLength(0);
    expect((await app.inject(LOGO)).statusCode).toBe(302);
  });
});
