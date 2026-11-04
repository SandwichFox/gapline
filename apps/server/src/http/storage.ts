// How much room DATA_DIR takes, part by part and session by session, for the admin page.

import fs from 'node:fs/promises';
import path from 'node:path';
import type { AdminStorage, StoredSessionView } from '@gapline/core';
import type { SessionStore } from '../timeline/store';

/** The bytes of a file or of everything under a directory; 0 when it is not there. */
export async function sizeOf(target: string): Promise<number> {
  let stat;
  try {
    stat = await fs.lstat(target);
  } catch {
    return 0;
  }
  if (!stat.isDirectory()) return stat.isFile() ? stat.size : 0;
  let entries: string[];
  try {
    entries = await fs.readdir(target);
  } catch {
    return 0;
  }
  let total = 0;
  for (const name of entries) total += await sizeOf(path.join(target, name));
  return total;
}

/** The parts the bar shows; the rest of DATA_DIR counts as `other`. */
const PARTS = ['sessions', 'cache', 'game', 'models'] as const;

/** Free and total bytes of the disk DATA_DIR is on, when the system can tell. */
async function disk(dir: string): Promise<{ free: number; total: number } | null> {
  try {
    const s = await fs.statfs(dir);
    return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
  } catch {
    return null;
  }
}

export async function storageUsage(
  dataDir: string,
  store: SessionStore,
  recordingId: string | undefined,
): Promise<AdminStorage> {
  const parts: AdminStorage['parts'] = [];
  for (const name of PARTS) parts.push({ name, bytes: await sizeOf(path.join(dataDir, name)) });
  const used = await sizeOf(dataDir);
  const known = parts.reduce((n, p) => n + p.bytes, 0);
  parts.push({ name: 'other', bytes: Math.max(0, used - known) });

  const sessions: StoredSessionView[] = [];
  for (const stored of await store.list()) {
    const { meta } = stored;
    const sources = Object.keys(stored.sources) as StoredSessionView['sources'];
    const updated = Object.values(stored.sources).map((s) => s?.updatedAt ?? 0);
    sessions.push({
      id: meta.id,
      year: meta.year,
      meetingName: meta.meetingName,
      sessionName: meta.sessionName,
      kind: meta.kind,
      start: meta.start,
      sources,
      bytes: await sizeOf(store.sessionDir(meta.id)),
      updatedAt: updated.length ? Math.max(...updated) : undefined,
      recording: meta.id === recordingId,
    });
  }
  // Newest first: by the session's start, else when it was written.
  const when = (s: StoredSessionView) => (s.start ? Date.parse(s.start) : (s.updatedAt ?? 0));
  sessions.sort((a, b) => when(b) - when(a));

  return { dataDir, used, disk: await disk(dataDir), parts, sessions };
}
