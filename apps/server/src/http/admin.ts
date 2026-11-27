// Admin endpoints, enabled only when ADMIN_TOKEN is set: replacing the F1 TV token at runtime (from
// the settings, the bookmark or the browser extension), and the admin page's status, storage and
// maintenance.

import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AdminSetting } from '@gapline/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config';
import { LiveService, onAir } from '../live/live-service';
import { isGamePort, type GameSettings } from '../game/settings';
import type { ApiDeps } from './api';
import { SESSION_ID } from './session-id';
import { sizeOf, storageUsage } from './storage';

export function isAdmin(req: FastifyRequest, adminToken: string | undefined): boolean {
  if (!adminToken) return false;
  const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The server's settings from the environment, read-only; secrets only say whether they are set. */
export function serverSettings(config: Config): AdminSetting[] {
  const secret = (key: string, value: string | undefined): AdminSetting => ({
    key,
    secret: true,
    set: Boolean(value),
  });
  const on = (b: boolean) => (b ? 'on' : 'off');
  return [
    { key: 'LIVE_SOURCE', value: config.liveSource },
    { key: 'LIVE_TRANSPORT', value: config.liveTransport },
    { key: 'DATA_DIR', value: config.dataDir },
    { key: 'DESIGNS_DIR', value: config.designsDir },
    { key: 'HOST', value: config.host },
    { key: 'PORT', value: String(config.port) },
    { key: 'GAME_TELEMETRY', value: on(config.game.enabled) },
    { key: 'GAME_UDP', value: on(config.game.udp) },
    { key: 'GAME_UDP_HOST', value: config.game.host },
    { key: 'GAME_UDP_PORT', value: String(config.game.port) },
    { key: 'REMINDERS', value: on(config.reminders) },
    { key: 'PUSH_SUBJECT', value: config.pushSubject },
    { key: 'RADIO_TRANSCRIBE', value: config.radio.mode },
    { key: 'RADIO_ASR_MODEL', value: config.radio.asrModel },
    { key: 'RADIO_TRANSLATE', value: on(config.radio.translate) },
    { key: 'LOG_LEVEL', value: config.logLevel },
    secret('ADMIN_TOKEN', config.adminToken),
    secret('F1TV_TOKEN', config.f1tvToken),
    secret('F1TV_EMAIL', config.f1tvEmail),
    secret('F1TV_PASSWORD', config.f1tvPassword),
    secret('OPENF1_API_KEY', config.openf1ApiKey),
    secret('MAPBOX_TOKEN', config.mapboxToken),
    secret('GAME_RELAY_KEY', config.game.relayKey),
  ];
}

export function registerAdmin(app: FastifyInstance, deps: ApiDeps): void {
  const { config, tokens, live, archive, store, replays, preparer, game, gameSettings } = deps;

  /** Answers 404 without ADMIN_TOKEN and 401 without the right one; true when the request may go on. */
  const allowed = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (!config.adminToken) {
      void reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
      return false;
    }
    if (!isAdmin(req, config.adminToken)) {
      void reply.code(401).send({ error: 'unauthorised' });
      return false;
    }
    return true;
  };
  const recordingId = () => (onAir(live) ? live?.timeline?.meta?.id : undefined);

  // Lets the browser extension check its admin token before it saves it.
  app.get('/api/admin/check', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    return { ok: true };
  });

  app.post<{ Body: { token?: string } }>('/api/admin/f1tv-token', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    const input = typeof req.body?.token === 'string' ? req.body.token : '';
    if (input.length > 20_000) return reply.code(400).send({ error: 'token too long' });
    const status = await tokens.set(input);
    if (!status.present) return reply.code(400).send(status);
    if (live instanceof LiveService) live.reconnect();
    void archive.probe(true);
    return status;
  });

  // The server's own sign-in with F1TV_EMAIL and F1TV_PASSWORD: how the last one went, and one now.
  app.get('/api/admin/f1tv-sign-in', async (req, reply) => {
    if (!allowed(req, reply)) return reply;
    return deps.signIn.status();
  });
  app.post('/api/admin/f1tv-sign-in', async (req, reply) => {
    if (!allowed(req, reply)) return reply;
    if (!deps.signIn.enabled) return reply.code(409).send({ error: 'set F1TV_EMAIL and F1TV_PASSWORD' });
    return deps.signIn.signInNow();
  });

  app.delete('/api/admin/f1tv-token', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    await tokens.clear();
    if (live instanceof LiveService) live.reconnect();
    return tokens.status();
  });

  // Deletes a stored session (its recording or download) from the server. It can be downloaded
  // again later; not while it is being recorded or downloaded.
  app.delete<{ Params: { id: string } }>('/api/admin/sessions/:id', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    const { id } = req.params;
    if (!SESSION_ID.test(id)) return reply.code(400).send({ error: 'invalid session id' });
    if (onAir(live) && live?.timeline?.meta?.id === id)
      return reply.code(409).send({ error: 'the session is being recorded' });
    if ((await preparer.status(id)).state === 'preparing')
      return reply.code(409).send({ error: 'the session is being downloaded' });
    if (!(await store.remove(id))) return reply.code(404).send({ error: 'session not stored' });
    replays.invalidate(id);
    return { ok: true };
  });

  app.get('/api/admin/settings', async (req, reply) => {
    if (!allowed(req, reply)) return reply;
    return { settings: serverSettings(config) };
  });

  app.get('/api/admin/storage', async (req, reply) => {
    if (!allowed(req, reply)) return reply;
    return storageUsage(config.dataDir, store, recordingId());
  });

  // Downloaded API answers (schedules, results, circuits, weather) and the replays held in memory.
  // Recordings, downloaded sessions and radio transcripts stay.
  app.post('/api/admin/caches/clear', async (req, reply) => {
    if (!allowed(req, reply)) return reply;
    const dir = path.join(config.dataDir, 'cache', 'http');
    const freed = await sizeOf(dir);
    await fs.rm(dir, { recursive: true, force: true });
    const replaysDropped = replays.clear();
    app.log.info({ freed, replaysDropped }, 'caches cleared by the admin');
    return { freed, replays: replaysDropped };
  });

  // Drops F1's live connection and opens it again, as after a new token.
  app.post('/api/admin/live/reconnect', async (req, reply) => {
    if (!allowed(req, reply)) return reply;
    if (!(live instanceof LiveService))
      return reply.code(409).send({ error: 'the live source is not F1 live timing' });
    live.reconnect();
    app.log.info('live timing reconnect requested by the admin');
    return { ok: true };
  });

  // F1 25: telemetry on or off, the UDP port (open or closed, its number) and relays, changed while
  // the server runs and kept over restarts; reset goes back to the environment's.
  const gameView = () => ({
    settings: gameSettings!.current,
    defaults: gameSettings!.defaults,
    custom: gameSettings!.custom,
    relayAvailable: Boolean(deps.relayKey && config.adminToken),
    status: game!.game,
  });
  app.get('/api/admin/game', async (req, reply) => {
    if (!allowed(req, reply)) return;
    if (!game || !gameSettings) return reply.code(404).send({ error: 'no game source' });
    return gameView();
  });
  app.put<{ Body: Partial<GameSettings> }>('/api/admin/game', async (req, reply) => {
    if (!allowed(req, reply)) return;
    if (!game || !gameSettings) return reply.code(404).send({ error: 'no game source' });
    const body = req.body ?? {};
    const next = { ...gameSettings.current };
    for (const key of ['enabled', 'udp', 'relay'] as const) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== 'boolean')
        return reply.code(400).send({ error: `${key} must be true or false` });
      next[key] = body[key];
    }
    if (body.port !== undefined) {
      if (!isGamePort(body.port)) return reply.code(400).send({ error: 'port must be 1 to 65535' });
      next.port = body.port;
    }
    await game.configure(await gameSettings.save(next));
    return gameView();
  });
  app.delete('/api/admin/game', async (req, reply) => {
    if (!allowed(req, reply)) return;
    if (!game || !gameSettings) return reply.code(404).send({ error: 'no game source' });
    await game.configure(await gameSettings.reset());
    return gameView();
  });
}
