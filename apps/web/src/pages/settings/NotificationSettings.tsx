import { SCHEDULE_KINDS, type AlertKind } from '@gapline/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  disablePush,
  enablePush,
  needsHomeScreen,
  PushPermissionError,
  pushSupported,
  sendTest,
} from '../../lib/push';
import { useSettings } from '../../lib/settings';
import { Button, CheckChips, Row, Rows, SwitchRow } from './controls';

const KIND_GROUPS: { title: string; kinds: AlertKind[] }[] = [
  { title: 'push.group.session', kinds: ['start', 'red', 'sc', 'vsc', 'green', 'rain', 'chequered'] },
  { title: 'push.group.stewards', kinds: ['penalty', 'investigation'] },
  { title: 'push.group.cars', kinds: ['pit', 'retired', 'undercut'] },
];

/** Push notifications for live sessions on this device, and reminders before sessions start. */
export function NotificationSettings() {
  const { t } = useTranslation();
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const supported = pushSupported();
  const denied = supported && Notification.permission === 'denied';

  const run = async (action: () => Promise<void>, done?: string) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
      if (done) setMessage(done);
    } catch (err) {
      setMessage(
        err instanceof PushPermissionError
          ? t('push.denied')
          : t('push.failed', { error: String((err as Error).message) }),
      );
    } finally {
      setBusy(false);
    }
  };

  if (!supported)
    return (
      <Rows testId="notifications">
        <Row label={t('settings.pushDevice')} hint={t('push.needsHttps')} />
      </Rows>
    );

  return (
    <Rows testId="notifications">
      <Row
        label={t('settings.pushDevice')}
        hint={
          <>
            {s.pushEnabled ? t('push.on') : t('push.off')}
            {needsHomeScreen() ? <span className="block text-s-warning">{t('push.homeScreen')}</span> : null}
            {denied ? <span className="block text-s-warning">{t('push.denied')}</span> : null}
            {message ? (
              <span role="status" className="block text-ink-2" data-testid="push-message">
                {message}
              </span>
            ) : null}
          </>
        }
      >
        <div className="flex gap-2">
          {s.pushEnabled ? (
            <Button disabled={busy} onClick={() => void run(sendTest, t('push.testSent'))}>
              {t('push.test')}
            </Button>
          ) : null}
          <Button
            primary={!s.pushEnabled}
            disabled={busy || denied}
            onClick={() => void run(s.pushEnabled ? disablePush : enablePush)}
            data-testid="push-toggle"
          >
            {s.pushEnabled ? t('push.disable') : t('push.enable')}
          </Button>
        </div>
      </Row>
      <Row
        label={t('settings.pushWhat')}
        hint={t('push.delay', { s: (s.liveDelayMs / 1000).toFixed(1) })}
        wide
      >
        <div className="flex flex-col gap-3">
          {KIND_GROUPS.map((g) => (
            <div key={g.title} className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold tracking-wide text-ink-3 uppercase">{t(g.title)}</div>
              <CheckChips
                options={g.kinds.map((k) => [k, t(`push.kind.${k}`)] as const)}
                checked={s.pushKinds.filter((k) => g.kinds.includes(k))}
                onChange={(on) =>
                  s.set({ pushKinds: [...s.pushKinds.filter((k) => !g.kinds.includes(k)), ...on] })
                }
              />
            </div>
          ))}
        </div>
      </Row>
      <SwitchRow
        label={
          s.favorites.length
            ? t('push.favoritesOnly', { drivers: s.favorites.join(', ') })
            : t('push.favoritesNone')
        }
        checked={s.pushFavoritesOnly}
        onChange={(pushFavoritesOnly) => s.set({ pushFavoritesOnly })}
      />
      <Row label={t('push.reminders')} hint={t('settings.remindersHint')} wide testId="reminders">
        <div className="flex flex-col gap-3">
          <CheckChips
            options={SCHEDULE_KINDS.map((k) => [k, t(`push.sessionKind.${k}`)] as const)}
            checked={s.reminderKinds}
            onChange={(reminderKinds) => s.set({ reminderKinds })}
          />
          <label className="flex items-center gap-2 text-sm text-ink-2">
            {t('push.reminderLead')}
            <select
              value={s.reminderLeadMin}
              onChange={(e) => s.set({ reminderLeadMin: Number(e.target.value) })}
              className="pill-select rounded-full px-3 py-1 text-sm"
            >
              {[5, 10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {t('push.minutes', { n: m })}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Row>
    </Rows>
  );
}
