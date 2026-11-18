import { useQueryClient } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { CatchUp } from '../components/session/CatchUp';
import { SpoilerControl } from '../components/ui/SpoilerControl';
import { progressEntry, resumeTime, useReplayProgress } from '../lib/session/replay-progress';
import { playbackNow } from '../lib/session/store';
import { Dashboard } from '../components/session/Dashboard';
import { KeyMoments } from '../components/session/KeyMoments';
import { ReplayControls, replayActions } from '../components/session/ReplayControls';
import { ReplayGuide } from '../components/session/ReplayGuide';
import { useReplayGuide } from '../lib/session/replay-guide';
import { TopBar } from '../components/ui/TopBar';
import { prepareReplay, replayDownloadUrl, useReplayStatus } from '../lib/data/api';
import { connection } from '../lib/session/connection';
import { isNewDesign } from '../lib/ui/designs';
import { useSettings } from '../lib/ui/settings';
import { useShareParams } from '../lib/ui/share';
import { useSession } from '../lib/session/store';

export function Replay() {
  const { t } = useTranslation();
  // The Broadcast design has What did I miss? among the bar's tools rather than under the player.
  const catchUpInTools = useSettings((s) => isNewDesign(s.design));
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const [requested, setRequested] = useState(false);
  const status = useReplayStatus(id);
  const state = status.data?.state;
  const error = useSession((s) => s.error);
  const markers = useSession((s) => s.markers);
  const appliedLap = useRef(false);
  useShareParams();

  // Download/convert sessions that are not stored yet.
  useEffect(() => {
    if (state === 'missing' && !requested) {
      setRequested(true);
      void prepareReplay(id).then(() => queryClient.invalidateQueries({ queryKey: ['replay', id] }));
    }
  }, [state, requested, id, queryClient]);

  useEffect(() => {
    if (state !== 'ready') return;
    const tParam = resumeTime(params, useReplayProgress.getState().entries[id]);
    appliedLap.current = false;
    const speed = Number(params.get('speed'));
    // A fresh join, also after a full download replaced a partial recording.
    connection.close();
    connection.open({
      type: 'join-replay',
      sessionId: id,
      ...(tParam !== undefined && tParam > 0 ? { t: tParam } : {}),
      ...(speed > 0 ? { speed } : {}),
    });
    // Only on entering the page / becoming ready; URL edits while playing should not reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, id]);

  // ?lap=N needs the lap markers from the server first.
  useEffect(() => {
    const lap = Number(params.get('lap'));
    if (!markers || appliedLap.current || !(lap > 0)) return;
    appliedLap.current = true;
    replayActions.seekToLap(lap);
  }, [markers, params]);

  useEffect(() => {
    const save = () => {
      const s = useSession.getState();
      if (s.mode !== 'replay' || s.session?.id !== id || !s.range || !s.clock.t) return;
      const entry = progressEntry(
        playbackNow(),
        s.range.start,
        s.range.end,
        `${s.session.meetingName} – ${s.session.sessionName}`,
      );
      if (entry) useReplayProgress.getState().save(id, entry);
    };
    const timer = setInterval(save, 5000);
    window.addEventListener('pagehide', save);
    return () => {
      save();
      clearInterval(timer);
      window.removeEventListener('pagehide', save);
      connection.close();
      // Another session has other drivers and moments: start it with everything again.
      useReplayGuide.getState().set({ follow: undefined, pace: 'normal' });
    };
  }, [id]);

  if (status.isLoading || (state === 'missing' && !status.data))
    return <Notice>{t('common.loading')}</Notice>;

  if (state === 'error') {
    return (
      <Notice>
        <p className="mb-3">
          {status.data?.code === 'openf1-locked'
            ? t('replay.openf1Locked')
            : t('replay.prepareFailed', { error: status.data?.error })}
        </p>
        <button
          type="button"
          className="rounded-md bg-ink-1 px-3 py-1.5 text-sm text-page"
          onClick={() =>
            void prepareReplay(id).then(() => queryClient.invalidateQueries({ queryKey: ['replay', id] }))
          }
        >
          {t('common.retry')}
        </button>
      </Notice>
    );
  }

  if (state === 'missing' || state === 'preparing') {
    const d = status.data;
    const pct = d?.total ? Math.round(((d.done ?? 0) / d.total) * 100) : undefined;
    return (
      <Notice>
        <p className="mb-2 font-medium">{t('replay.preparing')}</p>
        <p className="mb-3 text-sm text-ink-3">
          {d?.step ? t(`replay.step.${d.step}`, { defaultValue: d.step }) : ''}
          {d?.total ? ` ${d.done ?? 0}/${d.total}` : ''}
        </p>
        <div
          className="h-1.5 w-64 overflow-hidden rounded-full bg-surface-3"
          role="progressbar"
          aria-valuenow={pct}
        >
          <div className="h-full bg-ink-1 transition-all" style={{ width: `${pct ?? 5}%` }} />
        </div>
      </Notice>
    );
  }

  if (error?.code === 'not-found') {
    return (
      <Notice>
        {t('replay.notFound')}{' '}
        <Link className="underline" to="/replays">
          {t('nav.replays')}
        </Link>
      </Notice>
    );
  }

  return (
    <Dashboard
      headerRight={
        <>
          {catchUpInTools ? <CatchUp /> : null}
          <Link
            to={`/summary/${id}`}
            data-testid="replay-summary"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-2 hover:bg-surface-2 hover:text-ink-1"
          >
            {catchUpInTools ? <FileText size={13} aria-hidden /> : null}
            {t('summary.link')}
          </Link>
          <a
            href={replayDownloadUrl(id)}
            download
            data-testid="replay-download"
            title={t('replays.download')}
            aria-label={t('replays.downloadShort')}
            className="rounded-md p-1 text-ink-2 hover:bg-surface-2 hover:text-ink-1"
          >
            <Download size={14} />
          </a>
        </>
      }
      player={
        <div className="replay-player">
          <div className="replay-options flex flex-wrap items-center gap-4 pb-2">
            <SpoilerControl />
            <button
              type="button"
              className="text-xs underline"
              onClick={() => {
                const start = useSession.getState().range?.start;
                if (start !== undefined) connection.send({ type: 'seek', t: start });
              }}
            >
              {t('spoiler.restart')}
            </button>
          </div>
          <ReplayControls />
          <ReplayGuide />
          <KeyMoments />
          {catchUpInTools ? null : <CatchUp />}
        </div>
      }
      footer={
        status.data?.partial ? (
          <div
            role="status"
            className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm text-ink-2"
          >
            {t('replay.partial')}
            <button
              type="button"
              className="rounded bg-ink-1 px-2 py-0.5 text-xs text-page"
              onClick={() =>
                void prepareReplay(id).then(() => queryClient.invalidateQueries({ queryKey: ['replay', id] }))
              }
            >
              {t('replay.downloadFull')}
            </button>
          </div>
        ) : null
      }
    />
  );
}

function Notice({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="p-3 md:p-5">
      <TopBar title={t('nav.replays')} />
      <div className="flex min-h-[50vh] flex-col items-center justify-center p-6 text-center text-ink-2">
        {children}
      </div>
    </div>
  );
}
