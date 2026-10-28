// Admin endpoints, enabled only when ADMIN_TOKEN is set: replacing the F1 TV token at runtime (from
// the settings, the bookmark or the browser extension).

import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { LiveService } from '../live/live-service';
import type { ApiDeps } from './api';

export function isAdmin(req: FastifyRequest, adminToken: string | undefined): boolean {
  if (!adminToken) return false;
  const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function registerAdmin(app: FastifyInstance, deps: ApiDeps): void {
  const { config, tokens, live, archive } = deps;

  // Lets the browser extension check its admin token before it saves it.
  app.get('/api/admin/check', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    return { ok: true };
  });

  app.post<{ Body: { token?: string } }>('/api/admin/f1tv-token', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    const input = typeof req.body?.token === 'string' ? req.body.token : '';
    if (input.length > 20_000) return reply.code(400).send({ error: 'token too long' });
    const status = await tokens.set(input);
    if (!status.present) return reply.code(400).send(status);
    if (live instanceof LiveService) live.reconnect();
    void archive.probe(true);
    return status;
  });

  app.delete('/api/admin/f1tv-token', async (req, reply) => {
    if (!config.adminToken) return reply.code(404).send({ error: 'admin API disabled (set ADMIN_TOKEN)' });
    if (!isAdmin(req, config.adminToken)) return reply.code(401).send({ error: 'unauthorised' });
    await tokens.clear();
    if (live instanceof LiveService) live.reconnect();
    return tokens.status();
  });
}
