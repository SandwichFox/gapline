// Every lap of a session, for the analysis pages. Works for any stored session (also those with
// lap times only) and the live one; nothing is downloaded here.

import { selectDriverRows, type SessionLaps } from '@f1dash/core';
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

export function registerAnalysis(
  app: FastifyInstance,
  deps: { live?: LiveSource; replays: ReplayService; store: SessionStore },
): void {
  // Per stored session and the time it was last written.
  const cache = new Map<string, SessionLaps>();

  app.get<{ Params: { id: string } }>('/api/analysis/:id/laps', async (req, reply) => {
    const { id } = req.params;
    if (id === 'live') {
      const tl = deps.live?.timeline;
      const out = tl && sessionLaps(tl);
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
      out = sessionLaps(await deps.replays.load(id));
      if (!out) return reply.code(404).send({ error: 'session not available' });
      cache.set(key, out);
      if (cache.size > CACHED) cache.delete(cache.keys().next().value!);
    }
    reply.header('cache-control', 'private, max-age=300');
    return out;
  });
}
