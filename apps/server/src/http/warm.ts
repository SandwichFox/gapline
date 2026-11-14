// Keeps the start page's season data ready: shortly after the server starts, and then every
// quarter of an hour, it asks itself for what the start page loads, so the slow first look-ups
// (a season's pit stops are a few dozen requests to Jolpica and DHL) happen here rather than while
// someone waits for the page. Everything asked for is cached on disk and in memory as usual.

import type { FastifyInstance } from 'fastify';
import type { Logger } from '../log';

export const WARM_INTERVAL_MS = 15 * 60_000;

/** What the start page asks for in a season. */
export function warmPaths(year: number): string[] {
  return [
    `/api/schedule?year=${year}`,
    `/api/season/${year}`,
    `/api/standings?year=${year}`,
    `/api/headshots/${year}`,
    `/api/pitstops/${year}`,
  ];
}

/** Asks for each path in turn (sources have rate limits); a failure is noted and passed over. */
export async function warm(
  app: Pick<FastifyInstance, 'inject'>,
  paths: string[],
  log?: Pick<Logger, 'debug' | 'warn'>,
): Promise<void> {
  for (const url of paths) {
    const started = Date.now();
    try {
      const res = await app.inject({ method: 'GET', url });
      if (res.statusCode >= 400) log?.warn({ url, status: res.statusCode }, 'cache warm-up failed');
      else log?.debug({ url, ms: Date.now() - started }, 'cache warmed');
    } catch (err) {
      log?.warn({ err, url }, 'cache warm-up failed');
    }
  }
}

/** Warms the current season now and then on an interval; returns a function that stops it. */
export function startWarming(
  app: Pick<FastifyInstance, 'inject'>,
  log?: Pick<Logger, 'debug' | 'warn'>,
  intervalMs = WARM_INTERVAL_MS,
): () => void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await warm(app, warmPaths(new Date().getUTCFullYear()), log);
    } finally {
      running = false;
    }
  };
  // Give the live feed and the first visitors the head start.
  const first = setTimeout(() => void run(), 5_000);
  const timer = setInterval(() => void run(), intervalMs);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
