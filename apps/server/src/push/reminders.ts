// Reminders before sessions start, for the devices that asked for them: the timetable comes from
// Jolpica; every 30 seconds the reminders whose time has come are sent.

import type { ScheduleSession } from '@gapline/core';
import type { Logger } from '../log';
import { reminderText } from './messages';
import type { PushService } from './service';
import type { PushPrefs, StoredSubscription, SubscriptionStore } from './subscriptions';
import type { WebhookService } from './webhook-service';
import type { WebhookStore } from './webhooks';

export interface UpcomingSession extends ScheduleSession {
  /** Stable id, so a session is reminded of once per device. */
  key: string;
  meeting: string;
}

/** Reminders whose time (start − lead) falls in (from, to]. */
export function dueReminders<T extends { prefs: Pick<PushPrefs, 'reminders'> } = StoredSubscription>(
  sessions: readonly UpcomingSession[],
  subs: readonly T[],
  from: number,
  to: number,
): { sub: T; session: UpcomingSession }[] {
  const out: { sub: T; session: UpcomingSession }[] = [];
  for (const sub of subs) {
    const r = sub.prefs.reminders;
    if (!r?.kinds.length) continue;
    for (const session of sessions) {
      if (!r.kinds.includes(session.kind)) continue;
      const at = Date.parse(session.start) - r.leadMin * 60_000;
      if (at > from && at <= to) out.push({ sub, session });
    }
  }
  return out;
}

const TICK_MS = 30_000;
const REFRESH_MS = 3600_000;

export class ReminderScheduler {
  private sessions: UpcomingSession[] = [];
  private loadedAt = 0;
  private last: number;
  private timer?: NodeJS.Timeout;
  private readonly sent = new Set<string>();
  private webhooks?: { store: WebhookStore; service: Pick<WebhookService, 'notify'> };

  constructor(
    private readonly store: SubscriptionStore,
    private readonly push: Pick<PushService, 'notify'>,
    private readonly timetable: () => Promise<UpcomingSession[]>,
    private readonly log: Logger,
    private readonly now: () => number = Date.now,
  ) {
    // A restart shortly after a reminder was due still sends it.
    this.last = now() - 2 * 60_000;
  }

  /** Sends the reminders webhooks asked for too. */
  alsoTo(store: WebhookStore, service: Pick<WebhookService, 'notify'>): void {
    this.webhooks = { store, service };
  }

  start(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    void this.tick();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    const now = this.now();
    if (now - this.loadedAt > REFRESH_MS) {
      try {
        this.sessions = await this.timetable();
        this.loadedAt = now;
      } catch (err) {
        // Keep the last timetable; try again on the next tick.
        this.log.warn({ err: String(err) }, 'could not load the timetable for reminders');
      }
    }
    const from = this.last;
    this.last = now;
    for (const { sub, session } of dueReminders(this.sessions, this.store.list(), from, now)) {
      const id = `${sub.subscription.endpoint}|${session.key}`;
      if (this.sent.has(id)) continue;
      this.sent.add(id);
      const lead = sub.prefs.reminders!.leadMin;
      await this.push.notify(sub.subscription.endpoint, {
        ...reminderText(session.meeting, session.name, lead, sub.prefs.lang),
        tag: `reminder-${session.key}`,
        url: '/',
      });
    }
    if (!this.webhooks) return;
    const { store, service } = this.webhooks;
    for (const { sub: hook, session } of dueReminders(this.sessions, store.list(), from, now)) {
      const id = `webhook|${hook.id}|${session.key}`;
      if (this.sent.has(id)) continue;
      this.sent.add(id);
      await service.notify(hook.id, {
        kind: 'reminder',
        ...reminderText(session.meeting, session.name, hook.prefs.reminders!.leadMin, hook.prefs.lang),
        tag: `reminder-${session.key}`,
        session: `${session.meeting} · ${session.name}`,
      });
    }
  }
}
