// Composition of the HTTP/WebSocket server.

import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { TokenStore } from './auth/f1tv-token';
import type { Config } from './config';
import { registerApi } from './http/api';
import { LiveService, type LiveSource } from './live/live-service';
import { SessionStore } from './timeline/store';
import { ReplayService } from './timeline/replays';
import { registerWs } from './ws/handler';

export interface App {
  server: FastifyInstance;
  live?: LiveSource;
  replays: ReplayService;
  store: SessionStore;
  tokens: TokenStore;
}

export async function buildApp(config: Config, opts: { live?: LiveSource | false } = {}): Promise<App> {
  const server = Fastify({ logger: { level: config.logLevel }, trustProxy: true });
  const log = server.log;
  const store = new SessionStore(config.dataDir);
  const tokens = new TokenStore(config.dataDir, config.f1tvToken);
  await tokens.load();
  const replays = new ReplayService(store, log);

  let live: LiveSource | undefined;
  if (opts.live !== undefined) live = opts.live || undefined;
  else if (config.liveSource === 'f1') live = new LiveService(config, store, log, () => tokens.get());

  await server.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024, perMessageDeflate: true } });
  registerWs(server, { live, replays, log });
  await registerApi(server, { config, live, replays, store, tokens });

  if (fs.existsSync(path.join(config.webDist, 'index.html'))) {
    await server.register(fastifyStatic, { root: config.webDist, wildcard: false });
    server.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/ws')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'not found' });
    });
  } else {
    log.info({ webDist: config.webDist }, 'web app not built; serving API only');
  }

  return { server, live, replays, store, tokens };
}
