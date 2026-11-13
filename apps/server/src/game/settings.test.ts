import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameSettingsStore, isGamePort } from './settings';

const ENV = { enabled: true, udp: true, port: 20777, relay: true };

describe('the F1 25 settings', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-game-settings-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('follows the environment until the admin page sets them, and keeps what it set', async () => {
    const store = await GameSettingsStore.load(dir, ENV);
    expect(store.current).toEqual(ENV);
    expect(store.custom).toBe(false);
    await store.save({ ...ENV, udp: false, port: 20800 });
    const again = await GameSettingsStore.load(dir, ENV);
    expect(again.current).toEqual({ ...ENV, udp: false, port: 20800 });
    expect(again.custom).toBe(true);
    expect(await again.reset()).toEqual(ENV);
    expect((await GameSettingsStore.load(dir, ENV)).custom).toBe(false);
  });

  it('ignores what does not belong in a stored file', async () => {
    await fs.mkdir(path.join(dir, 'game'), { recursive: true });
    await fs.writeFile(
      path.join(dir, 'game', 'settings.json'),
      '{"enabled":"yes","port":99999,"relay":false}',
    );
    expect((await GameSettingsStore.load(dir, ENV)).current).toEqual({ ...ENV, relay: false });
    await fs.writeFile(path.join(dir, 'game', 'settings.json'), 'not json');
    expect((await GameSettingsStore.load(dir, ENV)).current).toEqual(ENV);
  });

  it('takes UDP ports from 1 to 65535', () => {
    expect([1, 20777, 65535].every(isGamePort)).toBe(true);
    expect([0, 65536, 1.5, '20777', -1].some(isGamePort)).toBe(false);
  });
});
