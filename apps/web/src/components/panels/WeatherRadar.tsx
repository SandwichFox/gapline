// Weather radar: the rain around the circuit now and over the last two hours, as a panel and full
// screen. It reads how far off the nearest rain is and whether it's coming, and is the current weather
// whatever the session's time (replays and the broadcast delay don't move it).

import type { RadarFrame } from '@gapline/core';
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, Radar, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { compass, LEVEL_COLORS, levelName, NEARBY_KM, type RainNearby } from '../../lib/data/radar';
import { latestFrame, usePageTheme, useRadar, useRainNearby } from '../../lib/data/useRadar';
import { useWallNow } from '../../lib/session/hooks';
import { useSession } from '../../lib/session/store';
import { Empty } from '../ui/Panel';

const RadarMap = lazy(() => import('./WeatherRadarMap'));

const STEP_MS = 500;
/** The latest frame stays a little longer before the loop starts again. */
const HOLD_MS = 1600;
const STALE_MIN = 30;

type T = ReturnType<typeof useTranslation>['t'];

/** One line on the rain near the circuit, or undefined while there's no reading. */
export function rainSummary(t: T, nearby: RainNearby | null | undefined): string | undefined {
  if (!nearby) return undefined;
  if (nearby.at) return t('radar.nearby.at', { rain: t(`radar.level.${levelName(nearby.at)}`) });
  const n = nearby.nearest;
  if (!n) return t('radar.nearby.none', { km: NEARBY_KM });
  const where = t('radar.nearby.near', {
    rain: t(`radar.level.${levelName(n.intensity as 1)}`),
    km: Math.round(n.km),
    dir: t(`radar.dir.${compass(n.bearing)}`),
  });
  if (!nearby.trend) return where;
  const trend =
    nearby.trend === 'approaching' && nearby.etaMin
      ? t('radar.nearby.eta', { count: nearby.etaMin })
      : t(`radar.nearby.${nearby.trend}`);
  return `${where} · ${trend}`;
}

function SummaryDot({ nearby }: { nearby: RainNearby }) {
  const level = nearby.at || nearby.nearest?.intensity || 0;
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 shrink-0 rounded-full border border-line"
      style={{ background: level ? LEVEL_COLORS[level as 1] : 'var(--t-green)' }}
    />
  );
}

export function WeatherRadar({
  variant = 'panel',
  onClose,
}: {
  variant?: 'panel' | 'full';
  onClose?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const mode = useSession((s) => s.mode);
  const theme = usePageTheme();
  const { query, game, hasCircuit } = useRadar();
  const nearby = useRainNearby(query.data);
  const [full, setFull] = useState(false);
  // The frame picked, by time, so that it stays put when new frames arrive; none follows the latest.
  const [picked, setPicked] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const now = useWallNow(30_000);
  const frames = useMemo(() => query.data?.frames ?? [], [query.data]);
  const latest = latestFrame(frames);
  const index = Math.max(
    0,
    frames.findIndex((f) => f.t === (picked ?? latest?.t)),
  );
  const frame: RadarFrame | undefined = frames[index];

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const last = index === frames.length - 1;
    const timer = window.setTimeout(
      () => setPicked(frames[last ? 0 : index + 1]!.t),
      last ? HOLD_MS : STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [playing, index, frames]);

  const empty = game
    ? t('radar.game')
    : !hasCircuit
      ? t('radar.unavailable')
      : query.isPending
        ? t('common.loading')
        : !query.data?.place
          ? t('radar.unavailable')
          : !frame || !latest
            ? t('radar.noFrames')
            : undefined;
  if (empty || !query.data?.place || !frame || !latest) {
    const message = empty ?? t('radar.noFrames');
    if (variant === 'panel') return <Empty>{message}</Empty>;
    return (
      <div
        className="weather-radar-shell flex h-full flex-col"
        data-testid="weather-radar"
        data-variant={variant}
        data-state="empty"
      >
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Radar size={14} className="shrink-0 text-ink-3" aria-hidden />
            <strong className="truncate text-sm">{query.data?.place?.name ?? t('panels.radar')}</strong>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              className="chip inline-flex items-center gap-1 px-2.5 py-1"
              onClick={onClose}
            >
              <X size={12} aria-hidden />
              {t('radar.close')}
            </button>
          </div>
        </header>
        <div className="relative min-h-48 flex-1 overflow-hidden">
          <Empty>{message}</Empty>
        </div>
      </div>
    );
  }
  const data = query.data;
  const place = data.place!;

  const time = (ms: number) =>
    new Date(ms).toLocaleTimeString(i18n.language, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: place.timeZone,
    });
  const rel = Math.round((frame.t - latest.t) / 60_000);
  const relText =
    rel === 0 ? t('radar.now') : rel < 0 ? t('radar.ago', { count: -rel }) : t('radar.ahead', { count: rel });
  const age = Math.max(0, Math.round((now - latest.t) / 60_000));
  const step = (d: number) => {
    setPlaying(false);
    setPicked(frames[Math.min(frames.length - 1, Math.max(0, index + d))]!.t);
  };
  const summary = rainSummary(t, nearby.data);

  return (
    <div
      className={`weather-radar-shell flex h-full flex-col ${variant === 'panel' ? 'min-h-80' : ''}`}
      data-testid="weather-radar"
      data-variant={variant}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === 'ArrowRight') step(1);
        else if (e.key === ' ') {
          e.preventDefault();
          setPlaying(!playing);
        } else return;
      }}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <Radar size={14} className="shrink-0 text-ink-3" aria-hidden />
          <strong className="truncate text-sm">{place.name}</strong>
        </div>
        <p
          className="flex min-w-0 items-center gap-1.5 text-ink-2"
          data-testid="radar-summary"
          aria-live="polite"
          title={t('radar.estimate')}
        >
          {summary ? (
            <>
              <SummaryDot nearby={nearby.data!} />
              <span>{summary}</span>
            </>
          ) : nearby.isFetching ? (
            <span className="text-ink-3">{t('radar.nearby.checking')}</span>
          ) : null}
        </p>
        <div className="ml-auto flex items-center gap-1">
          {variant === 'panel' ? (
            <button
              type="button"
              className="chip inline-flex items-center gap-1 px-2.5 py-1"
              onClick={() => setFull(true)}
            >
              <Maximize2 size={12} aria-hidden />
              {t('radar.fullscreen')}
            </button>
          ) : (
            <button
              type="button"
              className="chip inline-flex items-center gap-1 px-2.5 py-1"
              onClick={onClose}
            >
              <X size={12} aria-hidden />
              {t('radar.close')}
            </button>
          )}
        </div>
      </header>

      <div className="relative min-h-48 flex-1 overflow-hidden">
        <Suspense fallback={<Empty>{t('common.loading')}</Empty>}>
          <RadarMap
            data={data}
            frames={frames}
            frame={frame}
            nearby={nearby.data}
            theme={theme}
            onProgress={setLoaded}
          />
        </Suspense>
        <Legend />
      </div>

      <footer
        className="flex flex-col gap-1.5 border-t border-line px-3 py-2 text-xs"
        data-testid="radar-timeline"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="chip p-1.5"
            aria-label={t('radar.previous')}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            className="chip p-1.5"
            aria-label={t(playing ? 'radar.pause' : 'radar.play')}
            aria-pressed={playing}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" className="chip p-1.5" aria-label={t('radar.next')} onClick={() => step(1)}>
            <ChevronRight size={14} />
          </button>
          <div className="relative min-w-0 flex-1">
            <input
              className="radar-scrub w-full"
              aria-label={t('radar.time')}
              aria-valuetext={`${time(frame.t)}, ${relText}`}
              type="range"
              min={0}
              max={frames.length - 1}
              value={index}
              onChange={(e) => {
                setPlaying(false);
                setPicked(frames[Number(e.target.value)]!.t);
              }}
            />
            <div aria-hidden className="pointer-events-none flex gap-px px-0.5">
              {frames.map((f, i) => (
                <span
                  key={f.path}
                  className={`h-1 flex-1 rounded-full ${i === index ? 'bg-ink-1' : f.kind === 'nowcast' ? 'bg-accent/50' : 'bg-surface-3'}`}
                />
              ))}
            </div>
          </div>
          <time className="w-28 shrink-0 text-right tabular" dateTime={new Date(frame.t).toISOString()}>
            <strong>{time(frame.t)}</strong> <span className="text-ink-3">{relText}</span>
          </time>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-3">
          <span className={age > STALE_MIN ? 'text-s-warning' : ''}>
            {age > STALE_MIN
              ? t('radar.stale', { count: age })
              : t('radar.updated', { time: time(latest.t) })}
          </span>
          {frame.kind === 'nowcast' ? <span>{t('radar.nowcast')}</span> : null}
          {loaded < frames.length ? (
            <span>{t('radar.loadingFrames', { loaded, total: frames.length })}</span>
          ) : null}
          {mode === 'replay' ? <span>{t('radar.replay')}</span> : null}
        </div>
      </footer>
      {variant === 'panel' ? <RadarDialog open={full} onClose={() => setFull(false)} /> : null}
    </div>
  );
}

function Legend() {
  const { t } = useTranslation();
  return (
    <ul
      className="radar-legend absolute bottom-6 left-2 z-[1000] flex items-center gap-2 rounded bg-surface-1/90 px-2 py-1 text-[0.625rem] shadow"
      aria-label={t('radar.legend')}
    >
      {([1, 2, 3, 4] as const).map((l) => (
        <li key={l} className="flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block h-2 w-3 rounded-sm"
            style={{ background: LEVEL_COLORS[l] }}
          />
          {t(`radar.legendLevel.${levelName(l)}`)}
        </li>
      ))}
    </ul>
  );
}

/** The radar full screen, over the page. */
export function RadarDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={t('panels.radar')}
      className="radar-dialog m-auto h-[92vh] w-[96vw] max-w-none overflow-hidden rounded-panel border border-line bg-surface-1 p-0 text-ink-1 backdrop:bg-black/70"
    >
      {open ? <WeatherRadar variant="full" onClose={onClose} /> : null}
    </dialog>
  );
}

/** The Weather panel's way in: the rain near the circuit at a glance, the radar full screen on a click. */
export function WeatherRadarButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { query, game } = useRadar();
  const nearby = useRainNearby(query.data);
  const summary = game ? undefined : rainSummary(t, nearby.data);
  return (
    <>
      <button
        type="button"
        className="radar-line flex w-full items-center gap-2 border-b border-line px-3 py-1.5 text-left text-xs hover:bg-surface-2"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Radar size={14} className="shrink-0 text-ink-3" aria-hidden />
        <span className="font-medium">{t('panels.radar')}</span>
        {summary ? (
          <span
            className="ml-auto flex min-w-0 items-center gap-1.5 text-ink-2"
            data-testid="weather-radar-summary"
          >
            <SummaryDot nearby={nearby.data!} />
            <span className="truncate">{summary}</span>
          </span>
        ) : (
          <ChevronRight size={14} className="ml-auto text-ink-3" aria-hidden />
        )}
      </button>
      <RadarDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
