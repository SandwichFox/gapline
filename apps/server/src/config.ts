import path from 'node:path';
import { DEFAULT_ASR_MODEL, isModelId } from './radio/models';
import type { RadioMode } from './radio/service';

export type LiveTransport = 'auto' | 'websocket' | 'sse';

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  /** Built web app to serve; disabled when the directory does not exist. */
  webDist: string;
  f1tvToken?: string;
  openf1ApiKey?: string;
  adminToken?: string;
  liveTransport: LiveTransport;
  /** `f1` (live feed), `off`, or `simulate:<session id>` to replay a stored session as if it were live. */
  liveSource: string;
  simulateSpeed: number;
  logLevel: string;
  /** Contact for push services (VAPID subject): a mailto: or https: URL. */
  pushSubject: string;
  /** Reminders before sessions start, for devices that asked for them. */
  reminders: boolean;
  /** Telemetry from the F1 25 game, sent to this UDP port. */
  game: {
    enabled: boolean;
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
  const asrModel = env.RADIO_ASR_MODEL || DEFAULT_ASR_MODEL;
  if (!isModelId(asrModel))
    throw new Error(`RADIO_ASR_MODEL must be a Hugging Face model id (got ${asrModel})`);
  const threads = Number(env.RADIO_THREADS ?? 2);
  const gamePort = Number(env.GAME_UDP_PORT ?? 20777);
  if (!Number.isInteger(gamePort) || gamePort < 0 || gamePort > 65535)
    throw new Error(`GAME_UDP_PORT must be a port number (got ${env.GAME_UDP_PORT})`);
  return {
    host: env.HOST ?? '0.0.0.0',
    port: Number(env.PORT ?? 3000),
    dataDir: path.resolve(env.DATA_DIR ?? 'data'),
    webDist: path.resolve(env.WEB_DIST ?? path.join(import.meta.dirname, '../../web/dist')),
    f1tvToken: env.F1TV_TOKEN || undefined,
    openf1ApiKey: env.OPENF1_API_KEY || undefined,
    adminToken: env.ADMIN_TOKEN || undefined,
    liveTransport: transport as LiveTransport,
    liveSource: env.LIVE_SOURCE ?? 'f1',
    pushSubject: env.PUSH_SUBJECT || 'https://github.com/sandwichfox/f1-dash',
    reminders: env.REMINDERS !== 'off',
    simulateSpeed: Number(env.SIMULATE_SPEED ?? 1),
    logLevel: env.LOG_LEVEL ?? 'info',
    game: {
      enabled: env.GAME_TELEMETRY !== 'off',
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
