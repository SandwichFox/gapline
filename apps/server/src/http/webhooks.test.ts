import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { WebhookService } from '../push/webhook-service';
import { WebhookStore } from '../push/webhooks';
import { registerWebhooks } from './webhooks';

const body = (over: Record<string, unknown> = {}) => ({
  name: 'Friends',
  format: 'discord',
  target: 'https://discord.com/api/webhooks/1/secret',
  prefs: { kinds: ['sc'], drivers: [], lang: 'en', delayMs: 0 },
  results: false,
  ...over,
});

describe('the webhook API', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-webhook-api-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  async function server(ok = true) {
    const app = Fastify();
    const store = new WebhookStore(dir);
    const sent: string[] = [];
    const service = new WebhookService(store, silentLogger, async (req) => {
      sent.push(req.url);
      return ok ? { ok: true } : { ok: false, message: 'HTTP 404' };
    });
    registerWebhooks(app, { store, service, adminToken: 'admin' });
    await app.ready();
    return { app, store, sent };
  }
  const admin = { authorization: 'Bearer admin' };

  it('adds a webhook for anyone and lets only its key or the admin reach it', async () => {
    const { app, sent } = await server();
    const res = await app.inject({ method: 'POST', url: '/api/webhooks', payload: body() });
    expect(res.statusCode).toBe(200);
    const { webhook, key } = res.json<{
      webhook: { id: string; target: string; trusted: boolean };
      key: string;
    }>();
    expect(webhook).toMatchObject({ target: 'discord.com/api/webhooks/1/…', trusted: false });
    expect(res.body).not.toContain('secret');

    const mine = await app.inject({
      method: 'POST',
      url: '/api/webhooks/mine',
      payload: {
        hooks: [
          { id: webhook.id, key },
          { id: webhook.id, key: 'wrong' },
          { id: 'x', key },
        ],
      },
    });
    expect(mine.json().webhooks).toHaveLength(1);

    const put = (headers: Record<string, string>) =>
      app.inject({
        method: 'PUT',
        url: `/api/webhooks/${webhook.id}`,
        headers,
        payload: body({ name: 'New', target: undefined }),
      });
    expect((await put({ 'x-webhook-key': 'wrong' })).statusCode).toBe(404);
    expect((await put({ 'x-webhook-key': key })).json().webhook.name).toBe('New');

    const test = await app.inject({
      method: 'POST',
      url: `/api/webhooks/${webhook.id}/test`,
      headers: { 'x-webhook-key': key },
    });
    expect(test.json()).toMatchObject({ ok: true });
    expect(sent).toEqual(['https://discord.com/api/webhooks/1/secret']);

    expect((await app.inject({ url: '/api/webhooks' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/webhooks', headers: admin })).json().webhooks).toHaveLength(1);
    expect((await app.inject({ method: 'DELETE', url: `/api/webhooks/${webhook.id}` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/webhooks/${webhook.id}`, headers: admin })).json(),
    ).toEqual({ ok: true });
  });

  it('keeps local targets for the admin', async () => {
    const { app } = await server();
    const local = body({ format: 'json', target: 'http://192.168.1.5:8123/api/webhook/f1' });
    const res = await app.inject({ method: 'POST', url: '/api/webhooks', payload: local });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/https|admin/);
    const ok = await app.inject({ method: 'POST', url: '/api/webhooks', headers: admin, payload: local });
    expect(ok.json().webhook.trusted).toBe(true);

    // Whoever holds the key can keep the target, but not swap in another local one.
    const { webhook, key } = ok.json<{ webhook: { id: string }; key: string }>();
    const put = (target?: string) =>
      app.inject({
        method: 'PUT',
        url: `/api/webhooks/${webhook.id}`,
        headers: { 'x-webhook-key': key },
        payload: { ...local, name: 'HA', target },
      });
    expect((await put()).statusCode).toBe(200);
    expect((await put('http://10.0.0.2/x')).statusCode).toBe(400);
  });

  it('asks Telegram for a chat and reports failed tests', async () => {
    const { app } = await server(false);
    const tg = body({ format: 'telegram', target: '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw' });
    expect((await app.inject({ method: 'POST', url: '/api/webhooks', payload: tg })).statusCode).toBe(400);
    const res = await app.inject({
      method: 'POST',
      url: '/api/webhooks',
      payload: { ...tg, chatId: '-100123' },
    });
    const { webhook, key } = res.json<{ webhook: { id: string; target: string }; key: string }>();
    expect(webhook.target).toBe('123456789:…');
    const test = await app.inject({
      method: 'POST',
      url: `/api/webhooks/${webhook.id}/test`,
      headers: { 'x-webhook-key': key },
    });
    expect(test.statusCode).toBe(502);
    expect(test.json()).toMatchObject({ error: 'HTTP 404', webhook: { lastError: { message: 'HTTP 404' } } });
  });
});
