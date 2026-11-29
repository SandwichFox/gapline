// The Scan tab of Sync with TV: finds the stream's delay by itself from the broadcast's timing
// tower, filmed with the camera or shared from a tab or window. See lib/sync/use-tower-scan.ts.

import {
  Camera,
  Check,
  LoaderCircle,
  MonitorUp,
  RotateCcw,
  ScanLine,
  Square,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { canCapture, useTowerScan, type ScanState, type SeenRow } from '../../lib/sync/use-tower-scan';

function Choice({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-3 text-left hover:border-ink-3"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-3 text-ink-1">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-xs text-ink-3">{hint}</span>
      </span>
    </button>
  );
}

/**
 * What the reader found in the latest picture, drawn over the video: a box around each tower row
 * with the code and time it read. Laid over the video's picture as `object-contain` places it.
 */
function SeenOverlay({
  rows,
  lap,
  width,
  height,
}: {
  rows: SeenRow[];
  lap: ScanState['seenLap'];
  width: number;
  height: number;
}) {
  const boxes = [
    ...rows.map((r) => ({
      key: r.tla,
      box: r.box,
      label: r.ms !== undefined ? `${r.tla} +${(r.ms / 1000).toFixed(1)}` : r.tla,
    })),
  ];
  if (lap) boxes.push({ key: 'lap', box: lap.box, label: `LAP ${lap.lap}` });
  return (
    <svg
      aria-hidden="true"
      data-testid="tower-scan-overlay"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      className="pointer-events-none absolute inset-0 size-full"
    >
      {boxes.map(({ key, box, label }) => {
        const h = box.y1 - box.y0;
        const pad = h * 0.25;
        // The lap count in blue, the drivers' rows in green.
        const [stroke, fill, ink] =
          key === 'lap'
            ? ['rgb(56 189 248)', 'rgb(56 189 248 / 0.15)', 'rgb(186 230 253)']
            : ['rgb(34 197 94)', 'rgb(34 197 94 / 0.15)', 'rgb(134 239 172)'];
        return (
          <g key={key}>
            <rect
              x={box.x0 - pad}
              y={box.y0 - pad}
              width={box.x1 - box.x0 + 2 * pad}
              height={h + 2 * pad}
              rx={pad}
              fill={fill}
              stroke={stroke}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={box.x1 + pad * 3}
              y={box.y1}
              fontSize={h * 1.1}
              fontWeight={700}
              fill={ink}
              stroke="black"
              strokeWidth={h * 0.25}
              paintOrder="stroke"
            >
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

type Tone = 'busy' | 'warn' | 'error' | 'done';

/** What the scan is doing now, in a line, and how it is going. */
function useStatus(scan: ScanState): { text: string; tone: Tone } {
  const { t } = useTranslation();
  const s = scan.result ? (scan.result.delayMs / 1000).toFixed(1) : '';
  if (scan.problem === 'no-session') return { text: t('sync.scanNoSession'), tone: 'error' };
  if (scan.problem === 'denied') return { text: t('sync.scanDenied'), tone: 'error' };
  if (scan.problem === 'unsupported') return { text: t('sync.scanUnsupported'), tone: 'error' };
  if (scan.problem === 'reader') return { text: t('sync.scanReaderFailed'), tone: 'error' };
  if (scan.problem === 'black') return { text: t('sync.scanBlack'), tone: 'warn' };
  if (scan.loading !== undefined)
    return { text: t('sync.scanLoading', { pct: Math.floor(scan.loading * 100) }), tone: 'busy' };
  if (scan.result?.sure)
    return { text: `${t('sync.scanFound', { s })} ${t('sync.scanApplied')}`, tone: 'done' };
  if (scan.lastRead === 0) return { text: t('sync.scanNoTower'), tone: 'warn' };
  if (scan.lastRead !== undefined)
    return { text: t('sync.scanComparing', { count: scan.lastRead }), tone: 'busy' };
  return { text: t('sync.scanReading'), tone: 'busy' };
}

const TONE: Record<Tone, string> = {
  busy: 'text-ink-2',
  warn: 'text-s-warning',
  error: 'text-s-critical',
  done: 'text-s-good',
};

const LINK = 'inline-flex items-center gap-1.5 self-start text-xs text-ink-3 hover:text-ink-1';

export function TowerScan({ onApply }: { onApply: (ms: number) => void }) {
  const { t } = useTranslation();
  const { scan, video, startVideo, stop, reset } = useTowerScan();
  const screen = canCapture.screen();
  const camera = canCapture.camera();
  const running = scan.source !== undefined;
  const status = useStatus(scan);
  const result = scan.result;
  const seconds = result ? (result.delayMs / 1000).toFixed(1) : '';
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [appliedMs, setAppliedMs] = useState<number>();

  // Once the pictures leave no doubt, the delay is applied by itself; the scan keeps going and
  // follows the stream if it jumps.
  useEffect(() => {
    if (!result?.sure) return;
    if (appliedMs !== undefined && Math.abs(appliedMs - result.delayMs) < 500) return;
    setAppliedMs(result.delayMs);
    onApply(result.delayMs);
  }, [result, appliedMs, onApply]);
  const auto = result?.sure && appliedMs === result.delayMs;

  return (
    <div data-testid="tower-scan" className="flex flex-col gap-3">
      {/* Kept mounted: the scan's video plays in it. */}
      <div className={running ? 'relative overflow-hidden rounded-xl bg-black' : 'hidden'}>
        <video
          ref={video}
          muted
          playsInline
          aria-hidden="true"
          className="aspect-video w-full object-contain"
          onLoadedMetadata={(e) =>
            setSize({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })
          }
          onResize={(e) =>
            setSize({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })
          }
        />
        {running && size && (scan.seen?.length || scan.seenLap) ? (
          <SeenOverlay rows={scan.seen ?? []} lap={scan.seenLap} {...size} />
        ) : null}
        <div className="absolute inset-x-2 bottom-2 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white">
            {status.tone === 'busy' ? (
              <LoaderCircle size={12} className="animate-spin" />
            ) : status.tone === 'done' ? (
              <Check size={12} />
            ) : (
              <ScanLine size={12} />
            )}
            {scan.pictures > 0 ? t('sync.scanPictures', { count: scan.pictures }) : t('sync.scanStarting')}
          </span>
          <button
            type="button"
            onClick={stop}
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white hover:bg-black"
          >
            <Square size={11} /> {t('sync.scanStop')}
          </button>
        </div>
      </div>

      {!running && !result ? (
        <>
          {camera || screen ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {camera ? (
                <Choice
                  icon={<Camera size={18} />}
                  title={t('sync.scanCamera')}
                  hint={t('sync.scanCameraHint')}
                  onClick={() => void startVideo('camera')}
                />
              ) : null}
              {screen ? (
                <Choice
                  icon={<MonitorUp size={18} />}
                  title={t('sync.scanScreen')}
                  hint={t('sync.scanScreenHint')}
                  onClick={() => void startVideo('screen')}
                />
              ) : null}
            </div>
          ) : (
            <p
              className="flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-ink-2"
              data-testid="tower-scan-secure"
            >
              <TriangleAlert size={14} className="mt-0.5 shrink-0 text-s-warning" />
              {t('sync.scanSecure')}
            </p>
          )}
          <p className="text-xs text-ink-3">{t('sync.scanHelp')}</p>
        </>
      ) : null}

      {running || scan.problem ? (
        <p className={`text-sm ${TONE[status.tone]}`} aria-live="polite" data-testid="tower-scan-status">
          {status.text}
        </p>
      ) : null}

      {result ? (
        <div
          className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-3"
          data-testid="tower-scan-result"
        >
          <div className="min-w-0 flex-1">
            <div className="text-xs text-ink-3">
              {result.sure ? t('sync.scanBehind') : t('sync.scanGuess')}
            </div>
            <div className="font-display text-2xl font-bold tabular">{seconds} s</div>
            {!result.sure ? (
              <div
                className="text-xs text-ink-3"
                data-from={result.fromMs}
                data-to={result.toMs}
                data-testid="tower-scan-range"
              >
                {t('sync.scanRange', {
                  from: (result.fromMs / 1000).toFixed(1),
                  to: (result.toMs / 1000).toFixed(1),
                })}
              </div>
            ) : null}
          </div>
          {auto ? (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-3 px-3 py-1.5 text-xs font-semibold text-s-good"
              data-testid="tower-scan-applied"
            >
              <Check size={13} /> {t('sync.scanAppliedShort')}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onApply(result.delayMs)}
              className="shrink-0 rounded-full bg-ink-1 px-4 py-2 text-sm font-semibold text-page"
            >
              {t('sync.scanUse', { s: seconds })}
            </button>
          )}
        </div>
      ) : null}

      {running && !result?.sure ? <p className="text-xs text-ink-3">{t('sync.scanTip')}</p> : null}

      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {scan.pictures > 0 && running ? (
          <button type="button" onClick={reset} title={t('sync.scanResetHelp')} className={LINK}>
            <RotateCcw size={12} /> {t('sync.scanReset')}
          </button>
        ) : null}
        {!running && result && (camera || screen) ? (
          <button
            type="button"
            onClick={() => {
              reset();
              void startVideo(camera ? 'camera' : 'screen');
            }}
            className={LINK}
          >
            <ScanLine size={12} /> {t('sync.scanAgain')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
