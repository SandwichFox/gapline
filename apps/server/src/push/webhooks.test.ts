import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Alert, F1State } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { silentLogger } from '../log';
import { formatRequest, messageColor, type WebhookMessage } from './webhook-formats';
import { httpTransport, WebhookService, type WebhookTransport } from './webhook-service';
import { isPublicAddress, maskTarget, targetProblem, WebhookStore, type WebhookInput } from './webhooks';

const DISCORD = 'https://discord.com/api/webhooks/123456/secret-token';

const input = (over: Partial<WebhookInput> = {}): WebhookInput => ({
  name: 'Friends',
  format: 'discord',
  target: DISCORD,
  prefs: { kinds: ['sc', 'pit', 'chequered'], drivers: [], lang: 'en', delayMs: 0 },
  results: true,
  ...over,
});

describe('webhook targets', () => {
  it('knows public addresses from local ones', () => {
    expect(isPublicAddress('1.1.1.1')).toBe(true);
    expect(isPublicAddress('2606:4700::1111')).toBe(true);
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.0.10',
      '172.20.0.1',
      '169.254.169.254',
      '::1',
      'fd00::1',
      '::ffff:10.0.0.1',
      '0.0.0.0',
    ])
      expect(isPublicAddress(ip), ip).toBe(false);
    expect(isPublicAddress('example.com')).toBe(false);
  });

  it('checks each format’s target', () => {
    expect(targetProblem('discord', DISCORD, false)).toBeUndefined();
    expect(targetProblem('discord', 'https://evil.example/api/webhooks/1/x', false)).toMatch(/Discord/);
    expect(targetProblem('telegram', '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw', false)).toBeUndefined();
    expect(targetProblem('telegram', 'nope', false)).toMatch(/token/);
    expect(targetProblem('ntfy', 'https://ntfy.sh/gapline-race', false)).toBeUndefined();
    expect(targetProblem('ntfy', 'https://ntfy.sh/', false)).toMatch(/topic/);
    expect(targetProblem('json', 'https://hooks.example.com/f1', false)).toBeUndefined();
  });

  it('keeps local addresses and plain HTTP for the admin', () => {
    for (const url of [
      'http://hooks.example.com/f1',
      'https://localhost/x',
      'https://192.168.1.5/x',
      'https://[::1]/x',
      'https://ha.local/x',
    ])
      expect(targetProblem('json', url, false), url).toBeDefined();
    expect(targetProblem('json', 'http://192.168.1.5:8123/api/webhook/f1', true)).toBeUndefined();
    expect(targetProblem('json', 'ftp://example.com/x', true)).toBeDefined();
    expect(targetProblem('json', 'https://user:pw@example.com/x', true)).toMatch(/password/);
  });

  it('shortens targets for display', () => {
    expect(maskTarget('discord', DISCORD)).toBe('discord.com/api/webhooks/123456/…');
    expect(maskTarget('telegram', '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw')).toBe('123456789:…');
    expect(maskTarget('ntfy', 'https://ntfy.sh/gapline-race')).toBe('https://ntfy.sh/gapl…');
  });
});

describe('WebhookStore', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-webhooks-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('keeps webhooks with a hashed key, and loads them again', async () => {
    const store = new WebhookStore(dir);
    const added = await store.add(input(), { trusted: false, link: 'https://dash.example' });
    expect(added).toBeDefined();
    const { hook, key } = added!;
    expect(store.hasKey(hook.id, key)).toBe(true);
    expect(store.hasKey(hook.id, 'wrong')).toBe(false);
    expect(store.hasKey(hook.id, undefined)).toBe(false);
    const file = await fs.readFile(path.join(dir, 'push', 'webhooks.json'), 'utf8');
    expect(file).not.toContain(key);

    const again = new WebhookStore(dir);
    await again.load();
    expect(again.get(hook.id)).toMatchObject({ name: 'Friends', link: 'https://dash.example' });
    expect(again.view(again.get(hook.id)!)).toMatchObject({ target: 'discord.com/api/webhooks/123456/…' });
    expect(JSON.stringify(again.view(again.get(hook.id)!))).not.toContain('secret-token');

    await again.update(hook.id, { ...input({ name: 'Renamed' }), target: undefined }, false);
    expect(again.get(hook.id)).toMatchObject({ name: 'Renamed', target: DISCORD });
    await again.remove(hook.id);
    expect(again.list()).toEqual([]);
  });
});

describe('webhook formats', () => {
  const msg: WebhookMessage = {
    kind: 'chequered',
    title: 'Chequered flag',
    body: 'Race: 1 VER, 2 NOR, 3 <LEC>.',
    tag: 'session-1',
    session: 'Mexico City Grand Prix · Race',
    cars: [],
    data: { top: '1 VER' },
    color: messageColor('chequered'),
    results: [{ position: 1, tla: 'VER', name: 'Max Verstappen', team: 'Red Bull Racing' }],
    url: 'https://dash.example',
    sentAt: '2026-11-04T12:00:00.000Z',
  };

  it('posts a Discord embed that never pings', () => {
    const req = formatRequest('discord', DISCORD, msg);
    const body = JSON.parse(req.body);
    expect(req.url).toBe(DISCORD);
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0]).toMatchObject({ title: 'Chequered flag', footer: { text: msg.session } });
    expect(body.embeds[0].fields[0].value).toContain('1. VER Max Verstappen (Red Bull Racing)');
  });

  it('escapes HTML for Telegram and posts to the bot API', () => {
    const req = formatRequest('telegram', '1:abc', msg, '-100123');
    const body = JSON.parse(req.body);
    expect(req.url).toBe('https://api.telegram.org/bot1:abc/sendMessage');
    expect(body.chat_id).toBe('-100123');
    expect(body.text).toContain('&lt;LEC&gt;');
    expect(body.parse_mode).toBe('HTML');
  });

  it('publishes to ntfy with the topic in the body', () => {
    const req = formatRequest('ntfy', 'https://ntfy.example/sub/gapline?auth=x', msg);
    expect(req.url).toBe('https://ntfy.example/sub?auth=x');
    expect(JSON.parse(req.body)).toMatchObject({
      topic: 'gapline',
      title: 'Chequered flag',
      tags: ['checkered_flag'],
    });
  });

  it('sends Slack blocks and plain JSON', () => {
    expect(JSON.parse(formatRequest('slack', 'https://hooks.slack.com/x', msg).body).text).toBe(
      'Chequered flag: Race: 1 VER, 2 NOR, 3 <LEC>.',
    );
    expect(JSON.parse(formatRequest('json', 'https://hooks.example/x', msg).body)).toEqual(msg);
  });

  it('colours by flag, or by team', () => {
    expect(messageColor('red')).toBe(0xe10600);
    expect(messageColor('pit', '3671C6')).toBe(0x3671c6);
    expect(messageColor('pit', 'bogus')).toBe(0xe10600);
  });
});

describe('WebhookService', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-webhooks-'));
    vi.useFakeTimers();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await fs.rm(dir, { recursive: true, force: true });
  });

  const state = {
    topics: {
      SessionInfo: { Meeting: { Name: 'Mexico City Grand Prix' }, Name: 'Race', Type: 'Race' },
      DriverList: {
        '1': {
          Tla: 'VER',
          FullName: 'Max Verstappen',
          TeamName: 'Red Bull Racing',
          TeamColour: '3671C6',
          Line: 1,
        },
        '4': { Tla: 'NOR', FullName: 'Lando Norris', TeamName: 'McLaren', TeamColour: 'FF8000', Line: 2 },
      },
    },
    derived: {},
  } as unknown as F1State;

  it('posts the alerts each webhook asked for, after its delay, and records the outcome', async () => {
    const store = new WebhookStore(dir);
    const all = (await store.add(input({ format: 'json', target: 'https://a.example/x' }), {
      trusted: false,
    }))!.hook;
    const nor = (await store.add(
      input({
        format: 'json',
        target: 'https://b.example/x',
        prefs: { kinds: ['pit'], drivers: ['NOR'], lang: 'de', delayMs: 30_000 },
      }),
      { trusted: true },
    ))!.hook;
    const sent: { url: string; body: WebhookMessage; guard: boolean; at: number }[] = [];
    const transport: WebhookTransport = async (req, guard) => {
      sent.push({ url: req.url, body: JSON.parse(req.body), guard, at: Date.now() });
      return req.url.includes('b.example') ? { ok: false, message: 'HTTP 500' } : { ok: true };
    };
    const service = new WebhookService(store, silentLogger, transport);
    const pit = (num: string, tla: string): Alert => ({
      kind: 'pit',
      t: 0,
      cars: [num],
      tag: `pit-${num}`,
      data: { tla, lap: 12 },
    });

    service.dispatch(pit('1', 'VER'), state);
    service.dispatch(pit('4', 'NOR'), state);
    service.dispatch({ kind: 'red', t: 0, cars: [], tag: 'track', data: {} }, state);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent.map((s) => `${s.url} ${s.body.title}`)).toEqual([
      'https://a.example/x VER pits',
      'https://a.example/x NOR pits',
    ]);
    expect(sent[0]!.body).toMatchObject({
      session: 'Mexico City Grand Prix · Race',
      cars: ['VER'],
      color: 0x3671c6,
    });
    expect(sent[0]!.guard).toBe(true);
    expect(store.view(all).lastOk).toBeDefined();

    await vi.advanceTimersByTimeAsync(30_000);
    expect(sent[2]).toMatchObject({ url: 'https://b.example/x', guard: false });
    expect(sent[2]!.body.title).toBe('NOR an der Box');
    expect(store.view(nor).lastError?.message).toBe('HTTP 500');
  });

  it('adds the top ten at the chequered flag when asked to', async () => {
    const store = new WebhookStore(dir);
    await store.add(input({ format: 'json', target: 'https://a.example/x' }), { trusted: false });
    await store.add(input({ format: 'json', target: 'https://b.example/x', results: false }), {
      trusted: false,
    });
    const bodies: WebhookMessage[] = [];
    const service = new WebhookService(store, silentLogger, async (req) => {
      bodies.push(JSON.parse(req.body));
      return { ok: true };
    });
    const rows = {
      ...state,
      topics: {
        ...state.topics,
        TimingData: {
          Lines: { '1': { Position: '1', Line: 1 }, '4': { Position: '2', Line: 2, GapToLeader: '+3.2' } },
        },
      },
    } as unknown as F1State;
    service.dispatch(
      { kind: 'chequered', t: 0, cars: [], tag: 's', data: { session: 'Race', top: '1 VER, 2 NOR' } },
      rows,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(bodies[0]!.results?.map((r) => `${r.position} ${r.tla} ${r.time ?? ''}`)).toEqual([
      '1 VER ',
      '2 NOR +3.2',
    ]);
    expect(bodies[1]!.results).toBeUndefined();
  });

  it('keeps to ten messages a minute per webhook', async () => {
    const store = new WebhookStore(dir);
    const { hook } = (await store.add(input(), { trusted: false }))!;
    let n = 0;
    const service = new WebhookService(store, silentLogger, async () => {
      n++;
      return { ok: true };
    });
    for (let i = 0; i < 12; i++) await service.test(hook.id);
    expect(n).toBe(10);
    expect((await service.test(hook.id)).ok).toBe(false);
  });
});

describe('httpTransport', () => {
  let server: http.Server;
  let url: string;
  let hits: { body: string; at: number }[];
  let answers: number[];
  beforeEach(async () => {
    hits = [];
    answers = [];
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        hits.push({ body, at: Date.now() });
        const status = answers.shift() ?? 204;
        if (status === 429) res.writeHead(429, { 'retry-after': '0.05', 'content-type': 'application/json' });
        else res.writeHead(status);
        res.end(status === 429 ? '{"retry_after":0.05}' : '');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });
  afterEach(() => new Promise((r) => server.close(r)));

  it('posts to a local address only without the guard', async () => {
    const req = { url, headers: { 'content-type': 'application/json' }, body: '{"a":1}' };
    expect(await httpTransport(req, true)).toMatchObject({ ok: false });
    expect(hits).toHaveLength(0);
    expect(await httpTransport(req, false)).toEqual({ ok: true });
    expect(hits[0]!.body).toBe('{"a":1}');
  });

  it('retries once after a 429', async () => {
    answers = [429, 204];
    expect(await httpTransport({ url, headers: {}, body: 'x' }, false)).toEqual({ ok: true });
    expect(hits).toHaveLength(2);
    answers = [500];
    expect(await httpTransport({ url, headers: {}, body: 'x' }, false)).toEqual({
      ok: false,
      message: 'HTTP 500',
    });
  });
});
