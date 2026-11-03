// The admin token (ADMIN_TOKEN on the server), kept in this browser for admin actions.

// Before the stored state is read: what F1 Dash stored moves to Gapline's keys.
import './storage-migration';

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
