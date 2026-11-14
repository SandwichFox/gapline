import { buildApp } from './app';
import { loadConfig } from './config';
import { startWarming } from './http/warm';

const config = loadConfig();
const app = await buildApp(config);
app.live?.start();
app.game?.start();

let stopWarming: (() => void) | undefined;
const shutdown = async () => {
  stopWarming?.();
  await app.live?.stop();
  await app.game?.stop();
  await app.server.close();
  process.exit(0);
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

await app.server.listen({ host: config.host, port: config.port });
if (config.warmCache) stopWarming = startWarming(app.server, app.server.log);
