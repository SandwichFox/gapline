import type { RadarResponse } from '@gapline/core';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/data/api';
import { useIsGame } from '../../lib/data/game';
import { useSession } from '../../lib/session/store';
import { Empty } from '../ui/Panel';

const RadarMap = lazy(() => import('./WeatherRadarMap'));

export function WeatherRadar() {
  const { t, i18n } = useTranslation();
  const circuit = useSession((s) => s.state.topics.SessionInfo?.Meeting?.Circuit);
  const mode = useSession((s) => s.mode);
  const game = useIsGame();
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const query = useQuery({
    queryKey: ['radar', circuit?.Key, circuit?.ShortName],
    queryFn: () =>
      api<RadarResponse>(
        `/api/weather/radar?${new URLSearchParams({ key: String(circuit?.Key ?? ''), name: circuit?.ShortName ?? '' })}`,
      ),
    enabled: !game && Boolean(circuit),
    staleTime: 120_000,
    refetchInterval: 120_000,
    retry: false,
  });
  const frames = query.data?.frames ?? [];
  const selected = Math.min(
    index ??
      Math.max(
        0,
        frames.findLastIndex((f) => f.kind === 'past'),
      ),
    frames.length - 1,
  );
  const frame = frames[selected];
  useEffect(() => {
    if (!playing || !frames.length) return;
    const timer = window.setInterval(() => setIndex((i) => ((i ?? selected) + 1) % frames.length), 700);
    return () => window.clearInterval(timer);
  }, [playing, frames.length, selected]);
  if (game) return <Empty>{t('radar.game')}</Empty>;
  if (!circuit) return <Empty>{t('radar.unavailable')}</Empty>;
  if (query.isPending) return <Empty>{t('common.loading')}</Empty>;
  if (!query.data?.place || !frame) return <Empty>{t('radar.unavailable')}</Empty>;
  const data = query.data;
  const content = (
    <div className="flex h-full min-h-80 flex-col" data-testid="weather-radar">
      <div className="flex flex-wrap items-center gap-2 p-3 text-xs">
        <strong>{data.place?.name}</strong>
        <span className="text-ink-3">{t('radar.current')}</span>
        <button
          className="chip ml-auto"
          onClick={() => {
            setExpanded(true);
            dialog.current?.showModal();
          }}
        >
          {t('radar.expand')}
        </button>
      </div>
      {mode === 'replay' ? <p className="px-3 pb-2 text-xs text-ink-3">{t('radar.replay')}</p> : null}
      <div className="relative min-h-48 flex-1">
        <Suspense fallback={<Empty>{t('common.loading')}</Empty>}>
          <RadarMap data={data} frame={frame} />
        </Suspense>
      </div>
      <div className="flex items-center gap-3 p-3 text-xs">
        <button className="chip" aria-pressed={playing} onClick={() => setPlaying(!playing)}>
          {t(playing ? 'radar.pause' : 'radar.play')}
        </button>
        <input
          className="min-w-0 flex-1"
          aria-label={t('radar.time')}
          type="range"
          min={0}
          max={frames.length - 1}
          value={selected}
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
        />
        <time>
          {new Date(frame.t).toLocaleTimeString(i18n.language, {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: data.place?.timeZone,
          })}{' '}
          · {t(`radar.${frame.kind}`)}
        </time>
      </div>
      <p className="px-3 pb-3 text-xs text-ink-3">
        {t('radar.intensity')}{' '}
        <span className="inline-block h-2 w-24 bg-gradient-to-r from-cyan-400 via-green-400 to-fuchsia-500" />{' '}
        ·{' '}
        <a href="https://www.rainviewer.com" target="_blank" rel="noreferrer">
          RainViewer
        </a>
      </p>
    </div>
  );
  return (
    <>
      {content}
      <dialog
        onClose={() => setExpanded(false)}
        ref={dialog}
        aria-label={t('panels.radar')}
        className="h-[90vh] w-[95vw] max-w-none rounded-panel border border-line bg-surface-1 text-ink-1 backdrop:bg-black/70"
      >
        <div className="flex h-full flex-col">
          <button className="chip self-end" onClick={() => dialog.current?.close()}>
            {t('radar.close')}
          </button>
          <div className="min-h-0 flex-1">{expanded ? content : null}</div>
        </div>
      </dialog>
    </>
  );
}

export function WeatherRadarButton() {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="chip w-full"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {t('panels.radar')}
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label={t('panels.radar')}
        className="h-[90vh] w-[95vw] max-w-none rounded-panel border border-line bg-surface-1 text-ink-1 backdrop:bg-black/70"
      >
        <div className="flex h-full flex-col">
          <button type="button" className="chip self-end" onClick={() => dialog.current?.close()}>
            {t('radar.close')}
          </button>
          <div className="min-h-0 flex-1">{open ? <WeatherRadar /> : null}</div>
        </div>
      </dialog>
    </>
  );
}
