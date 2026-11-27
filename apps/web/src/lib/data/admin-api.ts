// The admin page's requests (/api/admin/*), each with the admin token kept in this browser.

import type { AdminSetting, AdminStorage, AutoSignInStatus } from '@gapline/core';
import { readAdmin } from './admin';
import { api } from './api';
import type { GameStatus } from './game';

function adminApi<T>(path: string, init: RequestInit = {}, token = readAdmin().value): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${token}`);
  return api<T>(path, { ...init, headers });
}

/** Whether the server takes this admin token (throws an ApiError with 401 when it doesn't). */
export const checkAdmin = (token: string) => adminApi<{ ok: true }>('/api/admin/check', {}, token);

export const adminSettings = () => adminApi<{ settings: AdminSetting[] }>('/api/admin/settings');

export const adminStorage = () => adminApi<AdminStorage>('/api/admin/storage');

export const clearCaches = () =>
  adminApi<{ freed: number; replays: number }>('/api/admin/caches/clear', { method: 'POST' });

export const reconnectLive = () => adminApi<{ ok: true }>('/api/admin/live/reconnect', { method: 'POST' });

export const setF1tvToken = (token: string) =>
  adminApi('/api/admin/f1tv-token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });

/** The server's own F1 TV sign-in: how the last one went, and one now. */
export const f1tvSignIn = () => adminApi<AutoSignInStatus>('/api/admin/f1tv-sign-in');
export const f1tvSignInNow = () => adminApi<AutoSignInStatus>('/api/admin/f1tv-sign-in', { method: 'POST' });

/** The F1 25 settings: telemetry, the UDP port (open or closed, its number) and relays. */
export interface GameSettings {
  enabled: boolean;
  udp: boolean;
  port: number;
  relay: boolean;
}

export interface AdminGame {
  /** In force now. */
  settings: GameSettings;
  /** From the server's environment. */
  defaults: GameSettings;
  /** Set on the admin page, over the environment's. */
  custom: boolean;
  /** Relays can be used at all (ADMIN_TOKEN is set). */
  relayAvailable: boolean;
  status: GameStatus;
}

export const adminGame = () => adminApi<AdminGame>('/api/admin/game');

export const setAdminGame = (change: Partial<GameSettings>) =>
  adminApi<AdminGame>('/api/admin/game', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(change),
  });

export const resetAdminGame = () => adminApi<AdminGame>('/api/admin/game', { method: 'DELETE' });
