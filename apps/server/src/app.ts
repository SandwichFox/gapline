// Composition of the HTTP/WebSocket server.

import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { TokenStore } from './auth/f1tv-token';
import { DiskCache } from './cache/disk-cache';
import type { Config } from './config';
import { registerApi } from './http/api';
import { LiveService, type LiveSource } from './live/live-service';
import { SimulatedLive } from './live/simulated';
import { Catalog } from './sources/catalog';
import { F1Archive } from './sources/f1-archive';
import { Jolpica } from './sources/jolpica';
import { OpenF1 } from './sources/openf1';
import { Preparer } from './sources/prepare';
import { ReplayService } from './timeline/replays';
import { SessionStore } from './timeline/store';
import { registerWs } from './ws/handler';

export interface App {
  server: FastifyInstance;
  live?: LiveSource;
  replays: ReplayService;
  store: SessionStore;
  tokens: TokenStore;
  preparer: Preparer;
}

export async function buildApp(config: Config, opts: { live?: LiveSource | false } = {}): Promise<App> {
  const server = Fastify({ logger: { level: config.logLevel }, trustProxy: true });
  const log = server.log;
  const store = new SessionStore(config.dataDir);
  const tokens = new TokenStore(config.dataDir, config.f1tvToken);
  await tokens.load();
  const cache = new DiskCache(config.dataDir);
  const jolpica = new Jolpica(cache);
  const openf1 = new OpenF1(cache, config.openf1ApiKey);
  const archive = new F1Archive(cache, () => tokens.get(), log);
  const catalog = new Catalog(store, openf1, jolpica, archive, log);
  const preparer = new Preparer(store, openf1, jolpica, archive, log);
  const replays = new ReplayService(store, log, 3, (id) => preparer.prepare(id));

  let live: LiveSource | undefined;
  if (opts.live !== undefined) live = opts.live || undefined;
  else if (config.liveSource === 'f1') live = new LiveService(config, store, log, () => tokens.get());
  else if (config.liveSource.startsWith('simulate:')) {
    live = new SimulatedLive(store, config.liveSource.slice('simulate:'.length), config.simulateSpeed, log);
  }

  await server.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024, perMessageDeflate: true } });
  registerWs(server, { live, replays, log });
  await registerApi(server, {
    config,
    live,
    replays,
    store,
    tokens,
    catalog,
    preparer,
    jolpica,
    cache,
    archive,
  });

  if (fs.existsSync(path.join(config.webDist, 'index.html'))) {
    await server.register(fastifyStatic, { root: config.webDist });
    // Client-side routes get the app; missing files (paths with an extension) stay 404.
    server.setNotFoundHandler((req, reply) => {
      const pathname = req.url.split('?')[0]!;
      if (req.method === 'GET' && !pathname.startsWith('/api/') && !/\.\w+$/.test(pathname)) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'not found' });
    });
  } else {
    log.info({ webDist: config.webDist }, 'web app not built; serving API only');
  }

  return { server, live, replays, store, tokens, preparer };
}
