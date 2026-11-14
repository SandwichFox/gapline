// Driver headshots by three-letter code, for the driver and team pages. OpenF1 has them from 2023:
// the drivers of a season's first and latest Grands Prix (the latest wins). Images stay on
// formula1.com's media server; only their addresses pass through here.

import type { FastifyInstance } from 'fastify';
import { Memo } from '../cache/memo';
import type { ODriver, OpenF1, OSession } from '../sources/openf1';

/** The Grands Prix to take drivers from: the first and the latest that have started. */
export function headshotSessions(sessions: OSession[], now: number): number[] {
  const races = sessions
    .filter((s) => s.session_type === 'Race' && s.session_name === 'Race' && !s.is_cancelled)
    .filter((s) => Date.parse(s.date_start) <= now)
    .sort((a, b) => Date.parse(a.date_start) - Date.parse(b.date_start));
  const keys = [races[0]?.session_key, races.at(-1)?.session_key].filter((k): k is number => k !== undefined);
  return [...new Set(keys)];
}

/** Code → headshot; later lists override earlier ones. */
export function headshotMap(lists: ODriver[][]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const list of lists)
    for (const d of list) if (d.name_acronym && d.headshot_url) out[d.name_acronym] = d.headshot_url;
  return out;
}

export function registerHeadshots(
  app: FastifyInstance,
  deps: { openf1: Pick<OpenF1, 'sessions' | 'drivers'>; now?: () => number },
): void {
  const now = deps.now ?? Date.now;
  // Kept for an hour, then looked up again behind the list already sent.
  const memo = new Memo<Record<string, string>>(3600_000, 16, now);
  app.get<{ Params: { year: string } }>('/api/headshots/:year', async (req, reply) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2100)
      return reply.code(400).send({ error: 'invalid year' });
    if (year < 2023) return {};
    try {
      const map = await memo.get(String(year), async () => {
        const keys = headshotSessions(await deps.openf1.sessions(year), now());
        return headshotMap(await Promise.all(keys.map((k) => deps.openf1.drivers(k))));
      });
      reply.header('cache-control', 'public, max-age=3600');
      return map;
    } catch (err) {
      // Pictures are a nicety: without OpenF1 (offline, or locked during a live session) the pages
      // show initials instead.
      req.log.warn({ err, year }, 'headshots unavailable');
      return {};
    }
  });
}
