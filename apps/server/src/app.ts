// Composition of the HTTP/WebSocket server.

import fs from 'node:fs';
import path from 'node:path';
import fastifyCompress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { AutoSignIn } from './auth/f1tv-login';
import { TokenStore } from './auth/f1tv-token';
import { DiskCache } from './cache/disk-cache';
import type { Config } from './config';
import { registerApi } from './http/api';
import { registerDesigns } from './http/designs';
import { registerPush } from './http/push';
import { registerWebhooks } from './http/webhooks';
import { GameSource, realCircuit } from './game/game-source';
import { RelayKey, registerGameRelay } from './game/relay';
import { GameSettingsStore } from './game/settings';
import { TrackStore } from './game/track';
import { LiveService, type LiveSource } from './live/live-service';
import { SimulatedLive } from './live/simulated';
import { Catalog } from './sources/catalog';
import { F1Archive } from './sources/f1-archive';
import { Jolpica } from './sources/jolpica';
import { OpenF1 } from './sources/openf1';
import { ReminderScheduler } from './push/reminders';
import { PushService, webPushSender, type PushSender } from './push/service';
import { loadVapidKeys, SubscriptionStore } from './push/subscriptions';
import { WebhookService, type WebhookTransport } from './push/webhook-service';
import { WebhookStore } from './push/webhooks';
import { RadioClips } from './radio/clips';
import { RadioEngine, radioPackagesInstalled } from './radio/engine';
import { RadioService } from './radio/service';
import { TranscriptStore } from './radio/transcripts';
import { upcomingSessions } from './sources/schedule';
import { Preparer } from './sources/prepare';
import { ReplayService } from './timeline/replays';
import { SessionStore } from './timeline/store';
import { registerWs } from './ws/handler';

export interface App {
  server: FastifyInstance;
  live?: LiveSource;
  game?: GameSource;
  replays: ReplayService;
  store: SessionStore;
  tokens: TokenStore;
  preparer: Preparer;
}

export async function buildApp(
  config: Config,
  opts: {
    live?: LiveSource | false;
    game?: GameSource | false;
    pushSender?: PushSender;
    webhookTransport?: WebhookTransport;
  } = {},
): Promise<App> {
  const server = Fastify({ logger: { level: config.logLevel }, trustProxy: config.trustProxy });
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
  else if (config.liveSource === 'f1') live = new LiveService(config, store, log, tokens);
  else if (config.liveSource.startsWith('simulate:')) {
    live = new SimulatedLive(store, config.liveSource.slice('simulate:'.length), config.simulateSpeed, log);
  }

  // A new F1 TV token by signing in, before the old one runs out (with F1TV_EMAIL, F1TV_PASSWORD).
  const signIn = new AutoSignIn(
    tokens,
    { email: config.f1tvEmail, password: config.f1tvPassword },
    () => {
      if (live instanceof LiveService) live.reconnect();
      void archive.probe(true);
    },
    log,
  );
  signIn.start();
  server.addHook('onClose', async () => signIn.stop());

  // Telemetry from the F1 25 game, a source of its own next to live timing. Push notifications
  // and radio stay with F1's live timing: alerts about the race you are driving would be noise.
  // It is made even with GAME_TELEMETRY=off, so the admin page can switch it on; settings from the
  // admin page take precedence over the environment's.
  const gameSettings = await GameSettingsStore.load(config.dataDir, {
    enabled: config.game.enabled,
    udp: config.game.udp,
    port: config.game.port,
    relay: true,
  });
  let game: GameSource | undefined;
  if (opts.game !== undefined) game = opts.game || undefined;
  else
    game = new GameSource(
      { ...config.game, ...gameSettings.current },
      store,
      new TrackStore(path.join(config.dataDir, 'game', 'tracks')),
      log,
      (trackId) => realCircuit(cache, trackId),
    );

  // Notifications for live sessions.
  const pushStore = new SubscriptionStore(config.dataDir);
  await pushStore.load();
  const vapid = await loadVapidKeys(config.dataDir);
  const push = new PushService(
    pushStore,
    opts.pushSender ?? webPushSender(vapid, config.pushSubject, log),
    log,
  );
  if (live) push.attach(live);
  server.addHook('onClose', async () => push.stop());
  // The same alerts posted to webhooks (Discord, Slack, Telegram, ntfy, JSON).
  const webhookStore = new WebhookStore(config.dataDir);
  await webhookStore.load();
  const webhooks = new WebhookService(webhookStore, log, opts.webhookTransport);
  push.onAlert((alert, state) => webhooks.dispatch(alert, state));
  server.addHook('onClose', async () => webhooks.stop());
  if (config.reminders) {
    const reminders = new ReminderScheduler(pushStore, push, () => upcomingSessions(jolpica), log);
    reminders.alsoTo(webhookStore, webhooks);
    reminders.start();
    server.addHook('onClose', async () => reminders.stop());
  }

  // Team radio as text.
  const clips = new RadioClips(config.dataDir, () => tokens.get());
  const rc = config.radio;
  const installed = rc.mode !== 'off' && radioPackagesInstalled(rc.mlDir);
  if (rc.mode !== 'off' && !installed)
    log.info({ dir: rc.mlDir }, 'speech packages not installed; team radio stays without transcripts');
  const engine = installed
    ? new RadioEngine({
        mlDir: rc.mlDir,
        modelsDir: path.join(config.dataDir, 'models'),
        asrModel: rc.asrModel,
        translate: rc.translate,
        threads: rc.threads,
        fast: rc.fast,
        log,
      })
    : undefined;
  const radio = new RadioService({
    mode: rc.mode,
    clips,
    store: new TranscriptStore(clips.dir),
    engine,
    translate: rc.translate,
    model: rc.asrModel,
    log,
  });
  if (live) radio.attach(live);
  server.addHook('onClose', async () => {
    radio.stop();
    await engine?.stop();
  });

  // API answers compressed (the WebSocket is, by its own deflate; the app's files are, ahead of
  // time); audio, archives and the like as they are.
  await server.register(fastifyCompress, { threshold: 1024, encodings: ['br', 'gzip'] });
  await server.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024, perMessageDeflate: true } });
  registerWs(server, { live, game, replays, log });
  // Game PCs that can't reach this server with UDP send over a WebSocket; only with ADMIN_TOKEN,
  // which guards the relay script and its key.
  const relayKey = game ? await RelayKey.load(config.dataDir, config.game.relayKey) : undefined;
  if (game && relayKey && config.adminToken) registerGameRelay(server, { game, key: relayKey, log });
  await registerApi(server, {
    config,
    live,
    game,
    gameSettings,
    relayKey,
    replays,
    store,
    tokens,
    signIn,
    catalog,
    preparer,
    jolpica,
    cache,
    archive,
    clips,
    radio,
  });

  registerPush(server, { publicKey: vapid.publicKey, store: pushStore, service: push });
  registerDesigns(server, { dir: config.designsDir, log });
  registerWebhooks(server, { store: webhookStore, service: webhooks, adminToken: config.adminToken });

  if (fs.existsSync(path.join(config.webDist, 'index.html'))) {
    await server.register(fastifyStatic, {
      root: config.webDist,
      // The build's Brotli and gzip copies of each file (apps/web/scripts/compress.mjs).
      preCompressed: true,
      setHeaders: (reply, file) => {
        // The build's assets carry their content's hash in their name: a new version is a new
        // file, so browsers keep them for good and don't ask again.
        if (/[\\/]assets[\\/]/.test(file))
          reply.header('cache-control', 'public, max-age=31536000, immutable');
        // The page that names them, the service worker and the manifest are checked each time, so
        // updates reach open tabs and installed apps.
        // (`file` is the copy sent: index.html.br and so on.)
        else if (/(?:^|[\\/])(?:index\.html|sw\.js|manifest\.webmanifest)(?:\.br|\.gz)?$/.test(file))
          reply.header('cache-control', 'no-cache');
      },
    });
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

  return { server, live, game, replays, store, tokens, preparer };
}
