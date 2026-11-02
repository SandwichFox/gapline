import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { metaFromSessionInfo, type FeedEvent } from '@gapline/core';
import { silentLogger } from '../log';
import { ReplayService } from './replays';
import { SessionStore, writeEvents } from './store';

describe('replays', () => {
  it('builds the demo sessions in memory where they are not stored', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-replays-'));
    try {
      // The downloader knows no such session, as on a real server.
      const replays = new ReplayService(new SessionStore(dir), silentLogger, 3, (id) =>
        Promise.reject(new Error(`unknown session id ${id}`)),
      );
      const race = await replays.load('demo-race');
      expect(race.meta?.id).toBe('demo-race');
      expect(race.head.topics.ChampionshipPrediction).toBeDefined();
      expect((await replays.load('demo-quali')).meta?.sessionName).toBe('Qualifying');
      // Nothing is written, and other sessions are still not there.
      expect(await fs.readdir(dir)).toEqual([]);
      await expect(replays.load('9999')).rejects.toThrow('unknown session id 9999');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('replays a recording from the session’s own start, not a rehearsal the day before', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-replays-'));
    try {
      const start = Date.UTC(2026, 10, 1, 20, 0, 0);
      const info = {
        Key: 11404,
        Name: 'Race',
        Type: 'Race',
        StartDate: '2026-11-01T14:00:00',
        GmtOffset: '-06:00:00',
      };
      const meta = metaFromSessionInfo(info)!;
      const sat = start - 30 * 3_600_000;
      const ev = (t: number, topic: FeedEvent['topic'], data: unknown, full = false): FeedEvent => ({
        t,
        topic,
        data,
        ...(full ? { full } : {}),
      });
      const events = [
        ev(sat, 'SessionInfo', info, true),
        ev(sat + 1000, 'TimingData', { Lines: {}, _kf: true }),
        ev(sat + 60_000, 'SessionStatus', { Status: 'Started', _kf: true }),
        ev(sat + 120_000, 'TimingData', { Lines: { '236': { NumberOfLaps: 1 } } }),
        ev(start - 3_000_000, 'TimingData', { Lines: {}, _kf: true }),
        ev(start + 180_000, 'SessionStatus', { Status: 'Started', _kf: true }),
        ev(start + 240_000, 'TimingData', { Lines: { '1': { NumberOfLaps: 1 } } }),
      ];
      const store = new SessionStore(dir);
      await writeEvents(store.eventsFile('11404', 'recording'), events);
      await store.updateSource('11404', meta, 'recording', {
        complete: true,
        from: sat,
        to: start + 240_000,
        updatedAt: Date.now(),
        events: events.length,
      });
      const tl = await new ReplayService(store, silentLogger).load('11404');
      expect(tl.start).toBe(start - 3_000_000);
      expect(tl.head.derived.sessionStatusLog).toEqual([{ t: start + 180_000, status: 'Started' }]);
      expect(Object.keys(tl.head.topics.TimingData?.Lines ?? {})).toEqual(['1']);
      expect(tl.head.topics.SessionInfo?.Key).toBe(11404);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
