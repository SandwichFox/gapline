// Signs in to F1 TV with F1TV_EMAIL and F1TV_PASSWORD and keeps the token fresh: F1 only issues a
// new token when you sign in, so the server does that itself before the token runs out. F1's bot
// protection often turns such sign-ins away; the browser extension's sign-in is the fallback then.

import type { FastifyBaseLogger } from 'fastify';
import { extractToken, tokenStatus, type AutoSignInStatus } from '@gapline/core';
import type { TokenStore } from './f1tv-token';

/** F1's sign-in for apps, with the key its own web app sends. */
export const F1_SIGN_IN = 'https://api.formula1.com/v2/account/subscriber/authenticate/by-password';
const F1_API_KEY = 'fCUCjWrKPu9ylJwRAv8BpGLEgiAuThx7';

/** Signs in this long before the token runs out (the dashboard warns two days ahead). */
export const SIGN_IN_BEFORE = 2 * 24 * 3600_000;
/** How often the server looks at the token's time left. */
const CHECK_EVERY = 15 * 60_000;
/** After F1 turned a sign-in away, the next try waits this long; after one that worked, an hour. */
const RETRY_AFTER = 6 * 3600_000;
const AGAIN_AFTER = 3600_000;

/** rejected: F1 says the email or password is wrong; blocked: F1's bot protection said no. */
export type SignInProblem = Exclude<NonNullable<AutoSignInStatus['last']>, 'ok'>;
export type { AutoSignInStatus };

export type SignInResult =
  { ok: true; token: string } | { ok: false; problem: SignInProblem; status?: number };

export async function signIn(
  email: string,
  password: string,
  f: typeof fetch = fetch,
): Promise<SignInResult> {
  let res: Response;
  try {
    res = await f(F1_SIGN_IN, {
      method: 'POST',
      headers: {
        apiKey: F1_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': 'Gapline',
      },
      body: JSON.stringify({ Login: email, Password: password }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, problem: 'failed' };
  }
  const body = (await res.json().catch(() => undefined)) as
    { data?: { subscriptionToken?: string }; subscriptionToken?: string } | undefined;
  const token = extractToken(body?.data?.subscriptionToken ?? body?.subscriptionToken ?? '');
  if (res.ok && token) return { ok: true, token };
  const problem =
    res.status === 400 || res.status === 401
      ? 'rejected'
      : res.status === 403 || res.status === 429
        ? 'blocked'
        : 'failed';
  return { ok: false, problem, status: res.status };
}

interface Options {
  fetch?: typeof fetch;
  now?: () => number;
}

export class AutoSignIn {
  private timer?: NodeJS.Timeout;
  private running?: Promise<AutoSignInStatus>;
  private lastAt?: number;
  private last?: AutoSignInStatus['last'];
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  constructor(
    private readonly tokens: Pick<TokenStore, 'status' | 'set'>,
    private readonly credentials: { email?: string; password?: string },
    /** Called with each new token, after it is saved. */
    private readonly onToken: () => void,
    private readonly log: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>,
    opts: Options = {},
  ) {
    this.fetch = opts.fetch ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  get enabled(): boolean {
    return Boolean(this.credentials.email && this.credentials.password);
  }

  start(): void {
    if (!this.enabled) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), CHECK_EVERY);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /** When the next sign-in is due: the token runs out within two days, waiting out a failed try. */
  nextAt(): number | undefined {
    if (!this.enabled || this.last === 'rejected') return undefined;
    const s = this.tokens.status();
    const due = s.valid && s.expiresAt !== undefined ? s.expiresAt - SIGN_IN_BEFORE : s.valid ? undefined : 0;
    if (due === undefined) return undefined;
    const retry =
      this.lastAt === undefined ? 0 : this.lastAt + (this.last === 'ok' ? AGAIN_AFTER : RETRY_AFTER);
    return Math.max(due, retry);
  }

  status(): AutoSignInStatus {
    return {
      enabled: this.enabled,
      running: Boolean(this.running),
      lastAt: this.lastAt,
      last: this.last,
      nextAt: this.nextAt(),
    };
  }

  /** Signs in when it is due. */
  async tick(): Promise<void> {
    const next = this.nextAt();
    if (next !== undefined && next <= this.now()) await this.signInNow();
  }

  /** Signs in now (one sign-in at a time), as when the admin asks for it. */
  signInNow(): Promise<AutoSignInStatus> {
    if (!this.enabled) return Promise.resolve(this.status());
    this.running ??= this.attempt().finally(() => (this.running = undefined));
    return this.running;
  }

  private async attempt(): Promise<AutoSignInStatus> {
    const result = await signIn(this.credentials.email!, this.credentials.password!, this.fetch);
    this.lastAt = this.now();
    if (result.ok) {
      const before = this.tokens.status().expiresAt ?? -Infinity;
      const after = tokenStatus(result.token).expiresAt ?? Infinity;
      if (after >= before) {
        await this.tokens.set(result.token);
        this.onToken();
      }
      this.last = 'ok';
      this.log.info({ expiresAt: after }, 'signed in to F1 TV for a new token');
    } else {
      this.last = result.problem;
      const message = {
        rejected:
          'F1 rejected the F1TV_EMAIL/F1TV_PASSWORD sign-in; check them (no more tries until restart)',
        blocked: "F1's bot protection turned the sign-in away; the browser extension can sign in instead",
        failed: 'signing in to F1 TV failed',
      }[result.problem];
      (result.problem === 'rejected' ? this.log.error : this.log.warn).call(
        this.log,
        { status: result.status },
        message,
      );
    }
    return { ...this.status(), running: false };
  }
}
