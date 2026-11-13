// Every lap of a session, for the analysis pages, and its summary once it is over. Works for any
// stored session (also those with lap times only) and the live one; nothing is downloaded here.

import {
  bestSectors,
  drsZonesFromTelemetry,
  lapsCsv,
  selectDriverRows,
  sessionPreview,
  summarizeSession,
  type SessionLaps,
  type SessionMeta,
  type SessionPreview,
  type SessionSummary,
  type TrackZones,
} from '@gapline/core';
import type { DiskCache } from '../cache/disk-cache';
import { getCircuit } from '../sources/multiviewer';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';
import { pickSource, type ReplayService } from '../timeline/replays';
import { computeMarkers } from '../timeline/markers';
import type { SessionStore } from '../timeline/store';
import type { Timeline } from '../timeline/timeline';
import { sendCsv } from './csv';
import { csvName } from './download';
import { SESSION_ID } from './session-id';

const CACHED = 10;

export function sessionLaps(tl: Timeline): SessionLaps | undefined {
  if (!tl.meta) return undefined;
  const state = tl.head;
  const drivers = selectDriverRows(state)
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || a.line - b.line)
    .map((r) => {
      const sectors = bestSectors(state, r.num);
      return {
        num: r.num,
        tla: r.tla,
        name: r.name,
        team: r.team,
        color: r.color,
        position: r.position,
        ...(r.qualiTimes.some(Boolean) ? { qualiTimes: r.qualiTimes } : {}),
        ...(sectors.some((s) => s !== undefined) ? { bestSectors: sectors } : {}),
      };
    });
  const noEntries = state.topics.TimingData?.NoEntries;
  return {
    meta: tl.meta,
    drivers,
    laps: state.derived.laps,
    telemetry: tl.hasCarData,
    ...(noEntries?.length ? { noEntries } : {}),
  };
}

/** A session in one page once it is over: result, fastest lap, tyres, penalties, movers, radio. */
export function sessionSummary(tl: Timeline): (SessionSummary & { meta: SessionMeta }) | undefined {
  return tl.meta ? { meta: tl.meta, ...summarizeSession(tl.head) } : undefined;
}

/** A session at a glance before it is watched: what happened, the weather, the grid. */
export function replayPreview(tl: Timeline): (SessionPreview & { meta: SessionMeta }) | undefined {
  if (!tl.meta) return undefined;
  const markers = (tl.markers ??= computeMarkers(tl.head));
  return { meta: tl.meta, ...sessionPreview(tl.head, markers.moments ?? [], markers.excitement ?? []) };
}

/**
 * Where the cars ran with their DRS flaps open, and where they became eligible for it, from their
 * own data on the circuit's outline. None for sessions without it (from 2026, the feed's DRS
 * channel stays empty: the active aero's zones are published, see PUBLISHED_2026).
 */
export async function sessionZones(
  tl: Timeline,
  circuit: (key: number, year: number) => Promise<Parameters<typeof drsZonesFromTelemetry>[2] | undefined>,
): Promise<{ zones: TrackZones | null }> {
  const key = tl.meta?.circuitKey;
  if (!tl.meta || key === undefined || !tl.hasCarData || !tl.hasPositions) return { zones: null };
  const c = await circuit(key, tl.meta.year);
  return { zones: (c && drsZonesFromTelemetry(tl.car, tl.pos, c)) ?? null };
}

export function registerAnalysis(
  app: FastifyInstance,
  deps: { live?: LiveSource; replays: ReplayService; store: SessionStore; cache?: DiskCache },
): void {
  // What a stored session gives, built once per session and the time it was last written.
  const serve = <T>(what: string, build: (tl: Timeline) => T | undefined | Promise<T | undefined>) => {
    const cache = new Map<string, T>();
    app.get<{ Params: { id: string } }>(`/api/analysis/:id/${what}`, async (req, reply) => {
      const { id } = req.params;
      if (id === 'live') {
        const tl = deps.live?.timeline;
        const out = tl && (await build(tl));
        return out ?? reply.code(404).send({ error: 'no live session' });
      }
      if (!SESSION_ID.test(id)) return reply.code(400).send({ error: 'invalid session id' });
      const stored = await deps.store.readMeta(id);
      const source = stored && pickSource(stored);
      if (!stored || !source)
        return reply.code(404).send({ error: 'session not stored', code: 'not-prepared' });
      const key = `${id}:${stored.sources[source]?.updatedAt ?? ''}`;
      let out = cache.get(key);
      if (!out) {
        out = await build(await deps.replays.load(id));
        if (!out) return reply.code(404).send({ error: 'session not available' });
        cache.set(key, out);
        if (cache.size > CACHED) cache.delete(cache.keys().next().value!);
      }
      reply.header('cache-control', 'private, max-age=300');
      return out;
    });
  };
  serve('laps', sessionLaps);
  serve('summary', sessionSummary);
  serve('preview', replayPreview);

  // Every lap as a CSV file, from the same laps as the analysis shows.
  app.get<{ Params: { id: string } }>('/api/analysis/:id/laps.csv', async (req, reply) => {
    const { id } = req.params;
    let tl: Timeline | undefined;
    if (id === 'live') {
      tl = deps.live?.timeline;
    } else {
      if (!SESSION_ID.test(id)) return reply.code(400).send({ error: 'invalid session id' });
      if (!(await deps.store.readMeta(id)))
        return reply.code(404).send({ error: 'session not stored', code: 'not-prepared' });
      tl = await deps.replays.load(id);
    }
    const laps = tl && sessionLaps(tl);
    if (!laps)
      return reply.code(404).send({ error: id === 'live' ? 'no live session' : 'session not available' });
    if (id !== 'live') reply.header('cache-control', 'private, max-age=300');
    return sendCsv(reply, csvName(laps.meta, 'laps'), lapsCsv(laps));
  });

  const cache = deps.cache;
  serve('zones', (tl) =>
    sessionZones(tl, (key, year) => (cache ? getCircuit(cache, key, year) : Promise.resolve(undefined))),
  );
}
