// The next session: when, the weather, a countdown and the rest of its weekend (Home, Schedule).

import type { ScheduleRound, ScheduleSession } from '@gapline/core';
import { Bell, BellRing, CalendarDays, Radio } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRoundWeather } from '../../lib/data/api';
import { formatDate } from '../../lib/ui/format';
import { chooseLiveSource } from '../../lib/data/game';
import { forecastDue, sessionLength, splitDuration } from '../../lib/data/schedule';
import { useSettings } from '../../lib/ui/settings';
import { PillLink } from '../ui/PageSection';
import { ForecastLine } from '../ui/WeatherIcon';

/** The next session: when, the weather, a countdown and the rest of its weekend. */
export function NextSessionHero({
  year,
  round,
  session,
  now,
  scheduleLink = true,
}: {
  year: number;
  round: ScheduleRound;
  session: ScheduleSession;
  now: number;
  /** A link to the whole calendar (not on the calendar itself). */
  scheduleLink?: boolean;
}) {
  const { t } = useTranslation();
  const due = forecastDue(round, now);
  const weather = useRoundWeather(year, round.round, due);
  const forecast = weather.data?.sessions.find((s) => s.name === session.name)?.forecast;
  const reminded = useSettings((s) => s.pushEnabled && s.reminderKinds.includes(session.kind));
  const start = Date.parse(session.start);
  const running = start <= now;
  const name = (s: ScheduleSession) => t(`schedule.session.${s.name}`, { defaultValue: s.name });
  return (
    <section
      className="relative overflow-hidden rounded-panel border border-line bg-surface-1 p-5 md:p-6"
      data-testid="next-session"
    >
      <div aria-hidden className="speed-lines pointer-events-none absolute inset-y-0 right-0 w-1/2" />
      <div className="relative flex flex-col gap-5 md:flex-row md:items-end">
        <div className="min-w-0 flex-1">
          <div className="font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
            {running ? t('schedule.now') : t('schedule.next')} · {t('replays.round', { round: round.round })}
          </div>
          <h2 className="mt-1.5 font-display text-3xl leading-none font-extrabold md:text-4xl">
            {round.name}
          </h2>
          <p className="mt-1 text-ink-2">
            {name(session)} ·{' '}
            {formatDate(start, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
          {forecast ? (
            <p className="mt-1 text-sm" data-testid="next-forecast">
              <ForecastLine hour={forecast} detail />
            </p>
          ) : due && weather.isPending ? (
            // The forecast's line, kept while it loads, so the buttons under it don't jump.
            <p className="mt-1 h-6" aria-hidden />
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {running ? (
              <PillLink to="/" primary onClick={() => chooseLiveSource('f1')}>
                <Radio size={14} /> {t('schedule.watchLive')}
              </PillLink>
            ) : (
              <PillLink to="/settings#notifications" primary={!reminded}>
                {reminded ? <BellRing size={14} /> : <Bell size={14} />}
                {reminded ? t('home.reminderOn') : t('home.remind')}
              </PillLink>
            )}
            {scheduleLink ? (
              <PillLink to={`/schedule?year=${year}`}>
                <CalendarDays size={14} /> {t('home.fullSchedule')}
              </PillLink>
            ) : null}
          </div>
        </div>
        {running ? null : <Countdown to={start} now={now} />}
      </div>
      <ul className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {round.sessions.map((s) => {
          const over = Date.parse(s.start) + sessionLength(s) < now;
          return (
            <li
              key={s.name}
              className={`rounded-lg border px-3 py-2 text-sm ${s === session ? 'border-accent bg-surface-3' : 'border-line bg-surface-2'} ${over ? 'opacity-70' : ''}`}
            >
              <div className={`text-xs ${s.kind === 'race' ? 'font-semibold text-ink-1' : 'text-ink-2'}`}>
                {name(s)}
              </div>
              <div className="tabular">
                {formatDate(s.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Countdown({
  to,
  now,
  light,
}: {
  to: number;
  now: number;
  /** On a coloured card. */
  light?: boolean;
}) {
  const { t } = useTranslation();
  const { d, h, m, s } = splitDuration(to - now);
  const parts: [number, string][] = [
    [d, t('home.days')],
    [h, t('home.hours')],
    [m, t('home.minutes')],
    [s, t('home.seconds')],
  ];
  return (
    <div className="grid grid-cols-4 gap-2 md:flex" role="timer" data-testid="countdown">
      {parts.map(([n, unit]) => (
        <div
          key={unit}
          className={`rounded-lg border py-2 text-center md:w-16 ${light ? 'border-white/15 bg-black/25' : 'border-line bg-surface-2'}`}
        >
          <div className="font-display text-2xl font-bold tabular">{String(n).padStart(2, '0')}</div>
          <div
            className={`text-[0.6875rem] tracking-wide uppercase ${light ? 'text-white/75' : 'text-ink-3'}`}
          >
            {unit}
          </div>
        </div>
      ))}
    </div>
  );
}
