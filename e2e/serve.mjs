// Starts the built server for end-to-end tests: generates the synthetic demo session into a fresh
// data directory and simulates it as the live session.
import { spawn, spawnSync } from 'node:child_process';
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
    RADIO_TRANSCRIBE: 'off',
    ADMIN_TOKEN: 'e2e-admin',
    F1TV_TOKEN: '',
  },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
