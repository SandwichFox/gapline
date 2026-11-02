import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FeedEvent, SessionMeta } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { silentLogger } from '../log';
import { readEvents, SessionStore } from '../timeline/store';
import type { F1Archive } from './f1-archive';
import type { Jolpica } from './jolpica';
import type { OpenF1 } from './openf1';
import { Preparer } from './prepare';

const META: SessionMeta = {
  id: '11396',
  key: 11396,
  year: 2026,
  meetingName: 'United States Grand Prix',
  sessionName: 'Race',
  kind: 'race',
  start: '2026-10-25T20:00:00.000Z',
  path: '2026/x/y/',
};
const EVENTS: FeedEvent[] = [
  { t: 1000, topic: 'SessionInfo', data: { Key: 11396 }, full: true },
  { t: 2000, topic: 'TelemetryCar', data: {} },
];

describe('Preparer', () => {
  let dir: string;
  let store: SessionStore;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-prepare-'));
    store = new SessionStore(dir);
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const setup = (archive: Partial<F1Archive>) => {
    const openf1 = { fetchSession: vi.fn(async () => Promise.reject(new Error('openf1 down'))) };
    const preparer = new Preparer(
      store,
      openf1 as unknown as OpenF1,
      {} as Jolpica,
      { probe: async () => true, ...archive } as F1Archive,
      silentLogger,
    );
    return { preparer, openf1 };
  };

  it('downloads unstored sessions from the archive', async () => {
    const fetchSession = vi.fn(async () => EVENTS);
    const { preparer, openf1 } = setup({ findSession: async () => META, fetchSession });
    await preparer.prepare('11396');
    expect(fetchSession).toHaveBeenCalledWith('2026/x/y/', expect.any(Function));
    expect(openf1.fetchSession).not.toHaveBeenCalled();
    const stored = await store.readMeta('11396');
    expect(stored?.meta).toMatchObject({ meetingName: 'United States Grand Prix', path: '2026/x/y/' });
    expect(stored?.sources['f1-archive']).toMatchObject({ complete: true, events: 2, telemetry: true });
    expect(await readEvents(store.eventsFile('11396', 'f1-archive'))).toHaveLength(2);
    expect(await preparer.status('11396')).toMatchObject({ state: 'ready' });
  });

  it('falls back to OpenF1 when the archive fails or lacks the session', async () => {
    for (const archive of [
      { findSession: async () => META, fetchSession: async () => Promise.reject(new Error('403')) },
      { findSession: async () => undefined },
      { probe: async () => false },
    ]) {
      const { preparer, openf1 } = setup(archive);
      await expect(preparer.prepare('11396')).rejects.toThrow('openf1 down');
      expect(openf1.fetchSession).toHaveBeenCalledWith(11396, expect.anything());
    }
  });
});
