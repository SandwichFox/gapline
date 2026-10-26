// Outbound HTTP. Uses undici directly so an HTTPS_PROXY from the environment is honoured.

import type { Agent as NodeAgent } from 'node:http';
import { HttpsProxyAgent } from 'https-proxy-agent';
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

/**
 * Whether NO_PROXY exempts a URL: a comma or space separated list of hosts, matched exactly or as
 * a domain suffix (`example.com`, `.example.com`, `*.example.com`), optionally with `:port`;
 * `*` exempts everything.
 */
export function bypassesProxy(url: URL, noProxy: string): boolean {
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const port = url.port || (url.protocol === 'https:' || url.protocol === 'wss:' ? '443' : '80');
  for (const raw of noProxy.split(/[\s,]+/)) {
    const entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (entry === '*') return true;
    // A port follows `[ipv6]` or a name with a single colon; bare IPv6 addresses have several.
    const m = /^\[(.+)\](?::(\d+))?$/.exec(entry) ?? /^([^:]+):(\d+)$/.exec(entry) ?? [entry, entry];
    if (m[2] && m[2] !== port) continue;
    const name = m[1]!.replace(/^\*?\./, '');
    if (host === name || host.endsWith(`.${name}`)) return true;
  }
  return false;
}

/** The proxy for a URL from HTTPS_PROXY/HTTP_PROXY and NO_PROXY, as `dispatcher` uses them. */
export function proxyUrlFor(url: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const u = new URL(url);
  const secure = u.protocol === 'https:' || u.protocol === 'wss:';
  const httpProxy = env.HTTP_PROXY || env.http_proxy;
  const proxy = secure ? env.HTTPS_PROXY || env.https_proxy || httpProxy : httpProxy;
  if (!proxy || bypassesProxy(u, env.NO_PROXY ?? env.no_proxy ?? '')) return undefined;
  return proxy;
}

/**
 * An agent for libraries that take Node agents rather than an undici dispatcher (the WebSocket
 * client). Undefined means connect directly.
 */
export function proxyAgentFor(url: string, env: NodeJS.ProcessEnv = process.env): NodeAgent | undefined {
  const proxy = proxyUrlFor(url, env);
  return proxy ? new HttpsProxyAgent(proxy) : undefined;
}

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
