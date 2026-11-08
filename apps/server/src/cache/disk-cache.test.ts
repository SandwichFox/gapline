import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiskCache, RETRY_AFTER_FAILURE_MS } from './disk-cache';

describe('DiskCache.wrap', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-cache-'));
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('answers from the cache while fresh', async () => {
    const cache = new DiskCache(dir);
    const load = vi.fn().mockResolvedValue(1);
    expect(await cache.wrap('k', 60_000, load)).toBe(1);
    expect(await cache.wrap('k', 60_000, load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('serves the stale copy without asking again for a while after a failure', async () => {
    const cache = new DiskCache(dir);
    await cache.wrap('k', 1000, async () => 'old');
    vi.setSystemTime(Date.now() + 2000);
    const failing = vi.fn().mockRejectedValue(new Error('locked'));
    expect(await cache.wrap('k', 1000, failing)).toBe('old');
    expect(await cache.wrap('k', 1000, failing)).toBe('old');
    // Within the time the copy is fresh for (here shorter than the retry wait), not asked again.
    expect(failing).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1500);
    const working = vi.fn().mockResolvedValue('new');
    expect(await cache.wrap('k', 1000, working)).toBe('new');
    expect(working).toHaveBeenCalledTimes(1);
  });

  it('tries again after the retry wait', async () => {
    const cache = new DiskCache(dir);
    const hour = 3600_000;
    await cache.wrap('k', hour, async () => 'old');
    vi.setSystemTime(Date.now() + hour + 1);
    const failing = vi.fn().mockRejectedValue(new Error('down'));
    expect(await cache.wrap('k', hour, failing)).toBe('old');
    vi.setSystemTime(Date.now() + RETRY_AFTER_FAILURE_MS - 1000);
    expect(await cache.wrap('k', hour, failing)).toBe('old');
    expect(failing).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2000);
    expect(await cache.wrap('k', hour, failing)).toBe('old');
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('throws when there is no copy to fall back on', async () => {
    const cache = new DiskCache(dir);
    await expect(cache.wrap('k', 1000, () => Promise.reject(new Error('down')))).rejects.toThrow('down');
  });
});
