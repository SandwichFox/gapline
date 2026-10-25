// Outbound HTTP. Uses undici directly so an HTTPS_PROXY from the environment is honoured.

import {
  Agent,
  EnvHttpProxyAgent,
  fetch,
  Headers,
  type Dispatcher,
  type RequestInit,
  type Response,
} from 'undici';

const hasProxy = Boolean(
  process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy,
);

export const dispatcher: Dispatcher = hasProxy ? new EnvHttpProxyAgent() : new Agent();

export const USER_AGENT = 'f1-dash/0.1 (+https://github.com/sandwichfox/f1-dash)';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    readonly body?: string,
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

export function httpFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('user-agent')) headers.set('user-agent', USER_AGENT);
  return fetch(url, { ...init, headers, dispatcher });
}

export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await httpFetch(url, init);
  if (!res.ok) throw new HttpError(res.status, url, await res.text().catch(() => undefined));
  return (await res.json()) as T;
}
