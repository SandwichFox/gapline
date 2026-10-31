import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { ReplayService } from './replays';
import { SessionStore } from './store';

describe('replays', () => {
  it('builds the demo sessions in memory where they are not stored', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'f1dash-replays-'));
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
});
