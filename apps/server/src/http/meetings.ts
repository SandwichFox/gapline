// Practice long runs of a whole meeting, so a race can start its strategy model from the tyre
// degradation seen in practice.

import { longRunsByCompound, selectLongRuns, type LongRun, type MeetingLongRuns } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { Logger } from '../log';
import type { Catalog } from '../sources/catalog';
import { pickSource, type ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';

export function registerMeetings(
  app: FastifyInstance,
  deps: { store: SessionStore; replays: ReplayService; catalog: Catalog; log: Logger },
): void {
  // Long runs per stored session, keyed by id and the time the session was last written.
  const cache = new Map<string, LongRun[]>();

  app.get<{ Params: { key: string }; Querystring: { year?: string } }>(
    '/api/meetings/:key/longruns',
    async (req, reply) => {
      const key = Number(req.params.key);
      if (!Number.isInteger(key) || key <= 0) return reply.code(400).send({ error: 'invalid meeting key' });

      const stored = (await deps.store.list()).filter((s) => {
        const source = pickSource(s);
        return s.meta.meetingKey === key && s.meta.kind === 'practice' && source && source !== 'jolpica';
      });
      const sessions: MeetingLongRuns['sessions'] = [];
      const runs: LongRun[] = [];
      for (const s of stored.sort((a, b) => (a.meta.start ?? '').localeCompare(b.meta.start ?? ''))) {
        const source = pickSource(s)!;
        const cacheKey = `${s.meta.id}:${s.sources[source]?.updatedAt ?? ''}`;
        let found = cache.get(cacheKey);
        if (!found) {
          found = selectLongRuns((await deps.replays.load(s.meta.id)).head);
          cache.set(cacheKey, found);
        }
        sessions.push({ id: s.meta.id, name: s.meta.sessionName, runs: found.length });
        runs.push(...found);
      }

      // Practice sessions the catalog knows for this meeting but that are not stored yet.
      let missing: MeetingLongRuns['missing'] = [];
      const year = Number(req.query.year ?? stored[0]?.meta.year);
      // The synthetic demo weekend is not in the catalog.
      const demo = stored.some((s) => s.meta.id.startsWith('demo-'));
      if (!demo && Number.isInteger(year) && year > 2000) {
        try {
          const meeting = (await deps.catalog.year(year)).meetings.find((m) => m.key === `m${key}`);
          missing = (meeting?.sessions ?? [])
            .filter((s) => s.kind === 'practice' && s.replayable && !sessions.some((x) => x.id === s.id))
            .map((s) => ({ id: s.id, name: s.sessionName }));
        } catch (err) {
          deps.log.warn({ err: String(err) }, 'catalog lookup for meeting long runs failed');
        }
      }
      const out: MeetingLongRuns = {
        meetingKey: key,
        sessions,
        missing,
        byCompound: longRunsByCompound(runs),
      };
      return out;
    },
  );
}
