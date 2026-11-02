import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TokenStore } from './f1tv-token';

const jwt = (exp: number) =>
  `e30.${Buffer.from(JSON.stringify({ exp, SubscribedProduct: 'F1 TV Access' })).toString('base64url')}.c2ln`;

describe('TokenStore', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-token-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('prefers a renewed token saved through the admin API over an older F1TV_TOKEN', async () => {
    const env = jwt(2_000_000_000);
    const renewed = jwt(2_000_400_000);
    await new TokenStore(dir).set(renewed);

    const store = new TokenStore(dir, env);
    await store.load();
    expect(store.get()).toBe(renewed);
    expect(store.status().source).toBe('admin');
  });

  it('keeps F1TV_TOKEN when it is newer than the saved token', async () => {
    await new TokenStore(dir).set(jwt(2_000_000_000));
    const env = jwt(2_000_400_000);
    const store = new TokenStore(dir, env);
    await store.load();
    expect(store.get()).toBe(env);
    expect(store.status().source).toBe('env');
  });
});
