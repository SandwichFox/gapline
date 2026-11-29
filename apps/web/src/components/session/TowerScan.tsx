// Finds the stream's delay by itself from pictures of the broadcast's timing tower: a shared tab
// or window, the camera, or a photo. See lib/sync/use-tower-scan.ts.

import { Camera, ImageUp, MonitorUp, RotateCcw, Square } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session/store';
import { canCapture, useTowerScan } from '../../lib/sync/use-tower-scan';

const button =
  'inline-flex items-center gap-1.5 rounded bg-surface-3 px-2 py-1 text-xs hover:bg-ink-1 hover:text-page disabled:opacity-40';

export function TowerScan({ onApply }: { onApply: (ms: number) => void }) {
  const { t } = useTranslation();
  const live = useSession((s) => s.mode === 'live');
  const { scan, video, startVideo, readPhoto, stop, reset } = useTowerScan();
  const photo = useRef<HTMLInputElement>(null);
  const screen = canCapture.screen();
  const camera = canCapture.camera();
  const streaming = scan.source === 'screen' || scan.source === 'camera';
  const seconds = scan.result ? (scan.result.delayMs / 1000).toFixed(1) : '';

  if (!live) {
    return (
      <section className="mb-3 rounded-lg bg-surface-2 p-2">
        <div className="font-medium">{t('sync.scanTitle')}</div>
        <p className="text-xs text-ink-3">{t('sync.scanNotLive')}</p>
      </section>
    );
  }

  const status = () => {
    if (scan.problem === 'no-session') return t('sync.scanNoSession');
    if (scan.problem === 'denied') return t('sync.scanDenied');
    if (scan.problem === 'unsupported') return t('sync.scanUnsupported');
    if (scan.problem === 'reader') return t('sync.scanReaderFailed');
    if (scan.problem === 'black') return t('sync.scanBlack');
    if (scan.loading !== undefined) return t('sync.scanLoading', { pct: Math.floor(scan.loading * 100) });
    if (scan.lastRead === 0) return t('sync.scanNoTower');
    if (scan.result?.sure) return t('sync.scanFound', { s: seconds });
    if (scan.result)
      return t('sync.scanUnsure', {
        s: seconds,
        from: (scan.result.fromMs / 1000).toFixed(1),
        to: (scan.result.toMs / 1000).toFixed(1),
      });
    if (scan.lastRead !== undefined) return t('sync.scanComparing', { count: scan.lastRead });
    if (scan.source) return t('sync.scanReading');
    return undefined;
  };
  const message = status();

  return (
    <section className="mb-3 rounded-lg bg-surface-2 p-2" data-testid="tower-scan">
      <div className="font-medium">{t('sync.scanTitle')}</div>
      <p className="mb-2 text-xs text-ink-3">{t('sync.scanHelp')}</p>
      <div className="flex flex-wrap gap-1">
        {screen ? (
          <button type="button" className={button} onClick={() => void startVideo('screen')}>
            <MonitorUp size={13} /> {t('sync.scanScreen')}
          </button>
        ) : null}
        {camera ? (
          <button type="button" className={button} onClick={() => void startVideo('camera')}>
            <Camera size={13} /> {t('sync.scanCamera')}
          </button>
        ) : null}
        <button type="button" className={button} onClick={() => photo.current?.click()}>
          <ImageUp size={13} /> {t('sync.scanPhoto')}
        </button>
        <input
          ref={photo}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          data-testid="tower-scan-photo"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void readPhoto(file);
          }}
        />
        {streaming ? (
          <button type="button" className={button} onClick={stop}>
            <Square size={13} /> {t('sync.scanStop')}
          </button>
        ) : null}
        {scan.pictures > 0 ? (
          <button type="button" className={button} onClick={reset} title={t('sync.scanResetHelp')}>
            <RotateCcw size={13} /> {t('sync.scanReset')}
          </button>
        ) : null}
      </div>
      {!screen || !camera ? <p className="mt-1 text-xs text-ink-3">{t('sync.scanSecure')}</p> : null}
      <video
        ref={video}
        muted
        playsInline
        aria-hidden="true"
        className={streaming ? 'mt-2 max-h-40 w-full rounded bg-black object-contain' : 'hidden'}
      />
      {message ? (
        <div className="mt-2 flex items-center gap-2" aria-live="polite">
          <p
            className={scan.problem && scan.problem !== 'black' ? 'text-s-critical' : 'text-ink-2'}
            data-testid="tower-scan-status"
            data-from={scan.result?.fromMs}
            data-to={scan.result?.toMs}
          >
            {message}
          </p>
          {scan.result ? (
            <button
              type="button"
              onClick={() => onApply(scan.result!.delayMs)}
              className="ml-auto shrink-0 rounded bg-ink-1 px-3 py-1 text-page"
            >
              {t('sync.scanUse', { s: seconds })}
            </button>
          ) : null}
        </div>
      ) : null}
      {streaming && !scan.result?.sure ? (
        <p className="mt-1 text-xs text-ink-3">{t('sync.scanTip')}</p>
      ) : null}
    </section>
  );
}
