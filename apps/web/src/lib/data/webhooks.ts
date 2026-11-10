// Webhooks (Discord, Slack, Telegram, ntfy, JSON): the ones this browser added, kept by their id
// and key, or every one when the admin token is set.

import type { NotifyPrefs, WebhookFormat, WebhookView } from '@gapline/core';
import { readAdmin } from './admin';
import { api, ApiError } from './api';

const KEYS = 'gapline.webhooks';

interface HookKey {
  id: string;
  key: string;
}

function readKeys(): HookKey[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEYS) ?? '[]') as unknown;
    return Array.isArray(list)
      ? list.filter((h): h is HookKey => typeof h?.id === 'string' && typeof h?.key === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeKeys(keys: HookKey[]): void {
  try {
    localStorage.setItem(KEYS, JSON.stringify(keys));
  } catch {
    // storage unavailable: the webhook still works, this browser just can't manage it later
  }
}

const keyOf = (id: string) => readKeys().find((h) => h.id === id)?.key;

/** The request's headers: the admin token if set, the webhook's key, and (with a body) its type. */
function headers(id?: string, json = true): Record<string, string> {
  const h: Record<string, string> = json ? { 'content-type': 'application/json' } : {};
  const admin = readAdmin().value;
  if (admin) h.authorization = `Bearer ${admin}`;
  const key = id ? keyOf(id) : undefined;
  if (key) h['x-webhook-key'] = key;
  return h;
}

export interface WebhookForm {
  name: string;
  format: WebhookFormat;
  /** Left empty when editing keeps the current one. */
  target: string;
  chatId?: string;
  prefs: NotifyPrefs;
  results: boolean;
}

/** Every webhook for the admin, otherwise the ones this browser added. */
export async function listWebhooks(): Promise<{ webhooks: WebhookView[]; admin: boolean }> {
  if (readAdmin().value) {
    try {
      const { webhooks } = await api<{ webhooks: WebhookView[] }>('/api/webhooks', {
        headers: headers(undefined, false),
      });
      return { webhooks, admin: true };
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) throw err;
    }
  }
  const keys = readKeys();
  if (!keys.length) return { webhooks: [], admin: false };
  const { webhooks } = await api<{ webhooks: WebhookView[] }>('/api/webhooks/mine', {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ hooks: keys }),
  });
  // Forget the ones deleted elsewhere.
  writeKeys(keys.filter((k) => webhooks.some((w) => w.id === k.id)));
  return { webhooks, admin: false };
}

const payload = (form: WebhookForm) =>
  JSON.stringify({
    ...form,
    target: form.target.trim() || undefined,
    chatId: form.format === 'telegram' ? form.chatId?.trim() || undefined : undefined,
  });

export async function createWebhook(form: WebhookForm): Promise<WebhookView> {
  const { webhook, key } = await api<{ webhook: WebhookView; key: string }>('/api/webhooks', {
    method: 'POST',
    headers: headers(),
    body: payload(form),
  });
  writeKeys([...readKeys(), { id: webhook.id, key }]);
  return webhook;
}

export async function updateWebhook(id: string, form: WebhookForm): Promise<WebhookView> {
  const { webhook } = await api<{ webhook: WebhookView }>(`/api/webhooks/${id}`, {
    method: 'PUT',
    headers: headers(id),
    body: payload(form),
  });
  return webhook;
}

export async function deleteWebhook(id: string): Promise<void> {
  await api(`/api/webhooks/${id}`, { method: 'DELETE', headers: headers(id, false) });
  writeKeys(readKeys().filter((k) => k.id !== id));
}

/** Sends a test message; throws with the service's answer when it fails. */
export async function testWebhook(id: string): Promise<void> {
  await api(`/api/webhooks/${id}/test`, { method: 'POST', headers: headers(id, false) });
}
