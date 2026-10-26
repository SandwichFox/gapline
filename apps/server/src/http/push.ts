// Web push: the public VAPID key, and subscribing devices with their preferences. Anyone who can
// open the dashboard can subscribe; notifications only carry public session information.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PushService } from '../push/service';
import { PushPrefs, PushSubscriptionInput, type SubscriptionStore } from '../push/subscriptions';

const Subscribe = z.object({ subscription: PushSubscriptionInput, prefs: PushPrefs });
const Endpoint = z.object({ endpoint: z.string().max(1000) });

export function registerPush(
  app: FastifyInstance,
  deps: { publicKey: string; store: SubscriptionStore; service: PushService },
): void {
  app.get('/api/push/key', async () => ({ publicKey: deps.publicKey }));

  app.post('/api/push/subscribe', async (req, reply) => {
    const parsed = Subscribe.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid subscription' });
    const ok = await deps.store.upsert(parsed.data.subscription, parsed.data.prefs);
    if (!ok) return reply.code(429).send({ error: 'too many subscriptions' });
    return { ok: true };
  });

  app.post('/api/push/unsubscribe', async (req, reply) => {
    const parsed = Endpoint.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid endpoint' });
    await deps.store.remove(parsed.data.endpoint);
    return { ok: true };
  });

  app.post('/api/push/test', async (req, reply) => {
    const parsed = Endpoint.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid endpoint' });
    if (!deps.store.get(parsed.data.endpoint)) return reply.code(404).send({ error: 'not subscribed' });
    const ok = await deps.service.test(parsed.data.endpoint);
    return ok ? { ok } : reply.code(502).send({ error: 'delivery failed' });
  });
}
