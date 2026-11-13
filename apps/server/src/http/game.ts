// The F1 25 game mode: whether the server hears the game, the game sessions it recorded, and the
// relay script for game PCs that send over the web connection (for the admin only: its key lets
// anyone send game data).

import type { FastifyInstance } from 'fastify';
import { isGameSession, type SessionMeta } from '@gapline/core';
import type { GameSource } from '../game/game-source';
import { RELAY_PATH, type RelayKey } from '../game/relay';
import { relayScript } from '../game/relay-script';
import type { SessionStore } from '../timeline/store';
import type { GameProgress } from '../game/progress';
import { isAdmin } from './admin';

export interface GameSessionEntry extends SessionMeta {
  /** The recording saw the session from its start to its end. */
  complete: boolean;
  /** The session is still coming in from the game. */
  live: boolean;
  from?: number;
  to?: number;
}

/** A host for the script's URL: a name or address with a port, nothing that could break out of it. */
const HOST = /^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:.]+\](:\d{1,5})?$/;

export function registerGame(
  app: FastifyInstance,
  deps: {
    game?: GameSource;
    store: SessionStore;
    /** The player's progress across sessions. */
    progress?: GameProgress;
    port: number;
    /** Set when relays are on (a game source and ADMIN_TOKEN). */
    relayKey?: RelayKey;
    adminToken?: string;
  },
): void {
  // Relays need a game source and ADMIN_TOKEN, and can be switched off on the admin page.
  const relayKey = deps.game && deps.relayKey && deps.adminToken ? deps.relayKey : undefined;
  const relayOn = () => Boolean(relayKey && deps.game?.relayEnabled);

  app.get('/api/game/status', async () => ({
    ...(deps.game?.game ?? { enabled: false, port: deps.port, relays: 0 }),
    relay: relayOn() ? 'on' : 'off',
  }));

  app.post('/api/game/relay-script', async (req, reply) => {
    const relay = relayOn() ? relayKey : undefined;
    if (!relay) return reply.code(404).send({ error: 'relay off (set ADMIN_TOKEN)' });
    if (!isAdmin(req, deps.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    if (!HOST.test(req.host)) return reply.code(400).send({ error: 'unexpected host' });
    const url = `${req.protocol === 'https' ? 'wss' : 'ws'}://${req.host}${RELAY_PATH}`;
    return reply
      .header('content-type', 'text/plain; charset=utf-8')
      .header('content-disposition', 'attachment; filename="gapline-relay.ps1"')
      .header('cache-control', 'no-store')
      .send(relayScript({ url, key: relay.value }));
  });

  app.post('/api/game/relay-key', async (req, reply) => {
    const relay = relayOn() ? relayKey : undefined;
    if (!relay) return reply.code(404).send({ error: 'relay off (set ADMIN_TOKEN)' });
    if (!isAdmin(req, deps.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    if (relay.fixed) return reply.code(409).send({ error: 'the key is set by GAME_RELAY_KEY' });
    await relay.rotate();
    return { ok: true };
  });

  // The player's laps in every stored game session, a few sessions at a time while the history is
  // worked through (`pending`).
  app.get('/api/game/progress', async (_req, reply) => {
    if (!deps.progress) return reply.code(404).send({ error: 'no game progress' });
    const live = deps.game?.game.receiving ? deps.game.timeline?.meta?.id : undefined;
    reply.header('cache-control', 'no-store');
    return deps.progress.get(live);
  });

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
