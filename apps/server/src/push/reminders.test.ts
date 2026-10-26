import { describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { dueReminders, ReminderScheduler, type UpcomingSession } from './reminders';
import type { PushPayload } from './service';
import type { PushPrefs, StoredSubscription, SubscriptionStore } from './subscriptions';

const T = Date.UTC(2026, 9, 30, 18, 30);
const session = (name: string, kind: UpcomingSession['kind'], start: number): UpcomingSession => ({
  name,
  kind,
  start: new Date(start).toISOString(),
  key: `2026-19-${name}`,
  meeting: 'Mexico City Grand Prix',
});
const sessions = [
  session('Practice 1', 'practice', T),
  session('Qualifying', 'qualifying', T + 26 * 3600_000),
];
const sub = (
  name: string,
  reminders: PushPrefs['reminders'],
  lang: 'en' | 'de' = 'en',
): StoredSubscription => ({
  subscription: { endpoint: `https://push.example/${name}`, keys: { p256dh: 'k', auth: 'a' } },
  prefs: { kinds: [], drivers: [], lang, delayMs: 0, reminders },
  createdAt: 0,
});

describe('dueReminders', () => {
  const subs = [
    sub('practice', { kinds: ['practice'], leadMin: 15 }),
    sub('all', { kinds: ['practice', 'qualifying'], leadMin: 60 }),
    sub('none', undefined),
  ];
  it('finds the reminders whose time falls in the window', () => {
    const due = (from: number, to: number) =>
      dueReminders(sessions, subs, from, to).map(
        (d) => `${d.sub.subscription.endpoint.split('/').pop()} ${d.session.name}`,
      );
    expect(due(T - 16 * 60_000, T - 15 * 60_000)).toEqual(['practice Practice 1']);
    expect(due(T - 61 * 60_000, T - 59 * 60_000)).toEqual(['all Practice 1']);
    expect(due(T - 15 * 60_000, T - 14 * 60_000)).toEqual([]);
    expect(due(T + 25 * 3600_000 - 60_000, T + 25 * 3600_000)).toEqual(['all Qualifying']);
  });
});

describe('ReminderScheduler', () => {
  it('reminds each device once, in its language, and keeps the timetable when a reload fails', async () => {
    const subs = [sub('de', { kinds: ['practice'], leadMin: 15 }, 'de')];
    const store = { list: () => subs } as unknown as SubscriptionStore;
    const sent: { endpoint: string; payload: PushPayload }[] = [];
    let now = T - 30 * 60_000;
    let loads = 0;
    const scheduler = new ReminderScheduler(
      store,
      { notify: async (endpoint, payload) => void sent.push({ endpoint, payload }) },
      async () => {
        if (loads++ > 0) throw new Error('offline');
        return sessions;
      },
      silentLogger,
      () => now,
    );
    await scheduler.tick();
    expect(sent).toEqual([]);
    now = T - 15 * 60_000 + 10_000;
    await scheduler.tick();
    now += 2 * 3600_000; // past the refresh interval: the reload fails
    await scheduler.tick();
    expect(sent).toEqual([
      {
        endpoint: 'https://push.example/de',
        payload: {
          title: '1. Training in 15 Min.',
          body: 'Mexico City Grand Prix: 1. Training beginnt in 15 Minuten.',
          tag: 'reminder-2026-19-Practice 1',
          url: '/',
        },
      },
    ]);
  });

  it('still sends a reminder that was due just before a restart', async () => {
    const subs = [sub('en', { kinds: ['practice'], leadMin: 15 })];
    const sent: string[] = [];
    const scheduler = new ReminderScheduler(
      { list: () => subs } as unknown as SubscriptionStore,
      { notify: async (_e, p) => void sent.push(p.title) },
      async () => sessions,
      silentLogger,
      () => T - 14 * 60_000,
    );
    await scheduler.tick();
    expect(sent).toEqual(['Practice 1 in 15 min']);
  });
});
