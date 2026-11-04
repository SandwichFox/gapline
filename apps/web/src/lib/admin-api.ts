// The admin page's requests (/api/admin/*), each with the admin token kept in this browser.

import type { AdminSetting, AdminStorage } from '@gapline/core';
import { readAdmin } from './admin';
import { api } from './api';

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
