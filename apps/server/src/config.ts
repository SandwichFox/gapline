import path from 'node:path';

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
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const transport = env.LIVE_TRANSPORT ?? 'auto';
  if (!['auto', 'websocket', 'sse'].includes(transport)) {
    throw new Error(`LIVE_TRANSPORT must be auto, websocket or sse (got ${transport})`);
  }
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
  };
}
