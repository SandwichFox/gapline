// Webhooks: anyone who can open the dashboard can add one and gets a key for it, sent back as
// X-Webhook-Key to see, change, test or delete it. The admin token reaches every webhook, and a
// webhook added or changed with it may post to local addresses and plain HTTP.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { WebhookService } from '../push/webhook-service';
import {
  targetProblem,
  WebhookInput,
  WebhookUpdate,
  type StoredWebhook,
  type WebhookStore,
} from '../push/webhooks';
import { isAdmin } from './admin';

const Mine = z.object({
  hooks: z.array(z.object({ id: z.string().max(64), key: z.string().max(100) })).max(50),
});
const Id = z.object({ id: z.string().max(64) });

export function registerWebhooks(
  app: FastifyInstance,
  deps: { store: WebhookStore; service: WebhookService; adminToken?: string },
): void {
  const { store, service } = deps;
  const admin = (req: FastifyRequest) => isAdmin(req, deps.adminToken);

  /** The webhook the request may act on, or a reply saying why not. */
  const owned = (req: FastifyRequest, reply: FastifyReply): StoredWebhook | undefined => {
    const params = Id.safeParse(req.params);
    const hook = params.success ? store.get(params.data.id) : undefined;
    const key = req.headers['x-webhook-key'];
    if (hook && (admin(req) || store.hasKey(hook.id, typeof key === 'string' ? key : undefined))) return hook;
    void reply.code(404).send({ error: 'unknown webhook' });
    return undefined;
  };

  // Every webhook, for the admin.
  app.get('/api/webhooks', async (req, reply) => {
    if (!admin(req)) return reply.code(401).send({ error: 'unauthorised' });
    return { webhooks: store.list().map((h) => store.view(h)) };
  });

  // The webhooks this browser added (it keeps their ids and keys).
  app.post('/api/webhooks/mine', async (req, reply) => {
    const parsed = Mine.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid request' });
    const hooks = parsed.data.hooks
      .filter((h) => store.hasKey(h.id, h.key))
      .map((h) => store.view(store.get(h.id)!));
    return { webhooks: hooks };
  });

  app.post('/api/webhooks', async (req, reply) => {
    const parsed = WebhookInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid webhook' });
    const trusted = admin(req);
    const problem = targetProblem(parsed.data.format, parsed.data.target, trusted);
    if (problem) return reply.code(400).send({ error: problem });
    if (parsed.data.format === 'telegram' && !parsed.data.chatId)
      return reply.code(400).send({ error: 'a Telegram chat id is needed' });
    const added = await store.add(parsed.data, { trusted, link: `${req.protocol}://${req.host}` });
    if (!added) return reply.code(429).send({ error: 'too many webhooks' });
    return { webhook: store.view(added.hook), key: added.key };
  });

  app.put('/api/webhooks/:id', async (req, reply) => {
    const hook = owned(req, reply);
    if (!hook) return reply;
    const parsed = WebhookUpdate.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid webhook' });
    const target = parsed.data.target ?? hook.target;
    // A new target is checked as whoever sends it; an unchanged one keeps what it was allowed.
    const trusted =
      parsed.data.target === undefined || parsed.data.target === hook.target
        ? hook.trusted || admin(req)
        : admin(req);
    if (parsed.data.target === undefined && parsed.data.format !== hook.format)
      return reply.code(400).send({ error: 'a new format needs its target' });
    const problem = targetProblem(parsed.data.format, target, trusted);
    if (problem) return reply.code(400).send({ error: problem });
    if (parsed.data.format === 'telegram' && !parsed.data.chatId)
      return reply.code(400).send({ error: 'a Telegram chat id is needed' });
    const next = await store.update(hook.id, parsed.data, trusted);
    return { webhook: store.view(next!) };
  });

  app.delete('/api/webhooks/:id', async (req, reply) => {
    const hook = owned(req, reply);
    if (!hook) return reply;
    await store.remove(hook.id);
    return { ok: true };
  });

  app.post('/api/webhooks/:id/test', async (req, reply) => {
    const hook = owned(req, reply);
    if (!hook) return reply;
    const result = await service.test(hook.id);
    return result.ok
      ? { ok: true, webhook: store.view(store.get(hook.id)!) }
      : reply.code(502).send({ error: result.message, webhook: store.view(store.get(hook.id)!) });
  });
}
