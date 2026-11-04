// Sends notifications for live sessions: watches the live timeline, turns changes into alerts, and
// delivers them to each subscription that wants them, after that device's broadcast delay.

import { detectAlerts, type Alert, type F1State } from '@gapline/core';
import webpush from 'web-push';
import { proxyUrlFor } from '../http';
import type { LiveSource } from '../live/live-service';
import type { Logger } from '../log';
import { alertText, testText } from './messages';
import {
  wantsAlertAbout,
  type PushSubscriptionInput,
  type StoredSubscription,
  type SubscriptionStore,
} from './subscriptions';

export interface PushPayload {
  title: string;
  body: string;
  /** Notifications with the same tag replace each other on the device. */
  tag: string;
  url: string;
}

export interface PushSender {
  send(subscription: PushSubscriptionInput, payload: PushPayload): Promise<'ok' | 'gone' | 'failed'>;
}

export function webPushSender(
  keys: { publicKey: string; privateKey: string },
  subject: string,
  log: Logger,
): PushSender {
  return {
    async send(subscription, payload) {
      try {
        await webpush.sendNotification(subscription, JSON.stringify(payload), {
          vapidDetails: { subject, ...keys },
          TTL: 300,
          urgency: 'high',
          // web-push tunnels through a proxy itself when given its URL.
          proxy: proxyUrlFor(subscription.endpoint),
        });
        return 'ok';
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // The push service has dropped this subscription (app uninstalled, permission revoked).
        if (status === 404 || status === 410) return 'gone';
        log.warn(
          { status, host: new URL(subscription.endpoint).host, err: String(err) },
          'push delivery failed',
        );
        return 'failed';
      }
    },
  };
}

/** At most this many notifications per device and minute. */
const RATE_LIMIT = 10;
/** Live state is compared at most this often (ms). */
const CHECK_MS = 500;

export class PushService {
  private live?: LiveSource;
  private prev?: F1State;
  private timer?: NodeJS.Timeout;
  /** Undercut alerts already sent, per device and tag. */
  private readonly sentOnce = new Set<string>();
  private readonly recent = new Map<string, number[]>();
  private readonly pending = new Set<NodeJS.Timeout>();
  /** Others told of every alert too (webhooks). */
  private readonly listeners: ((alert: Alert, state: F1State) => void)[] = [];

  constructor(
    private readonly store: SubscriptionStore,
    private readonly sender: PushSender,
    private readonly log: Logger,
  ) {}

  attach(live: LiveSource): void {
    this.live = live;
    this.prev = live.timeline?.head;
    // A new session starts without alerts for what already happened.
    live.on('timeline', () => {
      this.prev = live.timeline?.head;
    });
    live.on('append', () => {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        this.check();
      }, CHECK_MS);
    });
  }

  stop(): void {
    clearTimeout(this.timer);
    for (const t of this.pending) clearTimeout(t);
    this.pending.clear();
  }

  /** Compares the live state with the last check and dispatches what changed. */
  check(): void {
    const next = this.live?.timeline?.head;
    const prev = this.prev;
    this.prev = next;
    if (!next || !prev || next === prev) return;
    if (prev.topics.SessionInfo?.Key !== next.topics.SessionInfo?.Key) return;
    for (const alert of detectAlerts(prev, next)) {
      this.dispatch(alert, next);
      for (const listener of this.listeners) listener(alert, next);
    }
  }

  /** Calls `listener` with every alert of the live session as it is detected. */
  onAlert(listener: (alert: Alert, state: F1State) => void): void {
    this.listeners.push(listener);
  }

  dispatch(alert: Alert, state: F1State): void {
    const tla = (num: string) => state.topics.DriverList?.[num]?.Tla ?? '';
    for (const sub of this.store.list()) {
      const { prefs } = sub;
      if (!wantsAlertAbout(prefs, alert, tla)) continue;
      if (alert.kind === 'undercut') {
        const key = `${sub.subscription.endpoint}|${alert.tag}`;
        if (this.sentOnce.has(key)) continue;
        this.sentOnce.add(key);
      }
      // Wait for the device's broadcast delay, so the phone doesn't spoil the TV picture.
      const timer = setTimeout(() => {
        this.pending.delete(timer);
        void this.deliver(sub.subscription.endpoint, alert);
      }, prefs.delayMs);
      this.pending.add(timer);
    }
  }

  private async deliver(endpoint: string, alert: Alert): Promise<void> {
    const sub = this.store.get(endpoint);
    if (!sub || !this.allow(endpoint)) return;
    await this.send(sub, { ...alertText(alert, sub.prefs.lang), tag: alert.tag, url: '/' });
  }

  /** Sends a notification to one subscription right away (no broadcast delay), within the rate limit. */
  async notify(endpoint: string, payload: PushPayload): Promise<void> {
    const sub = this.store.get(endpoint);
    if (!sub || !this.allow(endpoint)) return;
    await this.send(sub, payload);
  }

  /** Sends a test notification to one subscription; false when it is unknown or delivery failed. */
  async test(endpoint: string): Promise<boolean> {
    const sub = this.store.get(endpoint);
    if (!sub) return false;
    return (
      (await this.send(sub, { ...testText(sub.prefs.lang), tag: 'test', url: '/settings#notifications' })) ===
      'ok'
    );
  }

  private async send(sub: StoredSubscription, payload: PushPayload) {
    const result = await this.sender.send(sub.subscription, payload);
    if (result === 'gone') await this.store.remove(sub.subscription.endpoint);
    return result;
  }

  private allow(endpoint: string): boolean {
    const now = Date.now();
    const times = (this.recent.get(endpoint) ?? []).filter((t) => now - t < 60_000);
    if (times.length >= RATE_LIMIT) return false;
    times.push(now);
    this.recent.set(endpoint, times);
    return true;
  }
}
