// Telemetry of one completed lap, for comparing laps in the browser. The live stream only carries
// the last seconds of telemetry, so earlier laps are fetched here on demand.

import {
  lapTrace,
  lapWindow,
  traceCsv,
  upperBound,
  type CarSample,
  type LapWindow,
  type PosSample,
} from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import type { Timeline } from '../timeline/timeline';
import { sendCsv } from './csv';
import { csvName } from './download';
import { SESSION_ID } from './session-id';

/** Extra telemetry around the lap, so the ends can be interpolated (ms). */
const PAD_MS = 1000;

function slice<T extends readonly number[]>(track: readonly T[] | undefined, from: number, to: number): T[] {
  if (!track) return [];
  return track.slice(upperBound(track, from), upperBound(track, to));
}

type Lap =
  | {
      driver: string;
      tla: string;
      win: LapWindow;
      car: CarSample[];
      pos: PosSample[];
      meta: Timeline['meta'];
    }
  | { status: number; error: string };

export function registerTelemetry(
  app: FastifyInstance,
  deps: { live?: LiveSource; replays: ReplayService; store: SessionStore },
): void {
  /** The telemetry of one completed lap, or why there is none. */
  const find = async (params: { session: string; driver: string; lap: string }): Promise<Lap> => {
    const { session, driver } = params;
    const lap = Number(params.lap);
    if (!/^\d{1,3}$/.test(driver) || !Number.isInteger(lap) || lap < 1 || lap > 300)
      return { status: 400, error: 'invalid driver or lap' };

    let tl: Timeline | undefined;
    if (session === 'live') {
      tl = deps.live?.timeline;
    } else {
      if (!SESSION_ID.test(session)) return { status: 400, error: 'invalid session id' };
      // Only sessions that are stored; this endpoint never starts a download.
      if (await deps.store.readMeta(session)) tl = await deps.replays.load(session);
    }
    if (!tl) return { status: 404, error: 'session not available' };

    const win = lapWindow(tl.head, driver, lap);
    if (!win) return { status: 404, error: 'lap not found' };
    const car = slice(tl.car.get(driver), win.start - PAD_MS, win.end + PAD_MS);
    if (!car.length) return { status: 404, error: 'no telemetry for this lap' };
    const pos = slice(tl.pos.get(driver), win.start - PAD_MS, win.end + PAD_MS);
    return { driver, tla: tl.head.topics.DriverList?.[driver]?.Tla ?? driver, win, car, pos, meta: tl.meta };
  };

  app.get<{ Params: { session: string; driver: string; lap: string } }>(
    '/api/telemetry/:session/:driver/:lap',
    async (req, reply) => {
      const found = await find(req.params);
      if ('error' in found) return reply.code(found.status).send({ error: found.error });
      if (req.params.session !== 'live') reply.header('cache-control', 'private, max-age=3600');
      return { driver: found.driver, ...found.win, car: found.car, pos: found.pos };
    },
  );

  // The same lap as a CSV file: the samples with the distance covered.
  app.get<{ Params: { session: string; driver: string; lap: string } }>(
    '/api/telemetry/:session/:driver/:lap/csv',
    async (req, reply) => {
      const found = await find(req.params);
      if ('error' in found) return reply.code(found.status).send({ error: found.error });
      const trace = lapTrace(found.win, found.car, found.pos);
      if (!trace) return reply.code(404).send({ error: 'no telemetry for this lap' });
      const { session, lap } = req.params;
      if (session !== 'live') reply.header('cache-control', 'private, max-age=3600');
      return sendCsv(
        reply,
        found.meta ? csvName(found.meta, `${found.tla}-lap${Number(lap)}-telemetry`) : 'telemetry.csv',
        traceCsv(found.tla, Number(lap), trace),
      );
    },
  );
}
