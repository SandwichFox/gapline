import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Dashboard } from '../components/Dashboard';
import { connection } from '../lib/connection';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';

export function Live() {
  const { t } = useTranslation();
  const liveDelayMs = useSettings((s) => s.liveDelayMs);
  const liveStatus = useSession((s) => s.liveStatus);
  const error = useSession((s) => s.error);
  const session = useSession((s) => s.session);
  const archived = useSession((s) => s.state.topics.SessionInfo?.ArchiveStatus?.Status === 'Complete');

  useEffect(() => {
    connection.open({ type: 'join-live', delayMs: useSettings.getState().liveDelayMs });
  }, []);

  useEffect(() => {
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
