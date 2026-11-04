// Push subscriptions with the preferences of each device, kept in DATA_DIR/push.

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALERT_KINDS,
  MAX_DELAY_MS,
  SCHEDULE_KINDS,
  SESSION_ALERTS,
  type Alert,
  type AlertKind,
} from '@gapline/core';
import webpush from 'web-push';
import { z } from 'zod';

export const MAX_SUBSCRIPTIONS = 100;

export const PushPrefs = z.object({
  kinds: z.array(z.enum(ALERT_KINDS)).max(ALERT_KINDS.length),
  /** Three-letter codes; empty means every driver. */
  drivers: z.array(z.string().regex(/^[A-Z]{3}$/)).max(30),
  lang: z.enum(['en', 'de']),
  /** Broadcast delay: notifications wait this long so they don't spoil the TV picture (ms). */
  delayMs: z.number().int().min(0).max(MAX_DELAY_MS),
  /** A notification this many minutes before sessions of these kinds start. */
  reminders: z
    .object({
      kinds: z.array(z.enum(SCHEDULE_KINDS)).max(SCHEDULE_KINDS.length),
      leadMin: z.number().int().min(1).max(180),
    })
    .optional(),
});
export type PushPrefs = z.infer<typeof PushPrefs>;

export const PushSubscriptionInput = z.object({
  endpoint: z
    .string()
    .url()
    .max(1000)
    .refine((u) => u.startsWith('https://'), 'push endpoints use https'),
  keys: z.object({
    p256dh: z
      .string()
      .regex(/^[\w-]+=*$/)
      .max(200),
    auth: z
      .string()
      .regex(/^[\w-]+=*$/)
      .max(100),
  }),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInput>;

export interface StoredSubscription {
  subscription: PushSubscriptionInput;
  prefs: PushPrefs;
  createdAt: number;
}

export class SubscriptionStore {
  private readonly file: string;
  private subs = new Map<string, StoredSubscription>();

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'push', 'subscriptions.json');
  }

  async load(): Promise<void> {
    try {
      const list = JSON.parse(await fs.readFile(this.file, 'utf8')) as StoredSubscription[];
      this.subs = new Map(list.map((s) => [s.subscription.endpoint, s]));
    } catch {
      // none yet
    }
  }

  list(): StoredSubscription[] {
    return [...this.subs.values()];
  }

  get(endpoint: string): StoredSubscription | undefined {
    return this.subs.get(endpoint);
  }

  /** Adds or updates a subscription; false when the store is full. */
  async upsert(subscription: PushSubscriptionInput, prefs: PushPrefs): Promise<boolean> {
    const existing = this.subs.get(subscription.endpoint);
    if (!existing && this.subs.size >= MAX_SUBSCRIPTIONS) return false;
    this.subs.set(subscription.endpoint, {
      subscription,
      prefs,
      createdAt: existing?.createdAt ?? Date.now(),
    });
    await this.save();
    return true;
  }

  async remove(endpoint: string): Promise<void> {
    if (this.subs.delete(endpoint)) await this.save();
  }

  /** Writes are queued, so overlapping changes never race on the file. */
  private saving: Promise<void> = Promise.resolve();

  private save(): Promise<void> {
    const write = async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(this.list(), null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.file);
    };
    this.saving = this.saving.then(write, write);
    return this.saving;
  }
}

/** The server's VAPID key pair, created on first use and kept in DATA_DIR/push/vapid.json. */
export async function loadVapidKeys(dataDir: string): Promise<{ publicKey: string; privateKey: string }> {
  const file = path.join(dataDir, 'push', 'vapid.json');
  try {
    const keys = JSON.parse(await fs.readFile(file, 'utf8')) as { publicKey?: string; privateKey?: string };
    if (keys.publicKey && keys.privateKey) return { publicKey: keys.publicKey, privateKey: keys.privateKey };
  } catch {
    // create below
  }
  const keys = webpush.generateVAPIDKeys();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

export const wantsAlert = (prefs: PushPrefs, kind: AlertKind) => prefs.kinds.includes(kind);

/** Whether an alert is one these preferences ask for: its kind, and (about cars) their drivers. */
export function wantsAlertAbout(prefs: PushPrefs, alert: Alert, tla: (num: string) => string): boolean {
  if (!wantsAlert(prefs, alert.kind)) return false;
  if (SESSION_ALERTS.includes(alert.kind) || !prefs.drivers.length) return true;
  return alert.cars.some((num) => prefs.drivers.includes(tla(num)));
}
