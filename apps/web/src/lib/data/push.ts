// Web push on this device: the service worker, the browser's push subscription, and the
// preferences the server filters notifications by.

import type { AlertKind, ScheduleSession } from '@gapline/core';
import { useEffect } from 'react';
import i18n from '../../i18n';
import { api } from './api';
import { useSettings } from '../ui/settings';

/** The alert kinds in groups, as the settings show them. */
export const ALERT_GROUPS: { title: string; kinds: AlertKind[] }[] = [
  { title: 'push.group.session', kinds: ['start', 'red', 'sc', 'vsc', 'green', 'rain', 'chequered'] },
  { title: 'push.group.stewards', kinds: ['penalty', 'investigation'] },
  { title: 'push.group.cars', kinds: ['pit', 'retired', 'undercut'] },
];

/** Push needs a secure context (HTTPS or localhost), a service worker and the Push API. */
export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** iPhone and iPad only allow push for apps added to the home screen. */
export function needsHomeScreen(): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('/sw.js').catch((err: unknown) => console.warn('service worker', err));
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 =
    base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) =>
  Boolean(a) && new Uint8Array(a!).length === b.length && new Uint8Array(a!).every((v, i) => v === b[i]);

export interface PushPrefs {
  kinds: AlertKind[];
  drivers: string[];
  lang: 'en' | 'de';
  delayMs: number;
  reminders: { kinds: ScheduleSession['kind'][]; leadMin: number };
}

/** The preferences sent to the server, from the settings. */
export function currentPrefs(): PushPrefs {
  const s = useSettings.getState();
  return {
    kinds: s.spoilerFree ? [] : s.pushKinds,
    drivers: s.pushFavoritesOnly ? s.favorites : [],
    lang: i18n.language?.startsWith('de') ? 'de' : 'en',
    delayMs: Math.round(s.liveDelayMs),
    reminders: { kinds: s.reminderKinds, leadMin: s.reminderLeadMin },
  };
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export class PushPermissionError extends Error {}

/** Asks for permission, subscribes with the server's key and sends the preferences. */
export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted')
    throw new PushPermissionError('permission denied');
  const { publicKey } = await api<{ publicKey: string }>('/api/push/key');
  const key = keyBytes(publicKey);
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // A subscription made for another server key (e.g. after a data reset) has to be replaced.
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await sendPrefs(sub);
  useSettings.getState().set({ pushEnabled: true });
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (sub) {
    await api('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe();
  }
  useSettings.getState().set({ pushEnabled: false });
}

export async function sendPrefs(sub: PushSubscription): Promise<void> {
  await api('/api/push/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), prefs: currentPrefs() }),
  });
}

export async function sendTest(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) throw new Error('not subscribed');
  await api('/api/push/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
}

/** Keeps the server's copy of the preferences in step with the settings while push is on. */
export function usePushPrefsSync(): void {
  const enabled = useSettings((s) => s.pushEnabled);
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const kinds = useSettings((s) => s.pushKinds);
  const favoritesOnly = useSettings((s) => s.pushFavoritesOnly);
  const favorites = useSettings((s) => s.favorites);
  const delay = useSettings((s) => s.liveDelayMs);
  const language = useSettings((s) => s.language);
  const reminderKinds = useSettings((s) => s.reminderKinds);
  const reminderLead = useSettings((s) => s.reminderLeadMin);
  useEffect(() => {
    if (!enabled || !pushSupported()) return;
    const timer = setTimeout(() => {
      void currentSubscription()
        .then((sub) => (sub ? sendPrefs(sub) : undefined))
        .catch(() => {});
    }, 1000);
    return () => clearTimeout(timer);
  }, [spoilerFree, enabled, kinds, favoritesOnly, favorites, delay, language, reminderKinds, reminderLead]);
}
