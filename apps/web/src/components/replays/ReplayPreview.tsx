// A session at a glance before it is watched, in a panel at the side: how much happened (without
// who won, in spoiler-free mode), the weather and the grid, with the ways to watch it.

import type { CatalogEntry, ScheduleRound } from '@gapline/core';
import { useQueryClient } from '@tanstack/react-query';
import {
  CloudRain,
  Download,
  EyeOff,
  FileText,
  Play,
  RotateCcw,
  Star,
  Sun,
  Thermometer,
  X,
} from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { prepareReplay, replayDownloadUrl, useReplayPreview, useReplayStatus } from '../../lib/data/api';
import { countryFlag } from '../../lib/data/f1media';
import { useReplayProgress } from '../../lib/session/replay-progress';
import { useWatchlist } from '../../lib/session/watchlist';
import { formatDate, place } from '../../lib/ui/format';
import { useSettings } from '../../lib/ui/settings';
import { CircuitOutline } from '../map/CircuitOutline';
import { formatClock } from '@gapline/core';

export interface PreviewTarget {
  session: CatalogEntry;
  meeting: { name: string; country?: string; circuit?: string; location?: string; round?: number };
  round?: ScheduleRound;
}

export function ReplayPreview({ target, onClose }: { target: PreviewTarget; onClose: () => void }) {
  const { t } = useTranslation();
  const { session: s, meeting: m, round } = target;
  const queryClient = useQueryClient();
  const spoilerFree = useSettings((x) => x.spoilerFree);
  const [requested, setRequested] = useState(false);
  const status = useReplayStatus(requested ? s.id : '');
  const ready = s.prepared || status.data?.state === 'ready';
  const preview = useReplayPreview(s.id, ready);
  const progress = useReplayProgress((x) => x.entries[s.id]);
  const saved = useWatchlist((x) => x.entries.some((e) => e.id === s.id));
  const [reveal, setReveal] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (status.data?.state === 'ready') void queryClient.invalidateQueries({ queryKey: ['catalog'] });
  }, [status.data?.state, queryClient]);

  const name = t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName });
  const flag = countryFlag(round?.country ?? m.country, 80);
  const p = preview.data;
  const started = progress && !progress.complete && progress.t > progress.start + 5000;
  const pct = progress
    ? Math.round(((progress.t - progress.start) / (progress.end - progress.start)) * 100)
    : 0;
  const preparing = status.data?.state === 'preparing' || status.data?.state === 'missing';
  const prepPct =
    status.data?.total && status.data.done !== undefined
      ? Math.round((status.data.done / status.data.total) * 100)
      : undefined;

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        style={{ background: 'rgb(0 0 0 / 0.5)' }}
        onClick={onClose}
        aria-hidden
      />
      <aside
        role="dialog"
        aria-label={`${m.name} – ${name}`}
        data-testid="replay-preview"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-hidden border-l border-line bg-surface-1 shadow-2xl"
      >
        <header
          className="podium-card relative shrink-0 overflow-hidden p-5"
          style={{ '--team': 'var(--accent)' } as CSSProperties}
        >
          {round?.outline?.length ? (
            <CircuitOutline
              points={round.outline}
              className="absolute top-10 right-5 size-24 text-white opacity-25"
            />
          ) : null}
          <div className="relative">
            <div className="flex items-center gap-2 text-sm font-semibold">
              {m.round ? (
                <span className="hero-badge rounded border border-white/60 px-1.5 font-display text-xs leading-5">
                  R{m.round}
                </span>
              ) : null}
              {flag ? (
                <img
                  src={flag}
                  alt=""
                  className="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/20"
                />
              ) : null}
              <span className="text-white/85">
                {s.start
                  ? formatDate(s.start, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
                  : ''}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="ml-auto rounded-full p-1 text-white/80 hover:bg-white/20 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <h2 className="mt-3 pr-24 font-display text-3xl leading-none font-extrabold">{name}</h2>
            <p className="mt-1.5 pr-24 font-semibold">{m.name}</p>
            <p className="pr-24 text-sm text-white/80">{place(m.circuit, m.location, m.country)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {s.replayable ? (
                <Link
                  to={`/replays/${s.id}`}
                  data-testid="preview-play"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white bg-white px-4 py-1.5 text-sm font-bold text-black"
                >
                  <Play size={14} />
                  {started
                    ? t('preview.resume', { time: formatClock(progress.t - progress.start) })
                    : t('preview.play')}
                </Link>
              ) : null}
              {started ? (
                <Link
                  to={`/replays/${s.id}?restart=1`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white px-3 py-1.5 text-sm font-bold text-white hover:bg-white hover:text-black"
                >
                  <RotateCcw size={14} /> {t('preview.restart')}
                </Link>
              ) : null}
              <button
                type="button"
                aria-pressed={saved}
                data-testid="preview-watchlist"
                onClick={() =>
                  useWatchlist.getState().toggle({
                    id: s.id,
                    meeting: m.name,
                    session: s.sessionName,
                    year: s.year,
                    country: round?.country ?? m.country,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-white px-3 py-1.5 text-sm font-bold text-white hover:bg-white hover:text-black"
              >
                <Star size={14} fill={saved ? 'currentColor' : 'none'} />
                {saved ? t('watchlist.saved') : t('watchlist.add')}
              </button>
            </div>
            {started ? (
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/25" aria-hidden>
                <div className="h-full bg-white" style={{ width: `${pct}%` }} />
              </div>
            ) : null}
          </div>
        </header>

        <div className="scroll-thin min-h-0 flex-1 overflow-auto p-5">
          {!ready ? (
            <div
              className="rounded-panel border border-line bg-surface-2 p-4 text-sm text-ink-2"
              data-testid="preview-not-ready"
            >
              <p>{t('preview.notStored')}</p>
              {s.replayable ? (
                preparing ? (
                  <div className="mt-3">
                    <p className="mb-1.5 text-xs text-ink-3">
                      {status.data?.step
                        ? t(`replay.step.${status.data.step}`, { defaultValue: status.data.step })
                        : t('replay.preparing')}
                    </p>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-surface-3"
                      role="progressbar"
                      aria-valuenow={prepPct}
                    >
                      <div
                        className="h-full bg-accent transition-all"
                        style={{ width: `${prepPct ?? 5}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="preview-prepare"
                    onClick={() => {
                      setRequested(true);
                      void prepareReplay(s.id).then(() =>
                        queryClient.invalidateQueries({ queryKey: ['replay', s.id] }),
                      );
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-ink-1 px-3 py-1.5 text-sm font-bold text-page"
                  >
                    <Download size={14} /> {t('preview.prepare')}
                  </button>
                )
              ) : null}
            </div>
          ) : preview.isLoading ? (
            <div aria-hidden className="placeholder h-64 rounded-panel" />
          ) : p ? (
            <div className="flex flex-col gap-6">
              {p.rating !== undefined || p.curve.length ? (
                <section data-testid="preview-rating">
                  <div className="flex items-end gap-4">
                    {p.rating !== undefined ? (
                      <div>
                        <div className="font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
                          {t('preview.rating')}
                        </div>
                        <div className="font-display text-5xl leading-none font-extrabold tabular">
                          {p.rating.toFixed(1)}
                          <span className="text-xl text-ink-3">/10</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold" style={{ color: ratingColor(p.rating) }}>
                          {t(`preview.ratingWord.${ratingWord(p.rating)}`)}
                        </div>
                      </div>
                    ) : null}
                    <Curve values={p.curve} />
                  </div>
                </section>
              ) : null}

              <section className="grid grid-cols-3 gap-2" data-testid="preview-counts">
                {p.kind === 'race' ? (
                  <>
                    <Stat label={t('preview.count.overtakes')} value={p.counts.overtakes} />
                    <Stat label={t('preview.count.leadChanges')} value={p.counts.leadChanges} />
                    <Stat label={t('preview.count.pits')} value={p.counts.pits} />
                    <Stat
                      label={t('preview.count.safetyCars')}
                      value={p.counts.safetyCars + p.counts.virtualSafetyCars}
                    />
                    <Stat label={t('preview.count.redFlags')} value={p.counts.redFlags} />
                    <Stat label={t('preview.count.retirements')} value={p.counts.retirements} />
                  </>
                ) : (
                  <>
                    <Stat label={t('preview.count.redFlags')} value={p.counts.redFlags} />
                    <Stat label={t('preview.count.penalties')} value={p.counts.penalties} />
                    {p.laps ? <Stat label={t('preview.count.laps')} value={p.laps} /> : null}
                  </>
                )}
              </section>

              {p.weather ? (
                <section className="flex flex-wrap items-center gap-4 text-sm" data-testid="preview-weather">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {p.weather.rain ? (
                      <CloudRain size={16} className="text-t-pit" />
                    ) : (
                      <Sun size={16} className="text-s-warning" />
                    )}
                    {p.weather.rain ? t('preview.wet') : t('preview.dry')}
                  </span>
                  {p.weather.air !== undefined ? (
                    <span className="inline-flex items-center gap-1 text-ink-2">
                      <Thermometer size={14} /> {t('preview.air', { temp: Math.round(p.weather.air) })}
                    </span>
                  ) : null}
                  {p.weather.track !== undefined ? (
                    <span className="text-ink-2">
                      {t('preview.track', { temp: Math.round(p.weather.track) })}
                    </span>
                  ) : null}
                </section>
              ) : null}

              {p.grid.length ? (
                <section data-testid="preview-grid">
                  <h3 className="mb-2 font-display text-lg font-extrabold">{t('preview.grid')}</h3>
                  <ol className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    {p.grid.map((c) => (
                      <li key={c.num} className="flex items-center gap-2 text-sm">
                        <span className="w-5 text-right font-display font-bold text-ink-3 tabular">
                          {c.position}
                        </span>
                        <span className="h-4 w-1 rounded-full" style={{ background: c.color }} />
                        <span className="font-display font-bold">{c.tla}</span>
                        <span className="min-w-0 truncate text-xs text-ink-3">{c.team}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {p.podium.length ? (
                <section data-testid="preview-result">
                  <h3 className="mb-2 font-display text-lg font-extrabold">{t('preview.result')}</h3>
                  {spoilerFree && !reveal ? (
                    <button
                      type="button"
                      onClick={() => setReveal(true)}
                      data-testid="preview-reveal"
                      className="flex w-full items-center gap-2 rounded-panel border border-dashed border-line px-3 py-3 text-sm text-ink-2 hover:text-ink-1"
                    >
                      <EyeOff size={15} /> {t('preview.hidden')}
                    </button>
                  ) : (
                    <ol className="flex flex-col gap-1.5">
                      {p.podium.map((c) => (
                        <li key={c.num} className="flex items-center gap-2 text-sm">
                          <span className="w-5 text-right font-display font-bold tabular">P{c.position}</span>
                          <span className="h-4 w-1 rounded-full" style={{ background: c.color }} />
                          <span className="font-display font-bold">{c.name}</span>
                          <span className="ml-auto text-xs text-ink-3 tabular">{c.result}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              ) : null}

              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                <Link
                  to={`/summary/${s.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:border-ink-3"
                >
                  <FileText size={14} /> {t('summary.link')}
                </Link>
                <a
                  href={replayDownloadUrl(s.id)}
                  download
                  className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:border-ink-3"
                >
                  <Download size={14} /> {t('replays.downloadShort')}
                </a>
              </div>
            </div>
          ) : (
            <p className="text-sm text-ink-3">{t('preview.unavailable')}</p>
          )}
        </div>
      </aside>
    </>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg bg-surface-2 px-3 py-2">
      <div className="font-display text-2xl leading-none font-extrabold tabular">{value}</div>
      <div className="mt-1 truncate text-xs text-ink-2">{label}</div>
    </div>
  );
}

export function ratingWord(r: number): 'calm' | 'decent' | 'good' | 'thriller' {
  return r >= 8 ? 'thriller' : r >= 6 ? 'good' : r >= 4 ? 'decent' : 'calm';
}

function ratingColor(r: number): string {
  return r >= 8 ? 'var(--accent)' : r >= 6 ? 'var(--t-green)' : r >= 4 ? 'var(--s-warning)' : 'var(--ink-3)';
}

/** How much happened over the session, as small bars. */
function Curve({ values }: { values: number[] }) {
  if (!values.length) return null;
  return (
    <div className="flex h-14 min-w-0 flex-1 items-end gap-px" aria-hidden data-testid="preview-curve">
      {values.map((v, i) => (
        <span
          key={i}
          className="min-w-px flex-1 rounded-t-[1px]"
          style={{ height: `${Math.max(6, v * 100)}%`, background: 'var(--accent)', opacity: 0.2 + v * 0.8 }}
        />
      ))}
    </div>
  );
}
