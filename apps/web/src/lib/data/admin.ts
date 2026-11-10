// The admin token (ADMIN_TOKEN on the server), kept in this browser for admin actions.

// Before the stored state is read: what F1 Dash stored moves to Gapline's keys.
import '../ui/storage-migration';

const ADMIN_KEY = 'gapline.admin';

/** The admin token lives in sessionStorage, or in localStorage when the user asks to remember it. */
export function readAdmin(): { value: string; remember: boolean } {
  try {
    const stored = localStorage.getItem(ADMIN_KEY);
    if (stored) return { value: stored, remember: true };
    return { value: sessionStorage.getItem(ADMIN_KEY) ?? '', remember: false };
  } catch {
    return { value: '', remember: false };
  }
}

export function storeAdmin(value: string, remember: boolean): void {
  try {
    (remember ? localStorage : sessionStorage).setItem(ADMIN_KEY, value);
    (remember ? sessionStorage : localStorage).removeItem(ADMIN_KEY);
  } catch {
    // storage unavailable
  }
}

export function forgetAdmin(): void {
  try {
    localStorage.removeItem(ADMIN_KEY);
    sessionStorage.removeItem(ADMIN_KEY);
  } catch {
    // storage unavailable
  }
}

/** How the F1 TV token stands: fine, under a day left (`soon`), or expired, and the time left. */
export function tokenCountdown(
  expiresAt: number | undefined,
  now = Date.now(),
): { level: 'ok' | 'soon' | 'expired'; days: number; hours: number; minutes: number } | undefined {
  if (expiresAt === undefined) return undefined;
  const left = expiresAt - now;
  if (left <= 0) return { level: 'expired', days: 0, hours: 0, minutes: 0 };
  const minutes = Math.floor(left / 60_000);
  return {
    level: left < 24 * 3_600_000 ? 'soon' : 'ok',
    days: Math.floor(minutes / 1440),
    hours: Math.floor((minutes % 1440) / 60),
    minutes: minutes % 60,
  };
}
