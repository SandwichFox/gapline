import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDemo } from '../cli/generate-demo';
import type { LiveSource } from '../live/live-service';
import { silentLogger } from '../log';
import { Timeline } from '../timeline/timeline';
import type { Alert } from '@gapline/core';
import { alertText } from './messages';
import { PushService, type PushPayload, type PushSender } from './service';
import webpush from 'web-push';
import { loadVapidKeys, SubscriptionStore, type PushPrefs } from './subscriptions';

const sub = (name: string) => ({
  endpoint: `https://push.example/${name}`,
  keys: { p256dh: 'BOr2xKZ7w7-key', auth: 'auth-secret' },
});

describe('PushService', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-push-'));
    vi.useFakeTimers();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('sends the alerts each device asked for, after its broadcast delay', async () => {
    const store = new SubscriptionStore(dir);
    const all: PushPrefs = {
      kinds: ['start', 'sc', 'green', 'chequered', 'penalty', 'pit'],
      drivers: [],
      lang: 'en',
      delayMs: 0,
    };
    await store.upsert(sub('all'), all);
    await store.upsert(sub('bre'), {
      kinds: ['penalty', 'pit', 'sc'],
      drivers: ['BRE'],
      lang: 'de',
      delayMs: 30_000,
    });
    await store.upsert(sub('gone'), { ...all, kinds: ['start'] });

    const sent: { endpoint: string; payload: PushPayload; at: number }[] = [];
    const sender: PushSender = {
      send: async (s, payload) => {
        sent.push({ endpoint: s.endpoint, payload, at: Date.now() });
        return s.endpoint.endsWith('/gone') ? 'gone' : 'ok';
      },
    };
    const service = new PushService(store, sender, silentLogger);
    const tl = new Timeline();
    const live = Object.assign(new EventEmitter(), { timeline: tl }) as unknown as LiveSource;
    service.attach(live);

    // Play the demo race into the live timeline in real time, checking as the feed arrives.
    const events = generateDemo().events;
    vi.setSystemTime(events[0]!.t);
    for (const ev of events) {
      if (ev.t > Date.now()) await vi.advanceTimersByTimeAsync(ev.t - Date.now());
      tl.append(ev);
      if (!ev.topic.startsWith('Telemetry')) service.check();
    }
    await vi.advanceTimersByTimeAsync(0);
    const toAll = sent.filter((s) => s.endpoint.endsWith('/all')).map((s) => s.payload);
    expect(toAll.map((p) => p.title)).toEqual(
      expect.arrayContaining([
        'Race started',
        'Safety car',
        'Green flag',
        'Penalty for BRE',
        'Chequered flag',
        'RIV pits',
      ]),
    );
    expect(toAll.filter((p) => p.title.endsWith(' pits'))).toHaveLength(10);
    expect(toAll.find((p) => p.title === 'Penalty for BRE')!.body).toBe('5 s – CAUSING A COLLISION');
    // The device that is gone was removed after its first notification.
    expect(sent.filter((s) => s.endpoint.endsWith('/gone'))).toHaveLength(1);
    expect(store.get(sub('gone').endpoint)).toBeUndefined();

    // The BRE device waits 30 s and only hears about BRE, plus the safety car.
    await vi.advanceTimersByTimeAsync(30_000);
    const toBre = sent.filter((s) => s.endpoint.endsWith('/bre')).map((s) => s.payload.title);
    expect(toBre.sort()).toEqual(['BRE an der Box', 'Safety-Car', 'Strafe für BRE']);
    const at = (endpoint: string, title: string) =>
      sent.find((s) => s.endpoint.endsWith(endpoint) && s.payload.title === title)!.at;
    expect(at('/bre', 'Strafe für BRE') - at('/all', 'Penalty for BRE')).toBe(30_000);
    service.stop();
  });

  it('keeps subscriptions across restarts and limits their number', async () => {
    const store = new SubscriptionStore(dir);
    const prefs: PushPrefs = { kinds: ['sc'], drivers: [], lang: 'en', delayMs: 0 };
    expect(await store.upsert(sub('a'), prefs)).toBe(true);
    expect(await store.upsert(sub('a'), { ...prefs, lang: 'de' })).toBe(true);
    const reloaded = new SubscriptionStore(dir);
    await reloaded.load();
    expect(reloaded.list()).toHaveLength(1);
    expect(reloaded.get(sub('a').endpoint)!.prefs.lang).toBe('de');
    for (let i = 0; i < 99; i++) await reloaded.upsert(sub(`n${i}`), prefs);
    expect(await reloaded.upsert(sub('full'), prefs)).toBe(false);
    const stat = await fs.stat(path.join(dir, 'push', 'subscriptions.json'));
    expect(stat.mode & 0o777).toBe(0o600);
  });

  it('signs and encrypts push requests with the stored VAPID keys', async () => {
    const keys = await loadVapidKeys(dir);
    expect(await loadVapidKeys(dir)).toEqual(keys);
    // A device key pair as a browser would create it.
    const device = crypto.createECDH('prime256v1');
    device.generateKeys();
    const request = webpush.generateRequestDetails(
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-token',
        keys: {
          p256dh: device.getPublicKey().toString('base64url'),
          auth: crypto.randomBytes(16).toString('base64url'),
        },
      },
      JSON.stringify({ title: 'Safety car', body: 'Safety car deployed.', tag: 't', url: '/' }),
      {
        vapidDetails: { subject: 'https://github.com/sandwichfox/gapline', ...keys },
        TTL: 300,
        urgency: 'high',
      },
    );
    expect(request.headers.Authorization).toMatch(
      new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${keys.publicKey}$`),
    );
    expect(request.headers).toMatchObject({ 'Content-Encoding': 'aes128gcm', TTL: 300, Urgency: 'high' });
    expect((request.body as Buffer).length).toBeGreaterThan(100);
  });
});

describe('notification texts', () => {
  it('are German for German devices, race control wording included', () => {
    const alert = (kind: Alert['kind'], data: Alert['data']): Alert => ({
      kind,
      t: 0,
      cars: [],
      tag: 't',
      data,
    });
    expect(
      alertText(alert('penalty', { tla: 'RUS', penalty: '5 s', reason: 'CAUSING A COLLISION' }), 'de'),
    ).toEqual({
      title: 'Strafe für RUS',
      body: '5 s – Verursachen einer Kollision',
    });
    expect(alertText(alert('penalty', { tla: 'NOR', penalty: 'driveThrough', reason: '' }), 'en').body).toBe(
      'Drive-through penalty',
    );
    expect(
      alertText(
        alert('investigation', {
          cars: 'BEA, GAS',
          message:
            'TURN 13 INCIDENT INVOLVING CARS 87 (BEA) AND 10 (GAS) UNDER INVESTIGATION - CAUSING A COLLISION',
        }),
        'de',
      ).body,
    ).toBe(
      'Vorfall in Kurve 13 mit Autos 87 (BEA) und 10 (GAS) wird untersucht – Verursachen einer Kollision',
    );
  });
});
