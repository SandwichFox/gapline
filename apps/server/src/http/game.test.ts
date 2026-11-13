import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { F1State, SessionMeta } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameSource } from '../game/game-source';
import { GameProgress } from '../game/progress';
import { RelayKey } from '../game/relay';
import { silentLogger } from '../log';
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
    async function relayServer(o: { adminToken?: string; fixed?: string; relayOff?: boolean } = {}) {
      const game = { game: { receiving: false }, relayEnabled: !o.relayOff } as unknown as GameSource;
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

    it('is off when relays are switched off on the admin page', async () => {
      const { app } = await relayServer({ adminToken: 'admin', relayOff: true });
      expect((await app.inject('/api/game/status')).json()).toMatchObject({ relay: 'off' });
      expect((await post(app, '/api/game/relay-script', 'admin')).statusCode).toBe(404);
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

describe('GET /api/game/progress', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-gameprogress-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const state = (best: number) =>
    ({
      topics: {
        SessionInfo: { Game: { Title: 'F1 25', TrackId: 13 } },
        DriverList: { '44': { Tla: 'RIV', IsPlayer: true } },
      },
      derived: {
        laps: {
          '44': [
            { lap: 1, t: 1, time: best + 500, sectors: [] },
            { lap: 2, t: 2, time: best, sectors: [] },
          ],
        },
      },
    }) as unknown as F1State;

  async function setup(count: number) {
    const store = new SessionStore(dir);
    const loads: string[] = [];
    for (let i = 1; i <= count; i++) {
      const id = `game-000000000000000${i}`;
      const m = { ...meta(id, 'Dutch Grand Prix'), start: `2026-11-0${i}T10:00:00.000Z` };
      await store.updateSource(id, m, 'recording', { complete: true, updatedAt: i });
    }
    await store.updateSource('11396', meta('11396', 'United States Grand Prix'), 'recording', {
      complete: true,
      updatedAt: 1,
    });
    const replays = {
      load: async (id: string) => {
        loads.push(id);
        const n = Number(id.slice(-1));
        return { meta: undefined, head: state(90_000 - n * 100) } as never;
      },
    };
    const app = Fastify();
    registerGame(app, { store, port: 20777, progress: new GameProgress(dir, store, replays, silentLogger) });
    await app.ready();
    return { app, loads, store, replays };
  }

  it('summarises the player’s laps of every game session, a few at a time', async () => {
    const { app, loads } = await setup(6);
    const first = (await app.inject('/api/game/progress')).json();
    expect(first.pending).toBe(2);
    expect(first.sessions).toHaveLength(4);
    expect(first.sessions[0]).toMatchObject({ trackId: 13, bestMs: 89_900, bestLap: 2 });
    const second = (await app.inject('/api/game/progress')).json();
    expect(second.pending).toBe(0);
    expect(second.sessions.map((s: { id: string }) => s.id).sort()).toEqual(
      [1, 2, 3, 4, 5, 6].map((i) => `game-000000000000000${i}`),
    );
    // F1's own sessions are not in it, and nothing is worked out twice.
    expect(loads).toHaveLength(6);
    await app.inject('/api/game/progress');
    expect(loads).toHaveLength(6);
  });

  it('keeps the summaries on disk and makes one again when its recording changed', async () => {
    const { store, replays, loads } = await setup(2);
    const make = () => {
      const app = Fastify();
      registerGame(app, {
        store,
        port: 20777,
        progress: new GameProgress(dir, store, replays, silentLogger),
      });
      return app;
    };
    expect((await make().inject('/api/game/progress')).json().sessions).toHaveLength(2);
    expect(loads).toHaveLength(2);
    // Another start of the server: read from the file.
    expect((await make().inject('/api/game/progress')).json().sessions).toHaveLength(2);
    expect(loads).toHaveLength(2);
    // The recording was written again.
    await store.updateSource(
      'game-0000000000000001',
      meta('game-0000000000000001', 'Dutch Grand Prix'),
      'recording',
      {
        complete: true,
        updatedAt: 99,
      },
    );
    expect((await make().inject('/api/game/progress')).json().sessions).toHaveLength(2);
    expect(loads).toEqual(['game-0000000000000001', 'game-0000000000000002', 'game-0000000000000001']);
  });

  it('leaves out the session being played and is off without a progress store', async () => {
    const { store, replays, loads } = await setup(2);
    const progress = new GameProgress(dir, store, replays, silentLogger);
    expect((await progress.get('game-0000000000000002')).sessions.map((s) => s.id)).toEqual([
      'game-0000000000000001',
    ]);
    expect(loads).toEqual(['game-0000000000000001']);
    const app = Fastify();
    registerGame(app, { store, port: 20777 });
    expect((await app.inject('/api/game/progress')).statusCode).toBe(404);
  });
});
