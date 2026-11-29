// How the live timing tower changed over the last minutes, for finding how far a TV or stream
// runs behind: the browser compares it with the tower it reads from pictures of the broadcast.
// It reaches up to the live edge, past a viewer's delay, but is only compared, never shown.

import { buildTowerLog } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';

const DEFAULT_WINDOW_MS = 300_000;
const MAX_WINDOW_MS = 900_000;

export function registerTowerLog(app: FastifyInstance, deps: { live?: LiveSource }): void {
  app.get<{ Querystring: { window?: string } }>('/api/live/tower-log', async (req, reply) => {
    const tl = deps.live?.timeline;
    if (!tl || tl.events.length === 0) return reply.code(404).send({ error: 'no live session' });
    const asked = Number(req.query.window ?? DEFAULT_WINDOW_MS);
    if (!Number.isFinite(asked) || asked <= 0) return reply.code(400).send({ error: 'invalid window' });
    const to = tl.events[tl.events.length - 1]!.t;
    const from = Math.max(tl.events[0]!.t, to - Math.min(asked, MAX_WINDOW_MS));
    reply.header('cache-control', 'no-store');
    return buildTowerLog(tl.stateAt(from), tl.events.slice(tl.indexAfter(from)), from, to);
  });
}
