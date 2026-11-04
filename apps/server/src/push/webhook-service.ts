// Delivers live session alerts and reminders to webhooks: the same alerts as push notifications,
// filtered by each webhook's preferences and sent after its broadcast delay.

import dns from 'node:dns';
import net from 'node:net';
import { selectDriverRows, type Alert, type F1State } from '@gapline/core';
import { Agent, fetch, type Dispatcher, type Response } from 'undici';
import { dispatcher as proxyDispatcher, proxyUrlFor, USER_AGENT } from '../http';
import type { Logger } from '../log';
import { alertText, testText } from './messages';
import { wantsAlertAbout } from './subscriptions';
import {
  formatRequest,
  messageColor,
  type ResultLine,
  type WebhookMessage,
  type WebhookRequest,
} from './webhook-formats';
import { isPublicAddress, type StoredWebhook, type WebhookStore } from './webhooks';

export type DeliveryResult = { ok: true } | { ok: false; message: string };

/** Sends one request; `guard` refuses addresses that aren't public. */
export type WebhookTransport = (req: WebhookRequest, guard: boolean) => Promise<DeliveryResult>;

/** At most this many messages per webhook and minute. */
const RATE_LIMIT = 10;
const TIMEOUT_MS = 10_000;
/** Longest wait for a service that asks to retry later (429). */
const MAX_RETRY_MS = 10_000;

/** Resolves like dns.lookup, but fails for addresses that aren't public. */
const publicLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const ok = addresses.filter((a) => isPublicAddress(a.address));
    if (!ok.length) return callback(new Error(`${hostname} is not a public address`), '', 0);
    if (options.all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, ok);
    callback(null, ok[0]!.address, ok[0]!.family);
  });
};

const guardedAgent = new Agent({ connect: { lookup: publicLookup } });

async function retryAfterMs(res: Response): Promise<number | undefined> {
  const header = Number(res.headers.get('retry-after'));
  if (header > 0) return header * 1000;
  try {
    const body = (await res.json()) as { retry_after?: number; parameters?: { retry_after?: number } };
    const s = body.retry_after ?? body.parameters?.retry_after;
    return s && s > 0 ? s * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/** Posts with fetch: through the proxy when one is set, and once more after a 429. */
export const httpTransport: WebhookTransport = async (req, guard) => {
  const url = new URL(req.url);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (guard && net.isIP(host) && !isPublicAddress(host))
    return { ok: false, message: 'not a public address' };
  const viaProxy = Boolean(proxyUrlFor(req.url));
  if (guard && viaProxy && !net.isIP(host)) {
    // The proxy connects, so check what the name resolves to here.
    const addresses = await dns.promises.lookup(host, { all: true }).catch(() => []);
    if (!addresses.some((a) => isPublicAddress(a.address)))
      return { ok: false, message: 'not a public address' };
  }
  const dispatcher: Dispatcher = viaProxy || !guard ? proxyDispatcher : guardedAgent;
  const send = () =>
    fetch(req.url, {
      method: 'POST',
      headers: { 'user-agent': USER_AGENT, ...req.headers },
      body: req.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      dispatcher,
    });
  try {
    let res = await send();
    if (res.status === 429) {
      const wait = await retryAfterMs(res);
      if (wait !== undefined && wait <= MAX_RETRY_MS) {
        await new Promise((r) => setTimeout(r, wait));
        res = await send();
      }
    }
    if (res.ok) return { ok: true };
    const text = await res.text().catch(() => '');
    return { ok: false, message: `HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}` };
  } catch (err) {
    const cause = (err as { cause?: unknown }).cause;
    return { ok: false, message: String(cause instanceof Error ? cause.message : (err as Error).message) };
  }
};

/** "Mexico City Grand Prix · Race". */
export function sessionLabel(state: F1State): string | undefined {
  const info = state.topics.SessionInfo;
  return [info?.Meeting?.Name, info?.Name].filter(Boolean).join(' · ') || undefined;
}

/** The first ten in the classification. */
export function topTen(state: F1State): ResultLine[] {
  const race = /race|sprint/i.test(state.topics.SessionInfo?.Type ?? '');
  return selectDriverRows(state)
    .filter((r) => r.position !== undefined)
    .sort((a, b) => a.position! - b.position!)
    .slice(0, 10)
    .map((r) => ({
      position: r.position!,
      tla: r.tla,
      name: r.name,
      team: r.team,
      time: r.position === 1 ? (race ? undefined : r.bestLap.value) : race ? r.gapToLeader : r.bestLap.value,
    }));
}

export class WebhookService {
  private readonly pending = new Set<NodeJS.Timeout>();
  /** Undercut alerts already sent, per webhook and tag. */
  private readonly sentOnce = new Set<string>();
  private readonly recent = new Map<string, number[]>();

  constructor(
    private readonly store: WebhookStore,
    private readonly log: Logger,
    private readonly transport: WebhookTransport = httpTransport,
  ) {}

  stop(): void {
    for (const t of this.pending) clearTimeout(t);
    this.pending.clear();
  }

  /** Sends an alert to every webhook that wants it, after its broadcast delay. */
  dispatch(alert: Alert, state: F1State): void {
    const drivers = state.topics.DriverList ?? {};
    const tla = (num: string) => drivers[num]?.Tla ?? '';
    const session = sessionLabel(state);
    const results = alert.kind === 'chequered' ? topTen(state) : undefined;
    for (const hook of this.store.list()) {
      if (!wantsAlertAbout(hook.prefs, alert, tla)) continue;
      if (alert.kind === 'undercut') {
        const key = `${hook.id}|${alert.tag}`;
        if (this.sentOnce.has(key)) continue;
        this.sentOnce.add(key);
      }
      const msg: WebhookMessage = {
        kind: alert.kind,
        ...alertText(alert, hook.prefs.lang),
        tag: alert.tag,
        session,
        cars: alert.cars.map(tla).filter(Boolean),
        data: alert.data,
        color: messageColor(alert.kind, drivers[alert.cars[0] ?? '']?.TeamColour),
        results: hook.results ? results : undefined,
        url: hook.link,
        sentAt: '',
      };
      const timer = setTimeout(() => {
        this.pending.delete(timer);
        void this.deliver(hook.id, msg);
      }, hook.prefs.delayMs);
      this.pending.add(timer);
    }
  }

  /** Sends a reminder (or anything else) to one webhook right away. */
  async notify(
    id: string,
    payload: { kind: WebhookMessage['kind']; title: string; body: string; tag: string; session?: string },
  ): Promise<DeliveryResult> {
    const hook = this.store.get(id);
    if (!hook) return { ok: false, message: 'unknown webhook' };
    return this.deliver(id, {
      ...payload,
      cars: [],
      data: {},
      color: messageColor(payload.kind),
      url: hook.link,
      sentAt: '',
    });
  }

  /** A test message, to check a webhook works. */
  test(id: string): Promise<DeliveryResult> {
    const hook = this.store.get(id);
    if (!hook) return Promise.resolve({ ok: false, message: 'unknown webhook' });
    return this.notify(id, { kind: 'test', ...testText(hook.prefs.lang), tag: 'test' });
  }

  private async deliver(id: string, msg: WebhookMessage): Promise<DeliveryResult> {
    // Looked up again: it may have been changed or deleted during the delay.
    const hook = this.store.get(id);
    if (!hook) return { ok: false, message: 'unknown webhook' };
    if (!this.allow(id)) return { ok: false, message: 'rate limited' };
    const result = await this.send(hook, { ...msg, sentAt: new Date().toISOString() });
    this.store.record(id, result);
    if (!result.ok)
      this.log.warn({ webhook: id, format: hook.format, error: result.message }, 'webhook delivery failed');
    return result;
  }

  private send(hook: StoredWebhook, msg: WebhookMessage): Promise<DeliveryResult> {
    return this.transport(formatRequest(hook.format, hook.target, msg, hook.chatId), !hook.trusted);
  }

  private allow(id: string): boolean {
    const now = Date.now();
    const times = (this.recent.get(id) ?? []).filter((t) => now - t < 60_000);
    if (times.length >= RATE_LIMIT) return false;
    times.push(now);
    this.recent.set(id, times);
    return true;
  }
}
