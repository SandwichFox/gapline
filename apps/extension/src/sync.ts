// What the extension does: finds the newest F1 TV token this browser is signed in with on
// formula1.com and, when it outlives the dashboard's, sends it there with the admin token. F1 only
// issues a new token when you sign in, so when the dashboard's runs low it says to sign in again.

import { newestToken, tokenStatus, type TokenStatus } from '@gapline/core/token';

export interface Settings {
  /** The dashboard's origin, such as http://localhost:3000. */
  dashboard?: string;
  /** ADMIN_TOKEN of the dashboard's server. */
  admin?: string;
}

export type Problem = 'setup' | 'unreachable' | 'adminOff' | 'adminWrong' | 'failed';

export interface State {
  checkedAt: number;
  problem?: Problem;
  /** The dashboard's token, as the dashboard reported it. */
  dashboard?: TokenStatus;
  /** The newest token on formula1.com in this browser. */
  browser: TokenStatus;
  /** When this browser last sent the dashboard a token. */
  sentAt?: number;
}

export interface Deps {
  /** The values of the login-session cookies on formula1.com. */
  cookies(): Promise<string[]>;
  fetch: typeof fetch;
  now(): number;
}

/** How long before the dashboard's token runs out the extension asks to sign in again. */
export const RENEW_BEFORE = 24 * 3600_000;

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** The origin of an address as typed: `localhost:3000` is http://localhost:3000. */
export function dashboardOrigin(input: string | undefined): string | undefined {
  const text = input?.trim();
  if (!text) return undefined;
  try {
    const url = new URL(/^[a-z][\w+.-]*:\/\//i.test(text) ? text : `http://${text}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export async function sync(settings: Settings, deps: Deps, previous?: State): Promise<State> {
  const now = deps.now();
  const token = newestToken(await deps.cookies(), now);
  const state: State = {
    checkedAt: now,
    browser: tokenStatus(token, undefined, now),
    sentAt: previous?.sentAt,
  };
  const origin = dashboardOrigin(settings.dashboard);
  if (!origin || !settings.admin) return { ...state, problem: 'setup' };

  let status: { token?: TokenStatus; adminEnabled?: boolean };
  try {
    status = await request(deps.fetch, `${origin}/api/status`);
  } catch {
    return { ...state, problem: 'unreachable' };
  }
  const dashboard = status.token ?? { present: false, valid: false };
  if (!status.adminEnabled) return { ...state, dashboard, problem: 'adminOff' };
  if (!token || !state.browser.valid || !outlives(state.browser, dashboard)) return { ...state, dashboard };

  try {
    const saved = await request<TokenStatus>(deps.fetch, `${origin}/api/admin/f1tv-token`, {
      method: 'POST',
      headers: { authorization: `Bearer ${settings.admin}`, 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    return { ...state, dashboard: saved, sentAt: now };
  } catch (err) {
    const problem = err instanceof HttpError && err.status === 401 ? 'adminWrong' : 'failed';
    return { ...state, dashboard, problem };
  }
}

/** Whether the address and admin token work, for the settings before they are saved. */
export async function check(
  origin: string,
  admin: string,
  f: typeof fetch,
): Promise<'ok' | 'unreachable' | 'adminOff' | 'adminWrong'> {
  try {
    await request(f, `${origin}/api/admin/check`, { headers: { authorization: `Bearer ${admin}` } });
    return 'ok';
  } catch (err) {
    if (!(err instanceof HttpError)) return 'unreachable';
    return err.status === 401 ? 'adminWrong' : err.status === 404 ? 'adminOff' : 'unreachable';
  }
}

/** The dashboard's token is gone or runs out within a day, and this browser has no newer one. */
export function renewalDue(state: State, now: number): boolean {
  const d = state.dashboard;
  if (!d || state.problem) return false;
  return !d.valid || (d.expiresAt !== undefined && d.expiresAt - now < RENEW_BEFORE);
}

function outlives(a: TokenStatus, b: TokenStatus): boolean {
  return !b.valid || (a.expiresAt ?? Infinity) > (b.expiresAt ?? Infinity);
}

async function request<T>(f: typeof fetch, url: string, init?: RequestInit): Promise<T> {
  const res = await f(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}
