import type { FastifyInstance } from 'fastify';
import type { AutoSignIn } from '../auth/f1tv-login';
import type { TokenStore } from '../auth/f1tv-token';
import type { DiskCache } from '../cache/disk-cache';
import type { Config } from '../config';
import type { GameSource } from '../game/game-source';
import type { RelayKey } from '../game/relay';
import type { GameSettingsStore } from '../game/settings';
import { onAir, type LiveSource } from '../live/live-service';
import type { RadioClips } from '../radio/clips';
import type { RadioService } from '../radio/service';
import type { Catalog } from '../sources/catalog';
import type { F1Archive } from '../sources/f1-archive';
import type { Jolpica } from '../sources/jolpica';
import type { Preparer } from '../sources/prepare';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import { circuitGeo } from '../geo/geo';
import { getCircuit } from '../sources/multiviewer';
import { Dhl } from '../sources/dhl';
import { OpenF1 } from '../sources/openf1';
import { OpenMeteo } from '../sources/openmeteo';
import { RainViewer } from '../sources/rainviewer';
import { registerAdmin } from './admin';
import { registerAnalysis } from './analysis';
import { registerDownload } from './download';
import { GameProgress } from '../game/progress';
import { registerGame } from './game';
import { registerHeadshots } from './headshots';
import { registerInfo } from './info';
import { MediaCache, registerMedia } from './media';
import { registerMeetings } from './meetings';
import { registerRadio } from './radio';
import { registerPitStops } from './pitstops';
import { registerSeason } from './season';
import { readBuildInfo } from '../build-info';
import { SESSION_ID } from './session-id';
import { registerTelemetry } from './telemetry';
import { registerWeather } from './weather';

export interface ApiDeps {
  config: Config;
  live?: LiveSource;
  game?: GameSource;
  /** The key game relays send with (when there is a game source). */
  relayKey?: RelayKey;
  /** F1 25 settings from the admin page (with a game source). */
  gameSettings?: GameSettingsStore;
  replays: ReplayService;
  store: SessionStore;
  tokens: TokenStore;
  /** The server's own F1 TV sign-in (F1TV_EMAIL, F1TV_PASSWORD). */
  signIn: AutoSignIn;
  catalog: Catalog;
  preparer: Preparer;
  jolpica: Jolpica;
  cache: DiskCache;
  archive: F1Archive;
  clips: RadioClips;
  radio: RadioService;
}

function yearParam(v: string | undefined): number {
  const y = Number(v ?? new Date().getUTCFullYear());
  if (!Number.isInteger(y) || y < 1950 || y > 2100)
    throw Object.assign(new Error('invalid year'), { statusCode: 400 });
  return y;
}

export async function registerApi(app: FastifyInstance, deps: ApiDeps): Promise<void> {
  const { live, tokens, catalog, preparer, replays } = deps;

  registerRadio(app, deps.clips, deps.radio);
  registerInfo(app, deps.jolpica);
  registerAdmin(app, deps);
  registerTelemetry(app, deps);
  registerMeetings(app, { ...deps, log: app.log });
  registerDownload(app, deps);
  registerAnalysis(app, deps);
  registerSeason(app, deps.jolpica);
  const openf1 = new OpenF1(deps.cache, deps.config.openf1ApiKey);
  registerPitStops(app, { jolpica: deps.jolpica, openf1, dhl: new Dhl(deps.cache), log: app.log });
  registerHeadshots(app, { openf1 });
  registerMedia(app, new MediaCache(deps.config.dataDir));
  registerGame(app, {
    game: deps.game,
    store: deps.store,
    progress: new GameProgress(deps.config.dataDir, deps.store, deps.replays, app.log),
    port: deps.config.game.port,
    relayKey: deps.relayKey,
    adminToken: deps.config.adminToken,
  });
  registerWeather(app, {
    jolpica: deps.jolpica,
    openMeteo: new OpenMeteo(deps.cache),
    rainViewer: new RainViewer(deps.cache),
    live,
  });

  app.get('/api/health', async () => ({ ok: true }));

  const buildInfo = readBuildInfo();

  app.get('/api/status', async () => {
    // The first status request starts the archive probe; later ones report its result.
    if (deps.archive.available === undefined) void deps.archive.probe();
    return {
      live: live ? live.status : null,
      liveSession: live?.timeline?.meta ?? null,
      onAir: onAir(live),
      token: tokens.status(),
      archive: deps.archive.available ?? null,
      adminEnabled: Boolean(deps.config.adminToken),
      liveSource: deps.config.liveSource,
      build: buildInfo,
      game: deps.game?.enabled ? { enabled: true, receiving: deps.game.game.receiving } : null,
      mapboxToken: deps.config.mapboxToken ?? null,
    };
  });

  app.get<{ Params: { key: string; year: string } }>('/api/circuits/:key/:year', async (req, reply) => {
    const key = Number(req.params.key);
    const year = yearParam(req.params.year);
    if (!Number.isInteger(key) || key <= 0) return reply.code(400).send({ error: 'invalid circuit key' });
    const circuit = await getCircuit(deps.cache, key, year);
    if (!circuit) return reply.code(404).send({ error: 'no circuit data' });
    reply.header('cache-control', 'public, max-age=86400');
    return circuit;
  });

  // Where the circuit's outline (and so the cars) is on Earth, for the 3D map.
  app.get<{ Params: { key: string; year: string } }>('/api/circuits/:key/:year/geo', async (req, reply) => {
    const key = Number(req.params.key);
    const year = yearParam(req.params.year);
    if (!Number.isInteger(key) || key <= 0) return reply.code(400).send({ error: 'invalid circuit key' });
    const circuit = await getCircuit(deps.cache, key, year);
    const geo = circuit ? circuitGeo(circuit) : undefined;
    if (!geo) return reply.code(404).send({ error: 'no circuit location' });
    reply.header('cache-control', 'public, max-age=86400');
    return geo;
  });

  app.get<{ Querystring: { year?: string } }>('/api/catalog', async (req) =>
    catalog.year(yearParam(req.query.year)),
  );

  app.get<{ Params: { id: string } }>('/api/replays/:id', async (req, reply) => {
    if (!SESSION_ID.test(req.params.id)) return reply.code(400).send({ error: 'invalid session id' });
    return preparer.status(req.params.id);
  });

  app.post<{ Params: { id: string } }>('/api/replays/:id/prepare', async (req, reply) => {
    const { id } = req.params;
    if (!SESSION_ID.test(id)) return reply.code(400).send({ error: 'invalid session id' });
    preparer.prepare(id).then(
      () => replays.invalidate(id),
      () => {},
    );
    return preparer.status(id);
  });
}
