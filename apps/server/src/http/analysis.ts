// Every lap of a session, for the analysis pages, and its summary once it is over. Works for any
// stored session (also those with lap times only) and the live one; nothing is downloaded here.

import {
  selectDriverRows,
  summarizeSession,
  type SessionLaps,
  type SessionMeta,
  type SessionSummary,
} from '@f1dash/core';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';
import { pickSource, type ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import type { Timeline } from '../timeline/timeline';
import { SESSION_ID } from './session-id';

const CACHED = 10;

export function sessionLaps(tl: Timeline): SessionLaps | undefined {
  if (!tl.meta) return undefined;
  const state = tl.head;
  const drivers = selectDriverRows(state).map((r) => ({
    num: r.num,
    tla: r.tla,
    name: r.name,
    team: r.team,
    color: r.color,
    position: r.position,
  }));
  return { meta: tl.meta, drivers, laps: state.derived.laps, telemetry: tl.hasCarData };
}

/** A session in one page once it is over: result, fastest lap, tyres, penalties, movers, radio. */
export function sessionSummary(tl: Timeline): (SessionSummary & { meta: SessionMeta }) | undefined {
  return tl.meta ? { meta: tl.meta, ...summarizeSession(tl.head) } : undefined;
}

export function registerAnalysis(
  app: FastifyInstance,
  deps: { live?: LiveSource; replays: ReplayService; store: SessionStore },
): void {
  // What a stored session gives, built once per session and the time it was last written.
  const serve = <T>(what: string, build: (tl: Timeline) => T | undefined) => {
    const cache = new Map<string, T>();
    app.get<{ Params: { id: string } }>(`/api/analysis/:id/${what}`, async (req, reply) => {
      const { id } = req.params;
      if (id === 'live') {
        const tl = deps.live?.timeline;
        const out = tl && build(tl);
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
        out = build(await deps.replays.load(id));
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
}
