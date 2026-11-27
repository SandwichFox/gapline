import path from 'node:path';
import { defaultAsrModel, isModelId } from './radio/models';
import type { RadioMode } from './radio/service';

export type LiveTransport = 'auto' | 'websocket' | 'sse';

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  /** Custom designs the server offers its browsers: a folder of .css files (DATA_DIR/designs). */
  designsDir: string;
  /** Built web app to serve; disabled when the directory does not exist. */
  webDist: string;
  f1tvToken?: string;
  /** F1 TV sign-in, for the server to get a new token by itself before the old one runs out. */
  f1tvEmail?: string;
  f1tvPassword?: string;
  openf1ApiKey?: string;
  adminToken?: string;
  /** Public Mapbox token (pk.…) for the 3D track map; the dashboard's browsers get it. */
  mapboxToken?: string;
  liveTransport: LiveTransport;
  /** `f1` (live feed), `off`, or `simulate:<session id>` to replay a stored session as if it were live. */
  liveSource: string;
  simulateSpeed: number;
  logLevel: string;
  /**
   * Which reverse proxies may set X-Forwarded-For/-Proto/-Host: all (true), none (false), or
   * addresses, CIDR ranges and proxy-addr's names (loopback, linklocal, uniquelocal).
   */
  trustProxy: boolean | string[];
  /** Contact for push services (VAPID subject): a mailto: or https: URL. */
  pushSubject: string;
  /** Reminders before sessions start, for devices that asked for them. */
  reminders: boolean;
  /** Fetches the start page's season data ahead of visitors, on start and every 15 minutes. */
  warmCache: boolean;
  /** Telemetry from the F1 25 game, sent to this UDP port. */
  game: {
    enabled: boolean;
    /** Listen on the UDP port (off: only relays send, for a server the game can't reach). */
    udp: boolean;
    host: string;
    port: number;
    /** Writes every packet received to this file, to look into a session later (game:replay). */
    capture?: string;
    /** The key relays send the game's packets with (generated and kept in DATA_DIR otherwise). */
    relayKey?: string;
  };
  radio: {
    /** Team radio transcripts: none, for clips someone asks for, or also every live clip. */
    mode: RadioMode;
    /** Hugging Face id of the Whisper model (ONNX export). */
    asrModel: string;
    /** Also translate transcripts into German. */
    translate: boolean;
    threads: number;
    /** Twice as fast with twice the memory (ONNX Runtime's memory arena). */
    fast: boolean;
    /** Where the speech packages are installed (apps/server/radio-ml). */
    mlDir: string;
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const transport = env.LIVE_TRANSPORT ?? 'auto';
  if (!['auto', 'websocket', 'sse'].includes(transport)) {
    throw new Error(`LIVE_TRANSPORT must be auto, websocket or sse (got ${transport})`);
  }
  const radioMode = env.RADIO_TRANSCRIBE ?? 'live';
  if (!['off', 'demand', 'live'].includes(radioMode)) {
    throw new Error(`RADIO_TRANSCRIBE must be off, demand or live (got ${radioMode})`);
  }
  const asrModel = env.RADIO_ASR_MODEL || defaultAsrModel();
  if (!isModelId(asrModel))
    throw new Error(`RADIO_ASR_MODEL must be a Hugging Face model id (got ${asrModel})`);
  const mapboxToken = env.MAPBOX_TOKEN?.trim() || undefined;
  // Browsers get the token, so a secret one would leak.
  if (mapboxToken && !mapboxToken.startsWith('pk.'))
    throw new Error('MAPBOX_TOKEN must be a public Mapbox token (pk.…), never a secret one (sk.…)');
  const threads = Number(env.RADIO_THREADS ?? 2);
  const gamePort = Number(env.GAME_UDP_PORT ?? 20777);
  if (!Number.isInteger(gamePort) || gamePort < 0 || gamePort > 65535)
    throw new Error(`GAME_UDP_PORT must be a port number (got ${env.GAME_UDP_PORT})`);
  const dataDir = path.resolve(env.DATA_DIR ?? 'data');
  return {
    host: env.HOST ?? '0.0.0.0',
    port: Number(env.PORT ?? 3000),
    dataDir,
    designsDir: path.resolve(env.DESIGNS_DIR || path.join(dataDir, 'designs')),
    webDist: path.resolve(env.WEB_DIST ?? path.join(import.meta.dirname, '../../web/dist')),
    f1tvToken: env.F1TV_TOKEN || undefined,
    f1tvEmail: env.F1TV_EMAIL?.trim() || undefined,
    f1tvPassword: env.F1TV_PASSWORD || undefined,
    openf1ApiKey: env.OPENF1_API_KEY || undefined,
    adminToken: env.ADMIN_TOKEN || undefined,
    mapboxToken,
    liveTransport: transport as LiveTransport,
    liveSource: env.LIVE_SOURCE ?? 'f1',
    pushSubject: env.PUSH_SUBJECT || 'https://github.com/sandwichfox/gapline',
    reminders: env.REMINDERS !== 'off',
    warmCache: env.CACHE_WARM !== 'off',
    simulateSpeed: Number(env.SIMULATE_SPEED ?? 1),
    logLevel: env.LOG_LEVEL ?? 'info',
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    game: {
      enabled: env.GAME_TELEMETRY !== 'off',
      udp: env.GAME_UDP !== 'off',
      host: env.GAME_UDP_HOST ?? '0.0.0.0',
      port: gamePort,
      capture: env.GAME_CAPTURE || undefined,
      relayKey: env.GAME_RELAY_KEY || undefined,
    },
    radio: {
      mode: radioMode as RadioMode,
      asrModel,
      translate: env.RADIO_TRANSLATE !== 'off',
      threads: Number.isInteger(threads) && threads > 0 ? threads : 2,
      fast: env.RADIO_FAST === 'on',
      mlDir: path.resolve(env.RADIO_ML_DIR ?? path.join(import.meta.dirname, '../radio-ml')),
    },
  };
}

/**
 * TRUST_PROXY: true (default), false, or comma-separated addresses, CIDR ranges and the names
 * loopback, linklocal and uniquelocal (private networks, e.g. Docker's).
 */
export function parseTrustProxy(value: string | undefined): boolean | string[] {
  const v = value?.trim().toLowerCase();
  if (!v || v === 'true' || v === 'on') return true;
  if (v === 'false' || v === 'off') return false;
  const list = v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const named = ['loopback', 'linklocal', 'uniquelocal'];
  if (list.some((s) => !named.includes(s) && !/^(?=.*[.:])[0-9a-f.:]+(\/\d{1,3})?$/.test(s)))
    throw new Error(`TRUST_PROXY must be true, false or addresses/CIDRs (got ${value})`);
  return list;
}
