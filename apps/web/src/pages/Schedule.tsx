import type { ScheduleRound, ScheduleSession } from '@f1dash/core';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { useSchedule } from '../lib/api';
import { formatDate, locale } from '../lib/format';
import { useWallNow } from '../lib/hooks';

export function Schedule() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('year')) || thisYear;
  const { data, isLoading, error } = useSchedule(year);
  const now = useWallNow(1000);

  const all = (data?.rounds ?? []).flatMap((r) => r.sessions.map((s) => ({ r, s })));
  const next = all.find(({ s }) => Date.parse(s.start) + sessionLength(s) > now);
  const currentRound = next?.r.round;

  return (
    <div className="mx-auto max-w-5xl p-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t('schedule.title')}</h1>
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1950} />
      </div>

      {next ? <NextSession round={next.r} session={next.s} now={now} /> : null}
      {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}

      <ol className="flex flex-col gap-2" data-testid="schedule">
        {data?.rounds.map((r) => {
          const race = r.sessions.find((s) => s.kind === 'race');
          const past = race ? Date.parse(race.start) + 3 * 3600_000 < now : false;
          return (
            <li
              key={r.round}
              className={`rounded-lg border bg-surface-1 p-3 ${r.round === currentRound ? 'border-accent' : 'border-line'} ${past ? 'opacity-80' : ''}`}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xs font-semibold text-ink-3 tabular">
                  {t('replays.round', { round: r.round })}
                </span>
                <h2 className="font-semibold">{r.name}</h2>
                <span className="text-xs text-ink-2">{[r.circuit, r.locality, r.country].join(' · ')}</span>
                <span className="ml-auto flex gap-3 text-xs">
                  {past ? (
                    <>
                      <Link
                        to={`/results/${year}/${r.round}`}
                        className="text-ink-2 underline-offset-2 hover:underline"
                      >
                        {t('schedule.results')}
                      </Link>
                      <Link
                        to={`/replays?year=${year}`}
                        className="text-ink-2 underline-offset-2 hover:underline"
                      >
                        {t('nav.replays')}
                      </Link>
                    </>
                  ) : null}
                </span>
              </div>
              <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3 lg:grid-cols-5">
                {r.sessions.map((s) => (
                  <li
                    key={s.name}
                    className={Date.parse(s.start) + sessionLength(s) < now ? 'text-ink-3' : ''}
                  >
                    <div
                      className={`text-xs ${s.kind === 'race' ? 'font-semibold text-ink-1' : 'text-ink-2'}`}
                    >
                      {t(`schedule.session.${s.name}`, { defaultValue: s.name })}
                    </div>
                    <div className="tabular">
                      {formatDate(s.start, {
                        weekday: 'short',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const sessionLength = (s: ScheduleSession) => (s.kind === 'race' ? 2 * 3600_000 : 3600_000);

function NextSession({
  round,
  session,
  now,
}: {
  round: ScheduleRound;
  session: ScheduleSession;
  now: number;
}) {
  const { t } = useTranslation();
  const start = Date.parse(session.start);
  const diff = start - now;
  const running = diff <= 0;
  const d = Math.floor(diff / 86400_000);
  const h = Math.floor((diff % 86400_000) / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <section
      className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface-1 p-4"
      data-testid="next-session"
    >
      <div>
        <div className="text-xs font-medium tracking-wide text-ink-3 uppercase">
          {running ? t('schedule.now') : t('schedule.next')}
        </div>
        <div className="text-lg font-semibold">
          {round.name} · {t(`schedule.session.${session.name}`, { defaultValue: session.name })}
        </div>
        <div className="text-sm text-ink-2">
          {new Intl.DateTimeFormat(locale(), { dateStyle: 'full', timeStyle: 'short' }).format(start)}
        </div>
      </div>
      <div className="ml-auto text-right">
        {running ? (
          <Link to="/" className="rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white">
            {t('schedule.watchLive')}
          </Link>
        ) : (
          <div className="text-3xl font-semibold tabular">
            {d > 0 ? `${d}${t('schedule.daysShort')} ` : ''}
            {pad(h)}:{pad(m)}:{pad(s)}
          </div>
        )}
      </div>
    </section>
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
      <select
        value={year}
        onChange={(e) => onChange(Number(e.target.value))}
        className="rounded-md border border-line bg-surface-2 px-2 py-1 text-ink-1"
      >
        {Array.from({ length: thisYear - from + 1 }, (_, i) => thisYear - i).map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </label>
  );
}
