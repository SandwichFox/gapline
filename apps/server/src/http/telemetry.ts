// Telemetry of one completed lap, for comparing laps in the browser. The live stream only carries
// the last seconds of telemetry, so earlier laps are fetched here on demand.

import { lapWindow, upperBound } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import type { Timeline } from '../timeline/timeline';
import { SESSION_ID } from './session-id';

/** Extra telemetry around the lap, so the ends can be interpolated (ms). */
const PAD_MS = 1000;

function slice<T extends readonly number[]>(track: readonly T[] | undefined, from: number, to: number): T[] {
  if (!track) return [];
  return track.slice(upperBound(track, from), upperBound(track, to));
}

export function registerTelemetry(
  app: FastifyInstance,
  deps: { live?: LiveSource; replays: ReplayService; store: SessionStore },
): void {
  app.get<{ Params: { session: string; driver: string; lap: string } }>(
    '/api/telemetry/:session/:driver/:lap',
    async (req, reply) => {
      const { session, driver } = req.params;
      const lap = Number(req.params.lap);
      if (!/^\d{1,3}$/.test(driver) || !Number.isInteger(lap) || lap < 1 || lap > 300)
        return reply.code(400).send({ error: 'invalid driver or lap' });

      let tl: Timeline | undefined;
      if (session === 'live') {
        tl = deps.live?.timeline;
      } else {
        if (!SESSION_ID.test(session)) return reply.code(400).send({ error: 'invalid session id' });
        // Only sessions that are stored; this endpoint never starts a download.
        if (await deps.store.readMeta(session)) tl = await deps.replays.load(session);
      }
      if (!tl) return reply.code(404).send({ error: 'session not available' });

      const win = lapWindow(tl.head, driver, lap);
      if (!win) return reply.code(404).send({ error: 'lap not found' });
      const car = slice(tl.car.get(driver), win.start - PAD_MS, win.end + PAD_MS);
      if (!car.length) return reply.code(404).send({ error: 'no telemetry for this lap' });
      const pos = slice(tl.pos.get(driver), win.start - PAD_MS, win.end + PAD_MS);
      if (session !== 'live') reply.header('cache-control', 'private, max-age=3600');
      return { driver, ...win, car, pos };
    },
  );
}
