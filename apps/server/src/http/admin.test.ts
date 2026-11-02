import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TokenStore } from '../auth/f1tv-token';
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
});
