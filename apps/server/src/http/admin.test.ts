import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import type { AdminSetting, AdminStorage, SessionMeta } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TokenStore } from '../auth/f1tv-token';
import { GameSettingsStore } from '../game/settings';
import { LiveService } from '../live/live-service';
import { SessionStore } from '../timeline/store';
import { registerAdmin } from './admin';
import type { ApiDeps } from './api';

const jwt = `e30.${Buffer.from(JSON.stringify({ exp: 2_000_000_000 })).toString('base64url')}.c2ln`;

describe('the admin API', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-admin-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server(adminToken?: string) {
    const app = Fastify();
    const tokens = new TokenStore(dir);
    const deps = { config: { adminToken }, tokens, archive: { probe: async () => true } };
    registerAdmin(app, deps as unknown as ApiDeps);
    await app.ready();
    return { app, tokens };
  }
  const auth = (t: string) => ({ authorization: `Bearer ${t}` });

  it('checks an admin token without changing anything', async () => {
    const { app, tokens } = await server('admin');
    expect((await app.inject({ url: '/api/admin/check', headers: auth('admin') })).json()).toEqual({
      ok: true,
    });
    expect((await app.inject({ url: '/api/admin/check', headers: auth('wrong') })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/admin/check' })).statusCode).toBe(401);
    expect(tokens.status().present).toBe(false);
    const off = await server();
    expect((await off.app.inject({ url: '/api/admin/check', headers: auth('admin') })).statusCode).toBe(404);
  });

  it('takes a new F1 TV token with the admin token', async () => {
    const { app, tokens } = await server('admin');
    const post = (t: string) =>
      app.inject({ method: 'POST', url: '/api/admin/f1tv-token', headers: auth(t), payload: { token: jwt } });
    expect((await post('wrong')).statusCode).toBe(401);
    expect((await post('admin')).json()).toMatchObject({ present: true, expiresAt: 2_000_000_000_000 });
    expect(tokens.get()).toBe(jwt);
  });

  it("reports and starts the server's own F1 TV sign-in", async () => {
    const app = Fastify();
    const status = { enabled: true, running: false };
    const signIn = {
      enabled: true,
      status: () => status,
      signInNow: vi.fn(async () => ({ ...status, last: 'ok' })),
    };
    registerAdmin(app, { config: { adminToken: 'admin' }, signIn } as unknown as ApiDeps);
    await app.ready();
    expect((await app.inject({ url: '/api/admin/f1tv-sign-in', headers: auth('admin') })).json()).toEqual(
      status,
    );
    const post = (t: string) =>
      app.inject({ method: 'POST', url: '/api/admin/f1tv-sign-in', headers: auth(t) });
    expect((await post('wrong')).statusCode).toBe(401);
    expect((await post('admin')).json()).toMatchObject({ last: 'ok' });
    signIn.enabled = false;
    expect((await post('admin')).statusCode).toBe(409);
  });

  it('deletes a stored session with the admin token only', async () => {
    const app = Fastify();
    const store = new SessionStore(dir);
    const meta = { id: 'demo-race' } as SessionMeta;
    await store.writeMeta('demo-race', { meta, sources: {} });
    const replays = { invalidate: vi.fn() };
    const preparer = { status: async () => ({ id: 'demo-race', state: 'ready' }) };
    const live = { timeline: { meta: { id: '1' } }, status: { connected: false } };
    const deps = { config: { adminToken: 'admin' }, store, replays, preparer, live };
    registerAdmin(app, deps as unknown as ApiDeps);
    await app.ready();
    const del = (id: string, t = 'admin') =>
      app.inject({ method: 'DELETE', url: `/api/admin/sessions/${id}`, headers: auth(t) });
    expect((await del('demo-race', 'wrong')).statusCode).toBe(401);
    expect(await store.readMeta('demo-race')).toBeDefined();
    expect((await del('..%2Fx')).statusCode).toBe(400);
    expect((await del('demo-race')).json()).toEqual({ ok: true });
    expect(await store.readMeta('demo-race')).toBeUndefined();
    expect(replays.invalidate).toHaveBeenCalledWith('demo-race');
    expect((await del('demo-race')).statusCode).toBe(404);
  });
});

describe('the admin page API', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-admin-page-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server(live?: unknown) {
    const app = Fastify();
    const store = new SessionStore(dir);
    const replays = { clear: vi.fn(() => 2), invalidate: vi.fn() };
    const config = {
      adminToken: 'admin',
      dataDir: dir,
      designsDir: `${dir}/designs`,
      liveSource: 'f1',
      liveTransport: 'auto',
      host: '0.0.0.0',
      port: 3000,
      reminders: true,
      pushSubject: 'mailto:x@example.com',
      logLevel: 'info',
      f1tvToken: 'secret-f1tv',
      game: { enabled: true, host: '0.0.0.0', port: 20777 },
      radio: { mode: 'off', asrModel: 'm', translate: true },
    };
    registerAdmin(app, { config, store, replays, live } as unknown as ApiDeps);
    await app.ready();
    return { app, store, replays };
  }
  const auth = { authorization: 'Bearer admin' };

  it('needs the admin token for every admin page request', async () => {
    const { app } = await server();
    for (const [method, url] of [
      ['GET', '/api/admin/settings'],
      ['GET', '/api/admin/storage'],
      ['POST', '/api/admin/caches/clear'],
      ['POST', '/api/admin/live/reconnect'],
    ] as const) {
      expect((await app.inject({ method, url })).statusCode).toBe(401);
      expect((await app.inject({ method, url, headers: { authorization: 'Bearer wrong' } })).statusCode).toBe(
        401,
      );
    }
  });

  it('shows the settings without the secrets', async () => {
    const { app } = await server();
    const res = await app.inject({ url: '/api/admin/settings', headers: auth });
    const { settings } = res.json<{ settings: AdminSetting[] }>();
    expect(settings).toContainEqual({ key: 'DATA_DIR', value: dir });
    expect(settings).toContainEqual({ key: 'DESIGNS_DIR', value: `${dir}/designs` });
    expect(settings).toContainEqual({ key: 'F1TV_TOKEN', secret: true, set: true });
    expect(settings).toContainEqual({ key: 'OPENF1_API_KEY', secret: true, set: false });
    expect(settings).toContainEqual({ key: 'MAPBOX_TOKEN', secret: true, set: false });
    expect(res.body).not.toContain('secret-f1tv');
    expect(res.body).not.toContain('"admin"');
  });

  it('lists what DATA_DIR holds, session by session', async () => {
    const { app, store } = await server();
    const meta = (id: string, start: string) =>
      ({ id, year: 2026, meetingName: 'Demo GP', sessionName: 'Race', kind: 'race', start }) as SessionMeta;
    await store.writeMeta('old', {
      meta: meta('old', '2026-03-01T14:00:00Z'),
      sources: { 'f1-archive': { complete: true, updatedAt: 1 } },
    });
    await store.writeMeta('new', {
      meta: meta('new', '2026-10-25T19:00:00Z'),
      sources: { recording: { complete: false, updatedAt: 2 } },
    });
    await fs.writeFile(store.eventsFile('new', 'recording'), Buffer.alloc(1000));
    await fs.mkdir(path.join(dir, 'cache', 'http'), { recursive: true });
    await fs.writeFile(path.join(dir, 'cache', 'http', 'a.json'), Buffer.alloc(500));

    const storage = (await app.inject({ url: '/api/admin/storage', headers: auth })).json<AdminStorage>();
    expect(storage.sessions.map((s) => s.id)).toEqual(['new', 'old']);
    expect(storage.sessions[0]).toMatchObject({ sources: ['recording'], recording: false, updatedAt: 2 });
    expect(storage.sessions[0]!.bytes).toBeGreaterThan(1000);
    expect(storage.parts.find((p) => p.name === 'cache')?.bytes).toBe(500);
    expect(storage.used).toBe(storage.parts.reduce((n, p) => n + p.bytes, 0));
    expect(storage.disk?.total).toBeGreaterThan(0);
  });

  it('clears the caches but keeps the sessions', async () => {
    const { app, store, replays } = await server();
    await store.writeMeta('kept', { meta: { id: 'kept' } as SessionMeta, sources: {} });
    await fs.mkdir(path.join(dir, 'cache', 'http'), { recursive: true });
    await fs.writeFile(path.join(dir, 'cache', 'http', 'a.json'), Buffer.alloc(300));
    const res = await app.inject({ method: 'POST', url: '/api/admin/caches/clear', headers: auth });
    expect(res.json()).toEqual({ freed: 300, replays: 2 });
    expect(replays.clear).toHaveBeenCalled();
    await expect(fs.access(path.join(dir, 'cache', 'http'))).rejects.toThrow();
    expect(await store.readMeta('kept')).toBeDefined();
  });

  it('reconnects only F1 live timing', async () => {
    const simulated = await server({ status: { connected: true }, timeline: undefined });
    const res = await simulated.app.inject({
      method: 'POST',
      url: '/api/admin/live/reconnect',
      headers: auth,
    });
    expect(res.statusCode).toBe(409);
    const live = Object.create(LiveService.prototype) as LiveService;
    const reconnect = vi.spyOn(live, 'reconnect').mockImplementation(() => {});
    const f1 = await server(live);
    const ok = await f1.app.inject({ method: 'POST', url: '/api/admin/live/reconnect', headers: auth });
    expect(ok.json()).toEqual({ ok: true });
    expect(reconnect).toHaveBeenCalled();
  });
});

describe('the admin page F1 25 settings', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-admin-game-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const ENV = { enabled: true, udp: true, port: 20777, relay: true };
  async function server() {
    const app = Fastify();
    const gameSettings = await GameSettingsStore.load(dir, ENV);
    const configure = vi.fn(async () => {});
    const game = {
      configure,
      get game() {
        return { enabled: gameSettings.current.enabled, port: gameSettings.current.port, relays: 0 };
      },
    };
    registerAdmin(app, {
      config: { adminToken: 'admin', dataDir: dir },
      game,
      gameSettings,
      relayKey: {},
    } as unknown as ApiDeps);
    await app.ready();
    return { app, configure };
  }
  const auth = { authorization: 'Bearer admin' };

  it('needs the admin token', async () => {
    const { app } = await server();
    for (const method of ['GET', 'PUT', 'DELETE'] as const)
      expect((await app.inject({ method, url: '/api/admin/game' })).statusCode).toBe(401);
  });

  it('switches the UDP port off, moves it and goes back to the environment', async () => {
    const { app, configure } = await server();
    expect((await app.inject({ url: '/api/admin/game', headers: auth })).json()).toMatchObject({
      settings: ENV,
      custom: false,
      relayAvailable: true,
    });
    const off = await app.inject({
      method: 'PUT',
      url: '/api/admin/game',
      headers: auth,
      payload: { udp: false },
    });
    expect(off.json()).toMatchObject({ settings: { ...ENV, udp: false }, custom: true });
    expect(configure).toHaveBeenLastCalledWith({ ...ENV, udp: false });

    const moved = await app.inject({
      method: 'PUT',
      url: '/api/admin/game',
      headers: auth,
      payload: { port: 20800 },
    });
    expect(moved.json()).toMatchObject({ settings: { ...ENV, udp: false, port: 20800 } });

    const reset = await app.inject({ method: 'DELETE', url: '/api/admin/game', headers: auth });
    expect(reset.json()).toMatchObject({ settings: ENV, custom: false });
    expect(configure).toHaveBeenLastCalledWith(ENV);
  });

  it('turns away settings that are not right', async () => {
    const { app, configure } = await server();
    for (const payload of [{ port: 0 }, { port: 70000 }, { port: '20777' }, { udp: 'off' }]) {
      const res = await app.inject({ method: 'PUT', url: '/api/admin/game', headers: auth, payload });
      expect(res.statusCode).toBe(400);
    }
    expect(configure).not.toHaveBeenCalled();
  });
});
