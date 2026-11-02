import { useSettings } from '../lib/settings';
// The season's calendar, as formula1.com's: the next session with its countdown, then the
// weekends still to come as cards with their sessions (and the forecast once it is out), then the
// weekends done with their podium, the latest first.

import type { ScheduleRound, SeasonResponse } from '@gapline/core';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { NextSessionHero } from '../components/NextSession';
import { Section } from '../components/PageSection';
import { PillSelect } from '../components/PillSelect';
import { TopBar } from '../components/TopBar';
import { ForecastLine, WeatherAttribution } from '../components/WeatherIcon';
import { useRoundWeather, useSchedule, useSeason } from '../lib/api';
import { dateSpan, formatDate, place } from '../lib/format';
import { useWallNow } from '../lib/hooks';
import { forecastDue, nextSession, sessionLength } from '../lib/schedule';

/** How long after a race starts its weekend counts as done (ms). */
const RACE_DONE_MS = 3 * 3600_000;

export function Schedule() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('year')) || thisYear;
  const { data, isLoading, error } = useSchedule(year);
  const season = useSeason(year);
  const now = useWallNow(1000);

  const rounds = data?.rounds ?? [];
  const next = nextSession(rounds, now);
  const done = (r: ScheduleRound) => {
    const last = r.sessions.at(-1);
    return last ? Date.parse(last.start) + RACE_DONE_MS < now : false;
  };
  const ahead = rounds.filter((r) => !done(r));
  const behind = rounds.filter(done).reverse();

  return (
    <div className="page">
      <TopBar title={t('schedule.title')} className="mb-4">
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1950} />
      </TopBar>

      <div className="flex flex-col gap-12" data-testid="schedule">
        {next ? (
          <NextSessionHero
            year={year}
            round={next.round}
            session={next.session}
            now={now}
            scheduleLink={false}
          />
        ) : null}
        {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
        {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}

        {ahead.length ? (
          <Section
            title={t('schedule.comingUp')}
            note={t('schedule.toGo', { count: ahead.length })}
            testId="schedule-ahead"
          >
            <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {ahead.map((r) => (
                <UpcomingRound
                  key={r.round}
                  year={year}
                  round={r}
                  now={now}
                  next={r.round === next?.round.round}
                />
              ))}
            </ol>
          </Section>
        ) : null}

        {behind.length ? (
          <Section title={t('schedule.resultsTitle')} testId="schedule-done">
            <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {behind.map((r) => (
                <FinishedRound key={r.round} year={year} round={r} season={season.data} />
              ))}
            </ol>
          </Section>
        ) : null}
      </div>
    </div>
  );
}

/** The top of a weekend's card: round and dates, the country big, the Grand Prix and circuit. */
function RoundHead({ round: r, badge }: { round: ScheduleRound; badge?: ReactNode }) {
  const { t } = useTranslation();
  const sprint = r.sessions.some((s) => s.kind === 'sprint');
  return (
    <div className="px-4 pt-4 pb-3">
      <div className="flex items-baseline gap-2 font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
        <span>{t('replays.round', { round: r.round })}</span>
        <span className="ml-auto tabular">{dateSpan(r.sessions.map((s) => s.start))}</span>
      </div>
      <div className="mt-2 flex items-start gap-2">
        <h3 className="min-w-0 flex-1 font-display text-2xl leading-none font-extrabold">{r.country}</h3>
        {badge}
        {sprint ? (
          <span className="rounded-sm border border-line px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-ink-2 uppercase">
            {t('schedule.session.Sprint')}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 truncate text-sm font-semibold">{r.name}</p>
      <p className="truncate text-xs text-ink-3">{place(r.circuit, r.locality)}</p>
    </div>
  );
}

/** A weekend still to come: its sessions with the day and time, and the forecast once it is out. */
function UpcomingRound({
  year,
  round: r,
  now,
  next,
}: {
  year: number;
  round: ScheduleRound;
  now: number;
  next: boolean;
}) {
  const { t } = useTranslation();
  const weather = useRoundWeather(year, r.round, forecastDue(r, now));
  const forecast = new Map(weather.data?.sessions.map((s) => [s.name, s.forecast]));
  const started = r.sessions[0] ? Date.parse(r.sessions[0].start) <= now : false;
  return (
    <li
      className={`relative flex flex-col overflow-hidden rounded-panel border bg-surface-1 ${next ? 'border-accent' : 'border-line'}`}
      data-testid="schedule-round"
    >
      {next ? <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-accent" /> : null}
      <RoundHead
        round={r}
        badge={
          next ? (
            <span className="rounded-sm bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-white uppercase">
              {started ? t('schedule.thisWeekend') : t('schedule.upNext')}
            </span>
          ) : undefined
        }
      />
      <ul className="flex flex-col gap-1 border-t border-line px-4 py-3 text-sm">
        {r.sessions.map((s) => {
          const over = Date.parse(s.start) + sessionLength(s) < now;
          const f = over ? undefined : forecast.get(s.name);
          return (
            <li key={s.name} className={over ? 'text-ink-3' : ''}>
              <div className="flex items-baseline gap-2">
                <span className={`min-w-0 flex-1 truncate ${s.kind === 'race' ? 'font-bold' : ''}`}>
                  {t(`schedule.session.${s.name}`, { defaultValue: s.name })}
                </span>
                <span className={`tabular ${s.kind === 'race' ? 'font-bold' : 'text-ink-2'}`}>
                  {formatDate(s.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              {f ? (
                <div className="text-xs">
                  <ForecastLine hour={f} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {weather.data?.sessions.some((s) => s.forecast) ? (
        <div className="mt-auto px-4 pb-2 text-right">
          <WeatherAttribution />
        </div>
      ) : null}
    </li>
  );
}

/** A weekend done: its podium in the team colours, and its results and replays. */
function FinishedRound({
  year,
  round: r,
  season,
}: {
  year: number;
  round: ScheduleRound;
  season?: SeasonResponse;
}) {
  const { t } = useTranslation();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const result = season?.rounds.find((x) => x.round === r.round);
  const driver = (id: string) => season?.drivers.find((d) => d.id === id);
  const color = (id: string) => {
    const team = result?.race[id]?.team;
    return season?.teams.find((x) => x.id === team || x.name === team)?.color ?? driver(id)?.color;
  };
  return (
    <li
      className="flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1"
      data-testid="schedule-round"
    >
      <RoundHead round={r} />
      <div className="mt-auto border-t border-line px-4 py-3">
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
    </li>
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
