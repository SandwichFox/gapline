// Download of a stored session: the gzip NDJSON file the replays play from, as it is on disk.

import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import type { SessionMeta, SourceName } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';
import { pickSource } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import { SESSION_ID } from './session-id';

export const slug = (s: string | undefined) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-');

export function downloadName(meta: SessionMeta, source: SourceName): string {
  const parts = [
    'gapline',
    String(meta.year),
    slug(meta.meetingName),
    slug(meta.sessionName),
    meta.id,
    source,
  ];
  return `${parts.filter(Boolean).join('_')}.ndjson.gz`;
}

/** The file name of a CSV export: gapline_2026_mexico-city-grand-prix_race_laps.csv. */
export function csvName(meta: SessionMeta, what: string): string {
  const parts = ['gapline', String(meta.year), slug(meta.meetingName), slug(meta.sessionName), slug(what)];
  return `${parts.filter(Boolean).join('_')}.csv`;
}

export function registerDownload(
  app: FastifyInstance,
  deps: { store: SessionStore; live?: LiveSource; game?: LiveSource },
): void {
  app.get<{ Params: { id: string } }>('/api/replays/:id/download', async (req, reply) => {
    const { id } = req.params;
    if (!SESSION_ID.test(id)) return reply.code(400).send({ error: 'invalid session id' });
    const stored = await deps.store.readMeta(id);
    const source = stored && pickSource(stored);
    if (!stored || !source) return reply.code(404).send({ error: 'not stored' });
    // The live recording is still being written; it can be downloaded once the session is over.
    const recording = [deps.live, deps.game].some((s) => s?.timeline?.meta?.id === id);
    if (source === 'recording' && !stored.sources.recording?.complete && recording)
      return reply.code(409).send({ error: 'recording in progress' });
    const file = deps.store.eventsFile(id, source);
    const stat = await fs.stat(file).catch(() => undefined);
    if (!stat) return reply.code(404).send({ error: 'not stored' });
    // Sent as the file it is: no content-encoding, so the browser saves the gzip instead of unpacking it.
    return reply
      .header('content-type', 'application/gzip')
      .header('content-length', stat.size)
      .header('content-disposition', `attachment; filename="${downloadName(stored.meta, source)}"`)
      .send(createReadStream(file));
  });
}
