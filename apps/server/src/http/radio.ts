// Team radio clips: proxied from F1's static host and cached on disk. Only TeamRadio mp3 paths are
// accepted, so this cannot be used to fetch anything else.

import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { httpFetch } from '../http';

export const STATIC_BASE = 'https://livetiming.formula1.com/static/';
const RADIO_PATH = /^\d{4}\/[\w-]+\/[\w-]+\/TeamRadio\/[\w-]+\.mp3$/;

export function isRadioPath(p: string): boolean {
  return RADIO_PATH.test(p);
}

export function registerRadio(app: FastifyInstance, dataDir: string, token: () => string | undefined) {
  const cacheDir = path.join(dataDir, 'cache', 'radio');

  app.get<{ Querystring: { path?: string } }>('/api/radio', async (req, reply) => {
    const p = req.query.path ?? '';
    if (!isRadioPath(p)) return reply.code(400).send({ error: 'invalid radio path' });
    const file = path.join(cacheDir, p);
    reply.header('cache-control', 'public, max-age=31536000, immutable').type('audio/mpeg');
    try {
      await fs.access(file);
      return reply.send(createReadStream(file));
    } catch {
      // not cached yet
    }
    const t = token();
    const res = await httpFetch(STATIC_BASE + p, { headers: t ? { authorization: `Bearer ${t}` } : {} });
    if (!res.ok)
      return reply
        .code(res.status === 404 ? 404 : 502)
        .type('application/json')
        .send({ error: `upstream ${res.status}` });
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buf);
    return reply.send(buf);
  });
}
