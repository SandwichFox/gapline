// JSON responses cached on disk with a TTL, plus request de-duplication.

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fetchJson } from '../http';

/**
 * How long a failed load answers with the stale copy before trying again. Without it, a source
 * that is down or locked (OpenF1 during a live session) would be asked again on every request,
 * each one waiting for the failure.
 */
export const RETRY_AFTER_FAILURE_MS = 5 * 60_000;

export class DiskCache {
  private readonly inflight = new Map<string, Promise<unknown>>();
  /** When a key's last load failed and its stale copy was used instead. */
  private readonly failed = new Map<string, number>();

  constructor(private readonly dir: string) {}

  private file(key: string): string {
    return path.join(this.dir, 'cache', 'http', `${createHash('sha1').update(key).digest('hex')}.json`);
  }

  async get<T>(key: string, maxAgeMs: number): Promise<T | undefined> {
    try {
      const raw = JSON.parse(await fs.readFile(this.file(key), 'utf8')) as { at: number; value: T };
      return Date.now() - raw.at <= maxAgeMs ? raw.value : undefined;
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    const file = this.file(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ at: Date.now(), value }));
  }

  /** Cached `load()`; on failure falls back to a stale copy if one exists. */
  async wrap<T>(key: string, maxAgeMs: number, load: () => Promise<T>): Promise<T> {
    const fresh = await this.get<T>(key, maxAgeMs);
    if (fresh !== undefined) return fresh;
    const failedAt = this.failed.get(key);
    if (failedAt !== undefined && Date.now() - failedAt < Math.min(maxAgeMs, RETRY_AFTER_FAILURE_MS)) {
      const stale = await this.get<T>(key, Infinity);
      if (stale !== undefined) return stale;
    }
    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;
    const p = (async () => {
      try {
        const value = await load();
        await this.set(key, value);
        this.failed.delete(key);
        return value;
      } catch (err) {
        const stale = await this.get<T>(key, Infinity);
        if (stale !== undefined) {
          this.failed.set(key, Date.now());
          return stale;
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  json<T>(url: string, maxAgeMs: number, init?: Parameters<typeof fetchJson>[1]): Promise<T> {
    return this.wrap(url, maxAgeMs, () => fetchJson<T>(url, init));
  }
}

/** Serialises calls with a minimum spacing, for APIs with rate limits. */
export class RateLimiter {
  private last = 0;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly minIntervalMs: number) {}

  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(async () => {
      const wait = this.last + this.minIntervalMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = Date.now();
      return fn();
    });
    this.chain = next.catch(() => undefined);
    return next;
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
