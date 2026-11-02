import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { SessionMeta } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameSource } from '../game/game-source';
import { RelayKey } from '../game/relay';
import { SessionStore } from '../timeline/store';
import { registerGame } from './game';

const meta = (id: string, meetingName: string): SessionMeta => ({
  id,
  year: 2026,
  meetingName,
  sessionName: 'Race',
  kind: 'race',
});

describe('the game API', () => {
  let dir: string;
  let store: SessionStore;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-gameapi-'));
    store = new SessionStore(dir);
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server(game?: GameSource) {
    const app = Fastify();
    registerGame(app, { game, store, port: 20777 });
    await app.ready();
    return app;
  }

  it('says when game telemetry is off', async () => {
    const res = await (await server()).inject('/api/game/status');
    expect(res.json()).toEqual({ enabled: false, port: 20777, relays: 0, relay: 'off' });
  });

  it('lists the recorded game sessions, newest first, and only those', async () => {
    await store.updateSource('11396', meta('11396', 'United States Grand Prix'), 'recording', {
      complete: true,
      updatedAt: 1,
    });
    await store.updateSource(
      'game-0000000000000001',
      meta('game-0000000000000001', 'Dutch Grand Prix (F1 25)'),
      'recording',
      {
        complete: true,
        from: 1000,
        to: 2000,
        updatedAt: 1,
      },
    );
    await store.updateSource(
      'game-0000000000000002',
      meta('game-0000000000000002', 'Austrian Grand Prix (F1 25)'),
      'recording',
      {
        complete: false,
        from: 5000,
        updatedAt: 1,
      },
    );
    const game = {
      timeline: { meta: { id: 'game-0000000000000002' } },
      game: { receiving: true },
    } as unknown as GameSource;
    const res = await (await server(game)).inject('/api/game/sessions');
    expect(res.json()).toMatchObject([
      { id: 'game-0000000000000002', complete: false, live: true },
      { id: 'game-0000000000000001', meetingName: 'Dutch Grand Prix (F1 25)', complete: true, live: false },
    ]);
  });

  describe('relay script', () => {
    const game = { game: { receiving: false } } as unknown as GameSource;
    async function relayServer(o: { adminToken?: string; fixed?: string } = {}) {
      const key = await RelayKey.load(dir, o.fixed);
      const app = Fastify({ trustProxy: true });
      registerGame(app, { game, store, port: 20777, relayKey: key, adminToken: o.adminToken });
      await app.ready();
      return { app, key };
    }
    const post = (app: FastifyInstance, url: string, token?: string) =>
      app.inject({
        method: 'POST',
        url,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          host: 'dash.example.com',
          'x-forwarded-proto': 'https',
        },
      });

    it('is off without ADMIN_TOKEN', async () => {
      const { app } = await relayServer();
      expect((await app.inject('/api/game/status')).json()).toMatchObject({ relay: 'off' });
      expect((await post(app, '/api/game/relay-script', 'x')).statusCode).toBe(404);
    });

    it('goes to the admin, made for this server and its key', async () => {
      const { app, key } = await relayServer({ adminToken: 'admin' });
      expect((await app.inject('/api/game/status')).json()).toMatchObject({ relay: 'on' });
      expect((await post(app, '/api/game/relay-script')).statusCode).toBe(401);
      expect((await post(app, '/api/game/relay-script', 'wrong')).statusCode).toBe(401);
      const res = await post(app, '/api/game/relay-script', 'admin');
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-disposition']).toBe('attachment; filename="gapline-relay.ps1"');
      expect(res.body).toContain("$Server = 'wss://dash.example.com/ws/game'");
      expect(res.body).toContain(`$Key = '${key.value}'`);
    });

    it('gets a new key on request, unless GAME_RELAY_KEY sets it', async () => {
      const { app, key } = await relayServer({ adminToken: 'admin' });
      const old = key.value;
      expect((await post(app, '/api/game/relay-key', 'admin')).statusCode).toBe(200);
      expect(key.value).not.toBe(old);
      const fixed = await relayServer({ adminToken: 'admin', fixed: 'env-key' });
      expect((await post(fixed.app, '/api/game/relay-key', 'admin')).statusCode).toBe(409);
    });

    it('refuses a host that could break out of the script', async () => {
      const { app } = await relayServer({ adminToken: 'admin' });
      const res = await app.inject({
        method: 'POST',
        url: '/api/game/relay-script',
        headers: { authorization: 'Bearer admin', host: "evil'host" },
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
