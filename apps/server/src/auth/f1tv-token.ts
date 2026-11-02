// The server's F1 TV token (parsing lives in core). The token is only ever sent to F1, never back
// to browsers.

import fs from 'node:fs/promises';
import path from 'node:path';
import { extractToken, tokenStatus, type TokenStatus } from '@gapline/core';

export { extractToken, tokenStatus, type TokenStatus };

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

  /** Loads a token saved through the admin API; it wins over F1TV_TOKEN once it outlives it. */
  async load(): Promise<void> {
    let stored: string | undefined;
    try {
      stored = extractToken(await fs.readFile(this.file, 'utf8'));
    } catch {
      // no stored token
    }
    if (!stored) return;
    const expiry = (t: string | undefined) => (t ? (tokenStatus(t).expiresAt ?? Infinity) : -Infinity);
    if (expiry(stored) > expiry(this.token)) {
      this.token = stored;
      this.source = 'admin';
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
