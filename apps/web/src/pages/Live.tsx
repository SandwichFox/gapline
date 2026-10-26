import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Timer } from 'lucide-react';
import { Dashboard } from '../components/Dashboard';
import { openBroadcastSync } from '../components/GlobalShortcuts';
import { connection } from '../lib/connection';
import { useSettings } from '../lib/settings';
import { useShareParams } from '../lib/share';
import { useSession } from '../lib/store';

export function Live() {
  const { t } = useTranslation();
  const liveDelayMs = useSettings((s) => s.liveDelayMs);
  const liveStatus = useSession((s) => s.liveStatus);
  const error = useSession((s) => s.error);
  const session = useSession((s) => s.session);
  const archived = useSession((s) => s.state.topics.SessionInfo?.ArchiveStatus?.Status === 'Complete');
  useShareParams();

  useEffect(() => {
    connection.open({ type: 'join-live', delayMs: useSettings.getState().liveDelayMs });
  }, []);

  // The join already carries the delay; only later changes are sent.
  const sentDelay = useRef(liveDelayMs);
  useEffect(() => {
    if (sentDelay.current === liveDelayMs) return;
    sentDelay.current = liveDelayMs;
    connection.send({ type: 'delay', delayMs: liveDelayMs });
  }, [liveDelayMs]);

  let banner: string | undefined;
  if (error?.code === 'live-disabled') banner = t('live.disabled');
  else if (liveStatus && !liveStatus.connected)
    banner = t('live.connecting', { error: liveStatus.error ?? '' });
  else if (archived && session)
    banner = t('live.noSession', { name: `${session.meetingName} – ${session.sessionName}` });

  return (
    <Dashboard
      headerRight={
        <button
          type="button"
          onClick={openBroadcastSync}
          data-testid="sync-button"
          title={t('sync.title')}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap text-ink-2 hover:bg-surface-2"
        >
          <Timer size={13} />
          {liveDelayMs ? t('header.delay', { s: (liveDelayMs / 1000).toFixed(1) }) : t('sync.button')}
        </button>
      }
      footer={
        banner ? (
          <div
            role="status"
            className="rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm text-ink-2"
          >
            {banner}
          </div>
        ) : null
      }
    />
  );
}
