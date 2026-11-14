// The season's calendar: a map with every weekend where its circuit is, a strip of the weekends to
// pick from (round, where it stands, flag, dates, the circuit's shape) and a panel on the weekend
// picked, with its circuit, its sessions at your time or the track's, the forecast once it is out
// and, once it is done, the podium. Then the next session with its countdown. Without a Mapbox token
// (and on phones until the globe is asked for) the picked circuit, tilted, stands in for the map.

import type { ScheduleRound, SeasonResponse } from '@gapline/core';
import { ChevronLeft, ChevronRight, Globe } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { NextSessionHero } from '../components/session/NextSession';
import { PillSelect } from '../components/ui/PillSelect';
import { TopBar } from '../components/ui/TopBar';
import { ForecastLine, WeatherAttribution } from '../components/ui/WeatherIcon';
import { useRoundWeather, useSchedule, useSeason, useServerStatus } from '../lib/data/api';
import { countryFlag } from '../lib/data/f1media';
import { dateSpan, formatDate, place } from '../lib/ui/format';
import { useWallNow } from '../lib/session/hooks';
import {
  focusRound,
  forecastDue,
  nextSession,
  roundStatus,
  sessionLength,
  type RoundStatus,
} from '../lib/data/schedule';
import { useSettings } from '../lib/ui/settings';

const NO_ROUNDS: ScheduleRound[] = [];

const ScheduleMap = lazy(() => import('../components/schedule/ScheduleMap'));

export function Schedule() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('year')) || thisYear;
  const { data, isLoading, error } = useSchedule(year);
  const season = useSeason(year);
  const now = useWallNow(1000);
  const token = useServerStatus().data?.mapboxToken ?? undefined;
  const wide = useMedia('(min-width: 1024px)');
  // Phones load the globe (mapbox-gl, terrain and buildings) only when asked: it is heavy work for
  // them, and the circuit's shape stands in until then.
  const [globeAsked, setGlobeAsked] = useState(false);
  const showMap = Boolean(token) && (wide || globeAsked);

  const rounds = data?.rounds ?? NO_ROUNDS;
  const next = nextSession(rounds, now);
  const asked = Number(params.get('round'));
  const picked = rounds.find((r) => r.round === asked) ?? focusRound(rounds, now);
  // A minute is fine for where each weekend stands, and keeps the map's dots still in between.
  const minute = Math.floor(now / 60_000);
  const status = useCallback((r: ScheduleRound) => roundStatus(rounds, r, minute * 60_000), [rounds, minute]);
  const pick = (round: number) =>
    setParams(
      (p) => {
        const out = new URLSearchParams(p);
        out.set('round', String(round));
        return out;
      },
      { replace: true },
    );
  const index = picked ? rounds.indexOf(picked) : -1;

  return (
    <div className="page">
      <TopBar title={t('schedule.title')} className="mb-4">
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1950} />
      </TopBar>

      <div className="flex flex-col gap-12" data-testid="schedule">
        {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
        {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}

        {picked ? (
          <section className="relative flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1">
            <div className="relative h-64 overflow-hidden sm:h-80 lg:h-[46rem]">
              {token && showMap ? (
                <Suspense fallback={<TrackStage round={picked} />}>
                  <ScheduleMap
                    token={token}
                    rounds={rounds}
                    status={status}
                    selected={picked.round}
                    onSelect={pick}
                    padding={
                      wide
                        ? { top: 40, bottom: 40, left: 420, right: 40 }
                        : { top: 30, bottom: 30, left: 30, right: 30 }
                    }
                  />
                </Suspense>
              ) : (
                <>
                  <TrackStage round={picked} />
                  {token ? (
                    <button
                      type="button"
                      onClick={() => setGlobeAsked(true)}
                      className="absolute right-3 bottom-3 flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface-1/90 px-3 text-sm font-semibold text-ink-1 backdrop-blur hover:bg-surface-2"
                      data-testid="schedule-load-globe"
                    >
                      <Globe size={16} aria-hidden />
                      {t('schedule.loadGlobe')}
                    </button>
                  ) : null}
                </>
              )}
            </div>

            <div className="relative order-3 p-3 lg:absolute lg:top-4 lg:left-4 lg:max-h-[44rem] lg:w-[24rem] lg:overflow-y-auto lg:p-0">
              <RoundPanel
                key={`${year}-${picked.round}`}
                year={year}
                round={picked}
                status={status(picked)}
                now={now}
                season={season.data}
                label={roundLabel(rounds, picked)}
              />
            </div>

            <div className="relative order-2 border-t border-line">
              <div className="flex items-center gap-2 px-3 pt-3 lg:px-4">
                <StepButton
                  label={t('schedule.previousRound')}
                  disabled={index <= 0}
                  onClick={() => pick(rounds[index - 1]!.round)}
                >
                  <ChevronLeft size={18} />
                </StepButton>
                <StepButton
                  label={t('schedule.nextRound')}
                  disabled={index < 0 || index >= rounds.length - 1}
                  onClick={() => pick(rounds[index + 1]!.round)}
                >
                  <ChevronRight size={18} />
                </StepButton>
              </div>
              <RoundStrip rounds={rounds} picked={picked.round} status={status} onPick={pick} />
            </div>
          </section>
        ) : null}

        {next ? (
          <NextSessionHero
            year={year}
            round={next.round}
            session={next.session}
            now={now}
            scheduleLink={false}
          />
        ) : null}
      </div>
    </div>
  );
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-full border border-line bg-surface-1/90 text-ink-1 backdrop-blur hover:bg-surface-2 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** The circuit's shape, north up. */
function CircuitOutline({
  outline,
  className = '',
  strokeWidth = 3,
}: {
  outline?: [number, number][];
  className?: string;
  strokeWidth?: number;
}) {
  if (!outline?.length) return null;
  const d = `M${outline.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
  return (
    <svg
      viewBox={`${-strokeWidth} ${-strokeWidth} ${100 + 2 * strokeWidth} ${100 + 2 * strokeWidth}`}
      className={className}
      aria-hidden
    >
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** The car's trail on the tilted circuit, as fractions of a lap, longest first: fainter further back. */
const TRAIL = [
  { length: 0.16, opacity: 0.22 },
  { length: 0.09, opacity: 0.45 },
  { length: 0.04, opacity: 0.9 },
] as const;
/** Seconds the car on the tilted circuit takes for a lap. */
const STAGE_LAP = 14;

/**
 * Without a map: the picked circuit laid out tilted, as if on the ground in front of you, over a
 * grid and its shadow, with a car lapping it. All CSS (dashes moving along the line), so phones
 * keep it at no cost to speak of; with reduced motion the car waits on the start line.
 */
function TrackStage({ round }: { round: ScheduleRound }) {
  const outline = round.outline;
  const d = outline?.length ? `M${outline.map(([x, y]) => `${x} ${y}`).join('L')}Z` : undefined;
  const head = TRAIL[0].length;
  const stroke = (extra: Record<string, unknown>) => ({
    d,
    fill: 'none',
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
    ...extra,
  });
  return (
    <div className="absolute inset-0" data-testid="schedule-stage">
      <div aria-hidden className="speed-lines pointer-events-none absolute inset-y-0 right-0 w-2/3" />
      <div className="track-stage absolute inset-0 flex items-center justify-center overflow-hidden p-4 lg:pl-[25rem]">
        {d ? (
          <div
            aria-hidden
            className="track-stage-ground relative aspect-square h-[135%] max-h-[40rem] max-w-[120%] shrink-0"
            style={{ ['--lap' as string]: `${STAGE_LAP}s` }}
          >
            <div className="track-stage-grid absolute -inset-[12%]" />
            <svg viewBox="-6 -6 112 112" className="absolute inset-0 h-full w-full text-ink-1">
              <path {...stroke({ stroke: 'rgb(0 0 0 / 0.35)', strokeWidth: 5 })} />
            </svg>
            <svg
              viewBox="-6 -6 112 112"
              className="absolute inset-0 h-full w-full text-ink-1"
              style={{ transform: 'translateZ(14px)' }}
              data-testid="schedule-stage-track"
            >
              <path {...stroke({ stroke: 'var(--surface-1)', strokeWidth: 4.6 })} />
              <path {...stroke({ stroke: 'currentColor', strokeWidth: 2 })} />
              {TRAIL.map(({ length, opacity }) => (
                <path
                  key={length}
                  {...stroke({
                    stroke: 'var(--accent)',
                    strokeWidth: 2.4,
                    strokeOpacity: opacity,
                    pathLength: 1,
                    strokeDasharray: `${length} ${1 - length}`,
                  })}
                  className="track-stage-car track-stage-trail"
                  style={{ ['--lag' as string]: `${-(head - length) * STAGE_LAP}s` }}
                />
              ))}
              <path
                {...stroke({
                  stroke: 'var(--accent)',
                  strokeOpacity: 0.35,
                  strokeWidth: 7,
                  pathLength: 1,
                  strokeDasharray: '0.0001 0.9999',
                })}
                className="track-stage-car"
                style={{ ['--lag' as string]: `${-head * STAGE_LAP}s` }}
              />
              <path
                {...stroke({
                  stroke: '#fff',
                  strokeWidth: 3.6,
                  pathLength: 1,
                  strokeDasharray: '0.0001 0.9999',
                })}
                className="track-stage-car"
                style={{ ['--lag' as string]: `${-head * STAGE_LAP}s` }}
                data-testid="schedule-stage-car"
              />
            </svg>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<RoundStatus, string> = {
  done: 'bg-s-good/15 text-s-good',
  live: 'bg-accent text-white',
  next: 'bg-accent text-white',
  upcoming: 'bg-surface-3 text-ink-2',
};

function StatusBadge({ status }: { status: RoundStatus }) {
  const { t } = useTranslation();
  return (
    <span
      className={`rounded-sm px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide uppercase ${STATUS_STYLE[status]}`}
    >
      {t(`schedule.status.${status}`)}
    </span>
  );
}

function SprintBadge() {
  const { t } = useTranslation();
  return (
    <span className="rounded-sm border border-line px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-ink-2 uppercase">
      {t('schedule.session.Sprint')}
    </span>
  );
}

function Flag({ country, className = '' }: { country: string; className?: string }) {
  const src = countryFlag(country, 80);
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={`shrink-0 rounded-[3px] object-cover ring-1 ring-black/15 ${className}`}
      onError={(e) => (e.currentTarget.style.display = 'none')}
    />
  );
}

const isSprint = (r: ScheduleRound) => r.sessions.some((s) => s.kind === 'sprint');

/** A weekend's name in short: its country, or its town where the country has more than one. */
export const roundLabel = (rounds: readonly ScheduleRound[], r: ScheduleRound) =>
  rounds.filter((x) => x.country === r.country).length > 1 ? r.locality : r.country;

/** Every weekend of the season to pick from, the picked one kept in view. */
function RoundStrip({
  rounds,
  picked,
  status,
  onPick,
}: {
  rounds: ScheduleRound[];
  picked: number;
  status: (r: ScheduleRound) => RoundStatus;
  onPick: (round: number) => void;
}) {
  const { t } = useTranslation();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = list.current;
    const el = ol?.querySelector<HTMLElement>(`[data-round="${picked}"]`);
    if (!ol || !el) return;
    // Scroll the strip only, never the page.
    ol.scrollTo({ left: el.offsetLeft - (ol.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  }, [picked, rounds.length]);
  return (
    <ol
      ref={list}
      className="relative flex snap-x gap-3 overflow-x-auto scroll-smooth p-3 [scrollbar-width:thin] lg:px-4 lg:pb-4"
      data-testid="schedule-strip"
    >
      {rounds.map((r) => {
        const on = r.round === picked;
        const st = status(r);
        return (
          <li key={r.round} data-round={r.round} className="snap-center">
            <button
              type="button"
              onClick={() => onPick(r.round)}
              aria-pressed={on}
              className={`flex h-full w-72 items-center gap-3 rounded-panel border p-3.5 text-left backdrop-blur transition-colors ${
                on ? 'border-accent bg-surface-1' : 'border-line bg-surface-1/85 hover:bg-surface-2'
              }`}
              data-testid="schedule-round"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-sm border border-line px-1.5 py-0.5 font-wide text-[0.625rem] font-semibold">
                    {t('schedule.roundShort', { round: r.round })}
                  </span>
                  {isSprint(r) ? <SprintBadge /> : null}
                  <StatusBadge status={st} />
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Flag country={r.country} className="h-4 w-6" />
                  <span className="truncate font-display text-xl leading-none font-extrabold">
                    {roundLabel(rounds, r)}
                  </span>
                </div>
                <div className="mt-1.5 text-xs text-ink-3 tabular">
                  {dateSpan(r.sessions.map((s) => s.start))}
                </div>
              </div>
              <CircuitOutline
                outline={r.outline}
                className={`size-16 shrink-0 ${on ? 'text-ink-1' : 'text-ink-3'}`}
                strokeWidth={2.5}
              />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The weekend picked: where, what kind, its sessions and forecast, and its podium once done. */
function RoundPanel({
  year,
  round: r,
  status,
  now,
  season,
  label,
}: {
  year: number;
  round: ScheduleRound;
  status: RoundStatus;
  now: number;
  season?: SeasonResponse;
  label: string;
}) {
  const { t } = useTranslation();
  const [trackTime, setTrackTime] = useState(false);
  const weather = useRoundWeather(year, r.round, forecastDue(r, now));
  const forecast = new Map(weather.data?.sessions.map((s) => [s.name, s.forecast]));
  const zone = trackTime ? r.timeZone : undefined;
  const offset = r.timeZone
    ? formatDate(r.sessions.at(-1)?.start, { timeZone: r.timeZone, timeZoneName: 'shortOffset' })
        .split(' ')
        .at(-1)
    : undefined;
  const hot = status === 'next' || status === 'live';
  return (
    <section
      className="relative overflow-hidden rounded-panel border border-line bg-surface-1/95 shadow-lg backdrop-blur"
      data-testid="schedule-panel"
    >
      {hot ? <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-accent" /> : null}
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center gap-2 font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
          <span>{t('replays.round', { round: r.round })}</span>
          <StatusBadge status={status} />
          {isSprint(r) ? <SprintBadge /> : null}
        </div>
        <div className="mt-2.5 flex items-center gap-2.5">
          <Flag country={r.country} className="h-6 w-9" />
          <h2 className="min-w-0 truncate font-display text-3xl leading-none font-extrabold">{label}</h2>
        </div>
        <p className="mt-1.5 truncate text-sm font-semibold">{r.name}</p>
        <p className="truncate text-xs text-ink-3">{r.circuit}</p>
      </div>

      <dl className="mx-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-md bg-surface-2 p-3 text-sm">
        <Fact label={t('schedule.weekend')}>{dateSpan(r.sessions.map((s) => s.start))}</Fact>
        <Fact label={t('schedule.location')}>{place(r.locality, r.country)}</Fact>
        <Fact label={t('schedule.format')}>
          {isSprint(r) ? t('schedule.sprintWeekend') : t('schedule.standardWeekend')}
        </Fact>
        {offset ? <Fact label={t('schedule.trackZone')}>{offset.replace('GMT', 'UTC')}</Fact> : null}
      </dl>

      <div className="px-4 pt-3 pb-3">
        <div className="mb-1.5 flex items-center gap-2">
          <h3 className="flex-1 font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('schedule.weekendSchedule')}
          </h3>
          {r.timeZone ? (
            <div className="flex rounded-full border border-line p-0.5 text-xs font-semibold" role="group">
              {[false, true].map((track) => (
                <button
                  key={String(track)}
                  type="button"
                  aria-pressed={trackTime === track}
                  onClick={() => setTrackTime(track)}
                  className={`rounded-full px-2.5 py-1 ${trackTime === track ? 'bg-surface-3 text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}
                >
                  {track ? t('schedule.trackTime') : t('schedule.yourTime')}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <ul className="flex flex-col gap-0.5 text-sm" data-testid="schedule-sessions">
          {r.sessions.map((s) => {
            const over = Date.parse(s.start) + sessionLength(s) < now;
            const f = over ? undefined : forecast.get(s.name);
            const race = s.kind === 'race';
            return (
              <li
                key={s.name}
                className={`rounded-md px-2 py-1 ${race ? 'bg-accent/12 font-bold' : ''} ${over && !race ? 'text-ink-3' : ''}`}
              >
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    {t(`schedule.session.${s.name}`, { defaultValue: s.name })}
                  </span>
                  <span className="text-xs text-ink-3 tabular">
                    {formatDate(s.start, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      timeZone: zone,
                    })}
                  </span>
                  <span className="w-12 text-right tabular">
                    {formatDate(s.start, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
                  </span>
                </div>
                {f ? (
                  <div className="text-xs font-normal">
                    <ForecastLine hour={f} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {weather.data?.sessions.some((s) => s.forecast) ? (
          <div className="mt-1 text-right">
            <WeatherAttribution />
          </div>
        ) : null}
      </div>

      {status === 'done' ? <Podium year={year} round={r} season={season} /> : null}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">{label}</dt>
      <dd className="truncate font-semibold">{children}</dd>
    </div>
  );
}

/** A weekend done: its podium in the team colours, and its results and replays. */
function Podium({ year, round: r, season }: { year: number; round: ScheduleRound; season?: SeasonResponse }) {
  const { t } = useTranslation();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const result = season?.rounds.find((x) => x.round === r.round);
  const driver = (id: string) => season?.drivers.find((d) => d.id === id);
  const color = (id: string) => {
    const team = result?.race[id]?.team;
    return season?.teams.find((x) => x.id === team || x.name === team)?.color ?? driver(id)?.color;
  };
  return (
    <>
      <div className="border-t border-line px-4 py-3">
        <h3 className="mb-2 font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
          {t('schedule.podium')}
        </h3>
        {spoilerFree ? (
          <p className="text-sm text-ink-3">{t('spoiler.hidden')}</p>
        ) : result?.podium.length ? (
          <ol className="flex flex-col gap-1.5" data-testid="round-podium">
            {result.podium.slice(0, 3).map((id, i) => {
              const d = driver(id);
              return (
                <li key={id} className="flex items-center gap-2.5 text-sm">
                  <span className="w-4 font-display font-black tabular">{i + 1}</span>
                  <span
                    aria-hidden
                    className="h-4 w-1 rounded-sm"
                    style={{ background: color(id) ?? 'var(--ink-3)' }}
                  />
                  <span className="font-bold">{d?.code ?? id}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{d?.name}</span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-ink-3">{t('schedule.noPodium')}</p>
        )}
      </div>
      <div className="flex border-t border-line text-sm font-semibold">
        <Link
          to={`/results/${year}/${r.round}`}
          className="flex flex-1 items-center justify-between px-4 py-2.5 hover:bg-surface-2"
        >
          {t('schedule.results')}
          <ChevronRight size={15} className="text-ink-3" />
        </Link>
        <Link
          to={`/replays?year=${year}`}
          className="flex flex-1 items-center justify-between border-l border-line px-4 py-2.5 hover:bg-surface-2"
        >
          {t('nav.replays')}
          <ChevronRight size={15} className="text-ink-3" />
        </Link>
      </div>
    </>
  );
}

export function YearSelect({
  year,
  onChange,
  from,
}: {
  year: number;
  onChange: (y: number) => void;
  from: number;
}) {
  const { t } = useTranslation();
  const thisYear = new Date().getFullYear();
  return (
    <label className="ml-auto flex items-center gap-2 text-sm text-ink-2">
      {t('replays.season')}
      <PillSelect value={year} onChange={(e) => onChange(Number(e.target.value))} selectClassName="text-sm">
        {Array.from({ length: thisYear - from + 1 }, (_, i) => thisYear - i).map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </PillSelect>
    </label>
  );
}
