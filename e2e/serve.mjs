// Starts the built server for end-to-end tests: generates the synthetic demo session into a fresh
// data directory and simulates it as the live session. Game telemetry listens on a free UDP port,
// where game.spec.ts plays a made-up F1 25 race.
import { spawn, spawnSync } from 'node:child_process';
import dgram from 'node:dgram';
import { rmSync } from 'node:fs';
import path from 'node:path';

const port = process.argv[2] ?? '3100';
const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'e2e', '.data');
const server = path.join(root, 'apps', 'server', 'dist');

rmSync(dataDir, { recursive: true, force: true });
const gen = spawnSync(process.execPath, [path.join(server, 'cli', 'generate-demo.js'), dataDir], {
  stdio: 'inherit',
});
if (gen.status !== 0) process.exit(gen.status ?? 1);

const udp = dgram.createSocket('udp4');
await new Promise((resolve) => udp.bind(0, '127.0.0.1', resolve));
const gamePort = String(udp.address().port);
await new Promise((resolve) => udp.close(resolve));

const child = spawn(process.execPath, [path.join(server, 'index.js')], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: port,
    HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    WEB_DIST: path.join(root, 'apps', 'web', 'dist'),
    LIVE_SOURCE: 'simulate:demo-race',
    SIMULATE_SPEED: '10',
    LOG_LEVEL: 'warn',
    REMINDERS: 'off',
    CACHE_WARM: 'off',
    RADIO_TRANSCRIBE: 'off',
    ADMIN_TOKEN: 'e2e-admin',
    GAME_UDP_HOST: '127.0.0.1',
    GAME_UDP_PORT: gamePort,
    F1TV_TOKEN: '',
    // No radar unless a test stands in for it.
    RAINVIEWER_URL: 'http://127.0.0.1:9/weather-maps.json',
  },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
