// The F1 25 game mode: whether the server hears the game, and the game sessions it recorded.

import type { FastifyInstance } from 'fastify';
import { isGameSession, type SessionMeta } from '@f1dash/core';
import type { GameSource } from '../game/game-source';
import type { SessionStore } from '../timeline/store';

export interface GameSessionEntry extends SessionMeta {
  /** The recording saw the session from its start to its end. */
  complete: boolean;
  /** The session is still coming in from the game. */
  live: boolean;
  from?: number;
  to?: number;
}

export function registerGame(
  app: FastifyInstance,
  deps: { game?: GameSource; store: SessionStore; port: number },
): void {
  app.get('/api/game/status', async () => deps.game?.game ?? { enabled: false, port: deps.port });

  app.get('/api/game/sessions', async (): Promise<GameSessionEntry[]> => {
    const current = deps.game?.game.receiving ? deps.game.timeline?.meta?.id : undefined;
    const stored = (await deps.store.list()).filter((s) => isGameSession(s.meta.id) && s.sources.recording);
    return stored
      .map((s) => {
        const rec = s.sources.recording!;
        return { ...s.meta, complete: rec.complete, live: s.meta.id === current, from: rec.from, to: rec.to };
      })
      .sort((a, b) => (b.from ?? 0) - (a.from ?? 0));
  });
}
