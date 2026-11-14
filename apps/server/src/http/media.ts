// Team logos, driver photos, cars and flags, kept on disk. The dashboard asks for
// /api/media/<host>/<path> instead of the image server itself: the first request fetches the image,
// every later one (from any browser) is answered from DATA_DIR, and browsers keep it for a year.
// The images' addresses carry a version, so a kept copy does not go out of date; it is still looked
// at again after a month. Only the image servers the dashboard uses are passed through.

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { httpFetch } from '../http';

/** The image servers the dashboard loads from. */
export const MEDIA_HOSTS = new Set(['media.formula1.com', 'flagcdn.com']);

const KEEP_MS = 30 * 86400_000;
/** A missing image (a driver formula1.com has no photo of) is asked for again after a day. */
const MISSING_MS = 86400_000;
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const IMMUTABLE = 'public, max-age=31536000, immutable';

/**
 * The image's address for a request's `/api/media/<host>/<path>` (as sent, still encoded); nothing
 * for other hosts or odd paths.
 */
export function mediaUrl(requestUrl: string): string | undefined {
  const m = /^\/api\/media\/([^/?#]+)\/([^?#]+)$/.exec(requestUrl.split('?')[0]!);
  if (!m || !MEDIA_HOSTS.has(m[1]!)) return undefined;
  const rest = m[2]!;
  // Paths as the dashboard builds them: no dot segments, nothing unusual.
  if (!/^[\w.,~%/-]+$/.test(rest) || /(^|\/)(\.|%2e){1,2}(\/|$)/i.test(rest)) return undefined;
  return `https://${m[1]}/${rest}`;
}

type Fetched = Awaited<ReturnType<typeof httpFetch>>;

interface Meta {
  at: number;
  /** The image's type; none for an image the server does not have. */
  type?: string;
}

export class MediaCache {
  private readonly inflight = new Map<string, Promise<Meta>>();

  constructor(
    private readonly dir: string,
    private readonly fetchImage: (url: string) => Promise<Fetched> = (url) =>
      httpFetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }),
    private readonly now: () => number = Date.now,
  ) {}

  private file(url: string): string {
    return path.join(this.dir, 'cache', 'media', createHash('sha1').update(url).digest('hex'));
  }

  private async meta(url: string): Promise<Meta | undefined> {
    try {
      return JSON.parse(await fs.readFile(`${this.file(url)}.json`, 'utf8')) as Meta;
    } catch {
      return undefined;
    }
  }

  /** The image's file and type, fetched first where there is no copy kept (or an old one). */
  async get(url: string): Promise<{ file: string; type: string } | 'missing'> {
    let meta = await this.meta(url);
    const age = meta ? this.now() - meta.at : Infinity;
    if (!meta || age > (meta.type ? KEEP_MS : MISSING_MS)) {
      try {
        meta = await this.load(url);
      } catch (err) {
        // The image server is out of reach: an old copy will do.
        if (!meta?.type) throw err;
      }
    }
    return meta.type ? { file: this.file(url), type: meta.type } : 'missing';
  }

  private load(url: string): Promise<Meta> {
    const pending = this.inflight.get(url);
    if (pending) return pending;
    const p = (async (): Promise<Meta> => {
      const res = await this.fetchImage(url);
      const file = this.file(url);
      await fs.mkdir(path.dirname(file), { recursive: true });
      let meta: Meta;
      if (res.status === 404 || res.status === 403 || res.status === 410) {
        await res.body?.cancel();
        meta = { at: this.now() };
      } else {
        const type = res.headers.get('content-type') ?? '';
        if (!res.ok || !type.startsWith('image/')) {
          await res.body?.cancel();
          throw new Error(`media ${url}: ${res.status} ${type}`);
        }
        const body = Buffer.from(await res.arrayBuffer());
        if (body.length > MAX_BYTES) throw new Error(`media ${url}: too large`);
        // Written aside first, so a reader never gets half an image.
        const tmp = `${file}.${process.pid}.tmp`;
        await fs.writeFile(tmp, body);
        await fs.rename(tmp, file);
        meta = { at: this.now(), type };
      }
      await fs.writeFile(`${file}.json`, JSON.stringify(meta));
      return meta;
    })().finally(() => this.inflight.delete(url));
    this.inflight.set(url, p);
    return p;
  }
}

export function registerMedia(app: FastifyInstance, cache: MediaCache): void {
  app.get('/api/media/*', async (req, reply) => {
    const url = mediaUrl(req.url);
    if (!url) return reply.code(404).send({ error: 'not an image the dashboard uses' });
    let found: Awaited<ReturnType<MediaCache['get']>>;
    try {
      found = await cache.get(url);
    } catch (err) {
      // Not fetched and no copy: the browser can still try the image server itself.
      req.log.warn({ err, url }, 'image not cached');
      return reply.header('cache-control', 'no-store').redirect(url, 302);
    }
    if (found === 'missing')
      return reply
        .code(404)
        .header('cache-control', `public, max-age=${MISSING_MS / 1000}`)
        .send({ error: 'no such image' });
    reply.header('content-type', found.type).header('cache-control', IMMUTABLE);
    return reply.send(await fs.readFile(found.file));
  });
}
