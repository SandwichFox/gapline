// Minimal ASP.NET Core SignalR client (JSON protocol) for F1's live timing hub.
//
// Written by hand rather than using @microsoft/signalr so we control what F1's endpoint needs:
// AWS load-balancer sticky cookies from negotiate, a bearer token for F1 TV subscribers,
// proxies, and a Server-Sent Events transport for networks that block WebSocket upgrades.

import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import type { LiveTransport } from '../config';
import { httpFetch, HttpError, proxyAgentFor } from '../http';
import type { Logger } from '../log';

export const RECORD_SEPARATOR = '\x1e';

export interface HubRecord {
  type?: number;
  target?: string;
  arguments?: unknown[];
  invocationId?: string;
  result?: unknown;
  error?: string;
  allowReconnect?: boolean;
}

/** Splits a buffer of 0x1e-terminated JSON records; returns the parsed records and the unparsed rest. */
export function parseRecords(buffer: string): { records: HubRecord[]; rest: string } {
  const parts = buffer.split(RECORD_SEPARATOR);
  const rest = parts.pop() ?? '';
  const records: HubRecord[] = [];
  for (const part of parts) {
    if (!part.trim()) continue;
    records.push(JSON.parse(part) as HubRecord);
  }
  return { records, rest };
}

/** Accumulates `data:` lines of a Server-Sent Events stream and yields the hub records in it. */
export class SseRecordReader {
  private line = '';
  private records = '';

  push(chunk: string): HubRecord[] {
    this.line += chunk;
    const lines = this.line.split('\n');
    this.line = lines.pop() ?? '';
    const out: HubRecord[] = [];
    for (const raw of lines) {
      const l = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      if (!l.startsWith('data:')) continue;
      this.records += l.slice(5).replace(/^ /, '');
      const { records, rest } = parseRecords(this.records);
      this.records = rest;
      out.push(...records);
    }
    return out;
  }
}

interface NegotiateResponse {
  connectionToken?: string;
  connectionId?: string;
  availableTransports?: { transport: string }[];
}

export interface SignalRClientOptions {
  url: string;
  transport: LiveTransport;
  token?: () => string | undefined;
  log: Logger;
  /** Close the connection when nothing arrives for this long. */
  idleTimeoutMs?: number;
}

type Transport = {
  kind: 'websocket' | 'sse';
  send(text: string): Promise<void>;
  close(): void;
};

/**
 * Events: `invocation` (target, args), `close` (error?).
 * A client instance is single-use; create a new one to reconnect.
 */
export class SignalRClient extends EventEmitter {
  private transport?: Transport;
  private nextId = 0;
  private pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private handshakeDone?: () => void;
  private pingTimer?: NodeJS.Timeout;
  private idleTimer?: NodeJS.Timeout;
  private closed = false;
  transportKind?: 'websocket' | 'sse';

  constructor(private opts: SignalRClientOptions) {
    super();
  }

  async connect(): Promise<void> {
    const token = this.opts.token?.();
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;

    const res = await httpFetch(`${this.opts.url}/negotiate?negotiateVersion=1`, { method: 'POST', headers });
    if (!res.ok) throw new HttpError(res.status, `${this.opts.url}/negotiate`);
    const cookies = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    if (cookies) headers.cookie = cookies;
    const neg = (await res.json()) as NegotiateResponse;
    const id = neg.connectionToken ?? neg.connectionId;
    if (!id) throw new Error('negotiate returned no connection token');

    const query = new URLSearchParams({ id });
    if (token) query.set('access_token', token);
    const endpoint = `${this.opts.url}?${query}`;
    const offered = new Set((neg.availableTransports ?? []).map((t) => t.transport));

    const handshake = new Promise<void>((resolve) => (this.handshakeDone = resolve));
    const want = this.opts.transport;
    if (want !== 'sse' && offered.has('WebSockets')) {
      try {
        this.transport = await this.openWebSocket(endpoint.replace(/^http/, 'ws'), headers);
      } catch (err) {
        if (want === 'websocket') throw err;
        this.opts.log.warn({ err: String(err) }, 'websocket transport failed, falling back to SSE');
        // The connection token is bound to the first transport attempt, so negotiate again.
        this.opts = { ...this.opts, transport: 'sse' };
        return this.connect();
      }
    } else {
      this.transport = await this.openSse(endpoint, headers);
    }
    this.transportKind = this.transport.kind;
    await this.transport.send(JSON.stringify({ protocol: 'json', version: 1 }) + RECORD_SEPARATOR);
    await withTimeout(handshake, 15_000, 'handshake timed out');
    this.pingTimer = setInterval(() => void this.sendRecord({ type: 6 }).catch(() => {}), 15_000);
    this.touch();
  }

  invoke(target: string, args: unknown[]): Promise<unknown> {
    const invocationId = String(this.nextId++);
    return new Promise((resolve, reject) => {
      this.pending.set(invocationId, { resolve, reject });
      this.sendRecord({ type: 1, invocationId, target, arguments: args }).catch((err: Error) => {
        this.pending.delete(invocationId);
        reject(err);
      });
    });
  }

  close(err?: Error): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.idleTimer);
    this.transport?.close();
    for (const p of this.pending.values()) p.reject(err ?? new Error('connection closed'));
    this.pending.clear();
    this.emit('close', err);
  }

  private sendRecord(record: HubRecord): Promise<void> {
    if (!this.transport || this.closed) return Promise.reject(new Error('not connected'));
    return this.transport.send(JSON.stringify(record) + RECORD_SEPARATOR);
  }

  private touch(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(
      () => this.close(new Error('connection idle')),
      this.opts.idleTimeoutMs ?? 45_000,
    );
  }

  private onRecord(record: HubRecord): void {
    this.touch();
    if (this.handshakeDone && record.type === undefined) {
      if (record.error) {
        this.close(new Error(`handshake failed: ${record.error}`));
        return;
      }
      this.handshakeDone();
      this.handshakeDone = undefined;
      return;
    }
    switch (record.type) {
      case 1:
        this.emit('invocation', record.target, record.arguments ?? []);
        break;
      case 3: {
        const p = this.pending.get(record.invocationId ?? '');
        if (!p) break;
        this.pending.delete(record.invocationId!);
        if (record.error) p.reject(new Error(record.error));
        else p.resolve(record.result);
        break;
      }
      case 7:
        this.close(new Error(record.error ? `server closed: ${record.error}` : 'server closed'));
        break;
    }
  }

  private onData(text: string, buffer: { rest: string }): void {
    try {
      const { records, rest } = parseRecords(buffer.rest + text);
      buffer.rest = rest;
      for (const r of records) this.onRecord(r);
    } catch (err) {
      this.close(err as Error);
    }
  }

  private openWebSocket(url: string, headers: Record<string, string>): Promise<Transport> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, {
        headers,
        perMessageDeflate: true,
        handshakeTimeout: 15_000,
        agent: proxyAgentFor(url),
      });
      const buffer = { rest: '' };
      ws.once('error', reject);
      ws.once('open', () => {
        ws.off('error', reject);
        ws.on('error', (err) => this.close(err));
        ws.on('close', (code) => this.close(new Error(`websocket closed (${code})`)));
        resolve({
          kind: 'websocket',
          send: (text) => new Promise<void>((res, rej) => ws.send(text, (err) => (err ? rej(err) : res()))),
          close: () => ws.close(),
        });
      });
      ws.on('message', (data) => this.onData(data.toString(), buffer));
    });
  }

  private async openSse(url: string, headers: Record<string, string>): Promise<Transport> {
    const controller = new AbortController();
    const res = await httpFetch(url, {
      headers: { ...headers, accept: 'text/event-stream' },
      signal: controller.signal,
    });
    if (!res.ok || !res.body) throw new HttpError(res.status, url);
    const reader = new SseRecordReader();
    const decoder = new TextDecoder();
    void (async () => {
      try {
        for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
          for (const record of reader.push(decoder.decode(chunk, { stream: true }))) this.onRecord(record);
        }
        this.close(new Error('event stream ended'));
      } catch (err) {
        this.close(err as Error);
      }
    })();
    return {
      kind: 'sse',
      send: async (text) => {
        const r = await httpFetch(url, {
          method: 'POST',
          headers: { ...headers, 'content-type': 'text/plain;charset=UTF-8' },
          body: text,
        });
        await r.arrayBuffer();
        if (!r.ok) throw new HttpError(r.status, url);
      },
      close: () => controller.abort(),
    };
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e as Error);
      },
    );
  });
}
