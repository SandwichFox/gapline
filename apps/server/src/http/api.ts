import type { FastifyInstance } from 'fastify';
import type { TokenStore } from '../auth/f1tv-token';
import type { Config } from '../config';
import type { LiveSource } from '../live/live-service';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';
import { registerRadio } from './radio';

export interface ApiDeps {
  config: Config;
  live?: LiveSource;
  replays: ReplayService;
  store: SessionStore;
  tokens: TokenStore;
}

export async function registerApi(app: FastifyInstance, deps: ApiDeps): Promise<void> {
  const { live, tokens } = deps;

  registerRadio(app, deps.config.dataDir, () => tokens.get());

  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/status', async () => ({
    live: live ? live.status : null,
    liveSession: live?.timeline?.meta ?? null,
    token: tokens.status(),
  }));
}
