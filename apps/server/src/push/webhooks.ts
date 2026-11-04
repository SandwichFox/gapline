// Webhooks: notifications posted to Discord, Slack, Telegram, ntfy or any URL taking JSON, kept in
// DATA_DIR/push/webhooks.json. Anyone who can open the dashboard can add one; whoever added it
// gets a key to change or delete it, and the admin token can change or delete any.

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { WEBHOOK_FORMATS, type WebhookFormat, type WebhookView } from '@gapline/core';
import { z } from 'zod';
import { PushPrefs } from './subscriptions';

export const MAX_WEBHOOKS = 50;

export const WebhookInput = z.object({
  name: z.string().trim().min(1).max(60),
  format: z.enum(WEBHOOK_FORMATS),
  /** The URL; for Telegram the bot token. */
  target: z.string().trim().min(1).max(500),
  /** Telegram: the chat (a number, or @channel). */
  chatId: z
    .string()
    .trim()
    .regex(/^(-?\d{1,20}|@\w{4,64})$/)
    .optional(),
  prefs: PushPrefs,
  results: z.boolean(),
});
export type WebhookInput = z.infer<typeof WebhookInput>;

/** An update may leave the target out to keep it, since the API only ever shows it shortened. */
export const WebhookUpdate = WebhookInput.extend({ target: WebhookInput.shape.target.optional() });
export type WebhookUpdate = z.infer<typeof WebhookUpdate>;

export interface StoredWebhook extends Omit<WebhookInput, 'chatId'> {
  id: string;
  chatId?: string;
  /** SHA-256 of the key handed to whoever added it. */
  keyHash: string;
  trusted: boolean;
  /** The dashboard's address as seen when it was added, for links back. */
  link?: string;
  createdAt: number;
}

const DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com']);
const TELEGRAM_TOKEN = /^\d{5,15}:[\w-]{30,60}$/;

/** Addresses only an admin may send to: loopback, private networks, link-local and the like. */
const LOCAL = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  LOCAL.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const)
  LOCAL.addSubnet(addr, prefix, 'ipv6');

/** Whether an IP address is on the public internet. */
export function isPublicAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (!family) return false;
  if (family === 6) {
    // IPv4 mapped into IPv6 (::ffff:10.0.0.1).
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
    if (mapped) return isPublicAddress(mapped);
    return !LOCAL.check(ip, 'ipv6');
  }
  return !LOCAL.check(ip, 'ipv4');
}

const bareHost = (url: URL) => url.hostname.replace(/^\[|\]$/g, '');

/** Why a target can't be used, or undefined when it can. */
export function targetProblem(format: WebhookFormat, target: string, trusted: boolean): string | undefined {
  if (format === 'telegram') return TELEGRAM_TOKEN.test(target) ? undefined : 'invalid bot token';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return 'invalid URL';
  }
  if (url.username || url.password) return 'URLs with a user name or password are not supported';
  if (format === 'discord') {
    if (
      url.protocol !== 'https:' ||
      !DISCORD_HOSTS.has(url.hostname) ||
      !url.pathname.startsWith('/api/webhooks/')
    )
      return 'not a Discord webhook URL';
    return undefined;
  }
  if (format === 'ntfy' && url.pathname.split('/').filter(Boolean).length < 1) return 'the URL needs a topic';
  if (trusted) return url.protocol === 'https:' || url.protocol === 'http:' ? undefined : 'use https or http';
  if (url.protocol !== 'https:') return 'use https (plain http needs the admin token)';
  const host = bareHost(url);
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  )
    return 'local addresses need the admin token';
  if (net.isIP(host) && !isPublicAddress(host)) return 'local addresses need the admin token';
  return undefined;
}

/** A target as the API shows it: enough to recognise, not enough to post to. */
export function maskTarget(format: WebhookFormat, target: string): string {
  if (format === 'telegram') return `${target.split(':')[0]}:…`;
  try {
    const url = new URL(target);
    const first = url.pathname.split('/').filter(Boolean)[0];
    if (format === 'discord') {
      const id = url.pathname.split('/')[3];
      return `${url.host}/api/webhooks/${id ?? ''}/…`;
    }
    return `${url.protocol}//${url.host}/${first ? `${first.slice(0, 4)}…` : ''}`;
  } catch {
    return '…';
  }
}

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

export class WebhookStore {
  private readonly file: string;
  private hooks = new Map<string, StoredWebhook>();
  /** Deliveries since the server started. */
  private readonly status = new Map<string, Pick<WebhookView, 'lastOk' | 'lastError'>>();

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'push', 'webhooks.json');
  }

  async load(): Promise<void> {
    try {
      const list = JSON.parse(await fs.readFile(this.file, 'utf8')) as StoredWebhook[];
      this.hooks = new Map(list.map((h) => [h.id, h]));
    } catch {
      // none yet
    }
  }

  list(): StoredWebhook[] {
    return [...this.hooks.values()];
  }

  get(id: string): StoredWebhook | undefined {
    return this.hooks.get(id);
  }

  /** Whether `key` is the one handed out when this webhook was added. */
  hasKey(id: string, key: string | undefined): boolean {
    const hook = this.hooks.get(id);
    if (!hook || !key) return false;
    const a = Buffer.from(hashKey(key));
    const b = Buffer.from(hook.keyHash);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Adds a webhook and returns it with its key; undefined when the store is full. */
  async add(
    input: WebhookInput,
    opts: { trusted: boolean; link?: string },
  ): Promise<{ hook: StoredWebhook; key: string } | undefined> {
    if (this.hooks.size >= MAX_WEBHOOKS) return undefined;
    const key = randomBytes(24).toString('base64url');
    const hook: StoredWebhook = {
      ...input,
      chatId: input.format === 'telegram' ? input.chatId : undefined,
      id: randomUUID(),
      keyHash: hashKey(key),
      trusted: opts.trusted,
      link: opts.link,
      createdAt: Date.now(),
    };
    this.hooks.set(hook.id, hook);
    await this.save();
    return { hook, key };
  }

  async update(id: string, input: WebhookUpdate, trusted: boolean): Promise<StoredWebhook | undefined> {
    const hook = this.hooks.get(id);
    if (!hook) return undefined;
    const target = input.target ?? hook.target;
    const next: StoredWebhook = {
      ...hook,
      ...input,
      target,
      chatId: input.format === 'telegram' ? input.chatId : undefined,
      trusted,
    };
    this.hooks.set(id, next);
    if (target !== hook.target) this.status.delete(id);
    await this.save();
    return next;
  }

  async remove(id: string): Promise<void> {
    this.status.delete(id);
    if (this.hooks.delete(id)) await this.save();
  }

  record(id: string, result: { ok: true } | { ok: false; message: string }): void {
    const s = this.status.get(id) ?? {};
    if (result.ok) this.status.set(id, { lastOk: Date.now() });
    else this.status.set(id, { ...s, lastError: { at: Date.now(), message: result.message.slice(0, 200) } });
  }

  view(hook: StoredWebhook): WebhookView {
    return {
      id: hook.id,
      name: hook.name,
      format: hook.format,
      target: maskTarget(hook.format, hook.target),
      chatId: hook.chatId,
      prefs: hook.prefs,
      results: hook.results,
      trusted: hook.trusted,
      createdAt: hook.createdAt,
      ...this.status.get(hook.id),
    };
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
