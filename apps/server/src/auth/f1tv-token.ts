// F1 TV subscription token. Users copy it from the `login-session` cookie on formula1.com; the
// cookie value is URL-encoded JSON with `data.subscriptionToken`, which is a JWT. The token is
// only ever sent to F1, never back to browsers.

import fs from 'node:fs/promises';
import path from 'node:path';

export interface TokenStatus {
  present: boolean;
  valid: boolean;
  expiresAt?: number;
  product?: string;
  subscriptionStatus?: string;
  source?: 'env' | 'admin';
  error?: string;
}

interface JwtPayload {
  exp?: number;
  SubscriptionStatus?: string;
  SubscribedProduct?: string;
  subscribedProduct?: string;
}

/** Accepts a raw JWT, the `login-session` cookie value (encoded or not), or its JSON. */
export function extractToken(input: string): string | undefined {
  let value = input.trim().replace(/^login-session=/, '');
  if (!value) return undefined;
  if (value.includes('%7B') || value.includes('%22')) {
    try {
      value = decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  if (value.startsWith('{')) {
    try {
      const json = JSON.parse(value) as { data?: { subscriptionToken?: string }; subscriptionToken?: string };
      value = json.data?.subscriptionToken ?? json.subscriptionToken ?? '';
    } catch {
      return undefined;
    }
  }
  return /^[\w-]+\.[\w-]+\.[\w-]*$/.test(value) ? value : undefined;
}

export function decodeJwt(token: string): JwtPayload | undefined {
  const part = token.split('.')[1];
  if (!part) return undefined;
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as JwtPayload;
  } catch {
    return undefined;
  }
}

export function tokenStatus(
  token: string | undefined,
  source?: TokenStatus['source'],
  now = Date.now(),
): TokenStatus {
  if (!token) return { present: false, valid: false };
  const payload = decodeJwt(token);
  if (!payload) return { present: true, valid: false, source, error: 'not a JWT' };
  const expiresAt = payload.exp ? payload.exp * 1000 : undefined;
  return {
    present: true,
    valid: expiresAt === undefined || expiresAt > now,
    expiresAt,
    product: payload.SubscribedProduct ?? payload.subscribedProduct,
    subscriptionStatus: payload.SubscriptionStatus,
    source,
  };
}

/** Holds the token: from F1TV_TOKEN, or set at runtime through the admin API (persisted in DATA_DIR). */
export class TokenStore {
  private token?: string;
  private source?: TokenStatus['source'];
  private readonly file: string;

  constructor(dataDir: string, envToken?: string) {
    this.file = path.join(dataDir, 'f1tv-token');
    const t = envToken ? extractToken(envToken) : undefined;
    if (t) {
      this.token = t;
      this.source = 'env';
    }
  }

  async load(): Promise<void> {
    if (this.token) return;
    try {
      const t = extractToken(await fs.readFile(this.file, 'utf8'));
      if (t) {
        this.token = t;
        this.source = 'admin';
      }
    } catch {
      // no stored token
    }
  }

  get(): string | undefined {
    if (!this.token) return undefined;
    return tokenStatus(this.token).valid ? this.token : undefined;
  }

  status(): TokenStatus {
    return tokenStatus(this.token, this.source);
  }

  async set(input: string): Promise<TokenStatus> {
    const t = extractToken(input);
    if (!t) return { present: false, valid: false, error: 'could not find a token in the input' };
    this.token = t;
    this.source = 'admin';
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, t, { mode: 0o600 });
    return this.status();
  }

  async clear(): Promise<void> {
    this.token = undefined;
    this.source = undefined;
    await fs.rm(this.file, { force: true });
  }
}
