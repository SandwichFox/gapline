// The start page: the next session with a countdown, the last race, the championship and the
// sessions stored on this server. The app opens here unless something is live (see App.tsx).

import type { ScheduleRound, ScheduleSession } from '@f1dash/core';
import { Bell, BellRing, CalendarDays, Gamepad2, Play, Radio } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PodiumCards } from '../components/PodiumCards';
import { ForecastLine } from '../components/WeatherIcon';
import {
  useCatalog,
  useResults,
  useRoundWeather,
  useSchedule,
  useServerStatus,
  useStandings,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { chooseLiveSource, useGameSessions } from '../lib/game';
import { useWallNow } from '../lib/hooks';
import { forecastDue, lastRace, nextSession, sessionLength, splitDuration } from '../lib/schedule';
import { useSettings } from '../lib/settings';

export function Home() {
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  const now = useWallNow(1000);
  const status = useServerStatus().data;
  const schedule = useSchedule(year);
  const rounds = schedule.data?.rounds ?? [];
  // Once the season is over, the next one's first weekend (when its calendar is out).
  const thisYear = nextSession(rounds, now);
  const following = useSchedule(year + 1, Boolean(schedule.data) && !thisYear);
  const next = thisYear ?? nextSession(following.data?.rounds ?? [], now);
  // The live session, unless the next session is already shown as on.
  const live = status?.onAir && !(next && Date.parse(next.session.start) <= now) ? status.liveSession : null;

  return (
    // As formula1.com's home page: what is on or next first, then sections under big headings.
    <div className="page flex flex-col gap-12" data-testid="home">
      <div className="flex flex-col gap-4">
        {status?.game?.receiving ? (
          <OnNow
            icon={<Gamepad2 size={18} />}
            text={t('home.gameOn')}
            action={t('home.watchGame')}
            source="game"
            testId="home-game"
          />
        ) : null}
        {live ? (
          <OnNow
            icon={<Radio size={18} />}
            text={`${t('schedule.now')}: ${live.meetingName} – ${t(`schedule.session.${live.sessionName}`, { defaultValue: live.sessionName })}`}
            action={t('schedule.watchLive')}
            source="f1"
            testId="home-live"
          />
        ) : null}
        {next ? (
          <Hero year={thisYear ? year : year + 1} round={next.round} session={next.session} now={now} />
        ) : schedule.data && !following.isFetching ? (
          <section className="rounded-panel border border-line bg-surface-1 p-5 md:p-6">
            <h2 className="text-xl font-semibold">{t('home.seasonOver', { year })}</h2>
            <p className="mt-1 text-sm text-ink-2">{t('home.seasonOverHint')}</p>
          </section>
        ) : null}
        {schedule.error ? (
          <p className="text-s-critical">{t('common.error', { message: schedule.error.message })}</p>
        ) : null}
      </div>
      <Sessions year={year} />
      <LastRace year={year} round={lastRace(rounds, now)} loading={schedule.isPending} />
      <Season year={year} />
    </div>
  );
}

/** Something is live on this server (F1's live timing or the game): one tap to watch it. */
function OnNow({
  icon,
  text,
  action,
  source,
  testId,
}: {
  icon: ReactNode;
  text: string;
  action: string;
  source: 'f1' | 'game';
  testId: string;
}) {
  return (
    <section
      className="flex flex-wrap items-center gap-3 rounded-panel border border-accent bg-surface-1 px-4 py-3"
      data-testid={testId}
    >
      <span className="text-accent">{icon}</span>
      <span className="min-w-0 flex-1 font-medium">{text}</span>
      <Button to="/" primary onClick={() => chooseLiveSource(source)}>
        <Play size={14} /> {action}
      </Button>
    </section>
  );
}

/** The next session: when, the weather, a countdown and the rest of its weekend. */
function Hero({
  year,
  round,
  session,
  now,
}: {
  year: number;
  round: ScheduleRound;
  session: ScheduleSession;
  now: number;
}) {
  const { t } = useTranslation();
  const weather = useRoundWeather(year, round.round, forecastDue(round, now));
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
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {running ? (
              <Button to="/" primary onClick={() => chooseLiveSource('f1')}>
                <Radio size={14} /> {t('schedule.watchLive')}
              </Button>
            ) : (
              <Button to="/settings#notifications" primary={!reminded}>
                {reminded ? <BellRing size={14} /> : <Bell size={14} />}
                {reminded ? t('home.reminderOn') : t('home.remind')}
              </Button>
            )}
            <Button to={`/schedule?year=${year}`}>
              <CalendarDays size={14} /> {t('home.fullSchedule')}
            </Button>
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
              className={`rounded-lg border px-3 py-2 text-sm ${s === session ? 'border-accent bg-surface-3' : 'border-line bg-surface-2'} ${over ? 'opacity-60' : ''}`}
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

function Countdown({ to, now }: { to: number; now: number }) {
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
        <div key={unit} className="rounded-lg border border-line bg-surface-2 py-2 text-center md:w-16">
          <div className="font-display text-2xl font-bold tabular">{String(n).padStart(2, '0')}</div>
          <div className="text-[0.6875rem] tracking-wide text-ink-3 uppercase">{unit}</div>
        </div>
      ))}
    </div>
  );
}

/** The podium of the last race, with its replay. */
function LastRace({ year, round, loading }: { year: number; round?: ScheduleRound; loading: boolean }) {
  const { t } = useTranslation();
  const results = useResults(year, round?.round ?? 0, round !== undefined);
  const catalog = useCatalog(year);
  const replay = catalog.data?.meetings
    .find((m) => m.round === round?.round)
    ?.sessions.find((s) => s.kind === 'race' && s.replayable);
  const race = round?.sessions.find((s) => s.kind === 'race');
  return (
    <Section
      title={t('home.lastRace')}
      note={
        round ? `${round.name} · ${formatDate(race?.start, { day: '2-digit', month: 'short' })}` : undefined
      }
      more={
        round ? <MoreLink to={`/results/${year}/${round.round}`}>{t('schedule.results')}</MoreLink> : null
      }
      testId="last-race"
    >
      {round ? (
        <>
          <div className="overflow-x-auto rounded-panel border border-line bg-surface-1 px-2">
            <table className="f1-table w-full text-sm tabular">
              <thead>
                <tr>
                  <th className="w-12 px-3 text-left">{t('tower.pos')}</th>
                  <th className="px-3 text-left">{t('tower.driver')}</th>
                  <th className="px-3 text-left max-sm:hidden">{t('pits.team')}</th>
                  <th className="px-3 text-right">{t('results.time')}</th>
                </tr>
              </thead>
              <tbody>
                {(results.data?.race.slice(0, 3) ?? []).map((r) => (
                  <tr key={r.code}>
                    <td className="px-3">{r.position}</td>
                    <td className="px-3">
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: r.color ?? 'var(--ink-3)' }}
                        />
                        <span className="font-semibold">{r.name}</span>
                      </span>
                    </td>
                    <td className="px-3 text-ink-2 max-sm:hidden">{r.team}</td>
                    <td className="px-3 text-right">{r.time ?? r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {replay ? (
            <div className="mt-4">
              <Button to={`/replays/${replay.id}`} primary>
                <Play size={14} /> {t('home.watchReplay')}
              </Button>
            </div>
          ) : null}
        </>
      ) : loading ? null : (
        <p className="text-sm text-ink-3">{t('home.noRace')}</p>
      )}
    </Section>
  );
}

/**
 * The championship as formula1.com's home page has it: under the racing line, the top three as
 * cards in their team's colours and the first six in a table, drivers or teams.
 */
function Season({ year }: { year: number }) {
  const { t } = useTranslation();
  const { data } = useStandings(year);
  const [of, setOf] = useState<'drivers' | 'teams'>('drivers');
  const rows = (of === 'drivers' ? data?.drivers : data?.constructors) ?? [];
  return (
    <section className="flex flex-col gap-4" data-testid="championship">
      <div className="racing-line" aria-hidden />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <h2 className="section-title">{t('home.seasonHeading', { year })}</h2>
        <div className="seg flex" role="tablist">
          {(['drivers', 'teams'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={of === k}
              onClick={() => setOf(k)}
              className="py-1 text-sm"
            >
              {t(`home.${k}`)}
            </button>
          ))}
        </div>
        {data?.round ? (
          <span className="ml-auto text-xs text-ink-3">
            {t('standings.afterRound', { round: data.round })}
          </span>
        ) : null}
      </div>
      {rows.length ? (
        <>
          <PodiumCards rows={rows} />
          <div className="overflow-x-auto rounded-panel border border-line bg-surface-1 px-2">
            <table className="f1-table w-full text-sm tabular">
              <thead>
                <tr>
                  <th className="w-12 px-3 text-left">{t('tower.pos')}</th>
                  <th className="px-3 text-left">{of === 'drivers' ? t('tower.driver') : t('home.teams')}</th>
                  {of === 'drivers' ? (
                    <th className="px-3 text-left max-sm:hidden">{t('pits.team')}</th>
                  ) : null}
                  <th className="px-3 text-right">{t('home.pts')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 6).map((r) => (
                  <tr key={r.name}>
                    <td className="px-3">{r.positionText}</td>
                    <td className="px-3">
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: r.color ?? 'var(--ink-3)' }}
                        />
                        <span className="font-semibold">{r.name}</span>
                      </span>
                    </td>
                    {of === 'drivers' ? <td className="px-3 text-ink-2 max-sm:hidden">{r.team}</td> : null}
                    <td className="px-3 text-right font-semibold">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-center">
            <Button to={`/standings?year=${year}`}>{t('home.fullStandings')}</Button>
          </div>
        </>
      ) : data ? (
        <p className="text-sm text-ink-3">{t('home.noStandings')}</p>
      ) : null}
    </section>
  );
}

/** The latest sessions stored on this server: F1 25 races and replays opened before. */
function Sessions({ year }: { year: number }) {
  const { t } = useTranslation();
  const catalog = useCatalog(year);
  const games = useGameSessions();
  const stored = (catalog.data?.meetings ?? []).flatMap((m) => m.sessions.filter((s) => s.prepared));
  const items = [
    ...(games.data ?? []).map((s) => ({ ...s, game: true })),
    ...stored.map((s) => ({ ...s, game: false })),
  ]
    .sort((a, b) => Date.parse(b.start ?? '') - Date.parse(a.start ?? ''))
    .slice(0, 5);
  return (
    <Section
      title={t('home.sessions')}
      more={<MoreLink to="/replays">{t('home.allReplays')}</MoreLink>}
      testId="recent-sessions"
    >
      {items.length ? (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-5">
          {items.map((s) => (
            <li key={s.id}>
              <Link to={`/replays/${s.id}`} className="group block">
                <span className="thumb relative block aspect-video overflow-hidden rounded-panel">
                  <span className="absolute top-2.5 left-2.5 rounded-sm bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-white uppercase">
                    {s.game ? 'F1 25' : t('header.replay')}
                  </span>
                  <span className="absolute bottom-2.5 left-2.5 grid size-8 place-items-center rounded-full border-2 border-white text-white">
                    {s.game ? <Gamepad2 size={14} /> : <Play size={13} />}
                  </span>
                </span>
                <span className="mt-2.5 block font-semibold leading-snug group-hover:underline">
                  {s.meetingName}
                </span>
                <span className="mt-0.5 block text-xs text-ink-3">
                  {t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName })} ·{' '}
                  {formatDate(s.start, { day: '2-digit', month: 'short' })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : catalog.data && !games.isPending ? (
        <p className="text-sm text-ink-3">{t('home.noSessions')}</p>
      ) : null}
    </Section>
  );
}

/** A section of the page under a big heading, as formula1.com's, with a link to more at its end. */
function Section({
  title,
  note,
  more,
  testId,
  children,
}: {
  title: string;
  note?: string;
  more?: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0" data-testid={testId}>
      <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-1">
        <h2 className="section-title">{title}</h2>
        {note ? <span className="text-sm text-ink-2">{note}</span> : null}
        {more ? <span className="ml-auto">{more}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** "View all", as formula1.com's sections end their heading. */
function MoreLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-sm font-bold whitespace-nowrap hover:underline">
      {children}
    </Link>
  );
}

function Button({
  to,
  primary,
  onClick,
  children,
}: {
  to: string;
  primary?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-4 py-1.5 text-sm font-bold ${primary ? 'border-accent bg-accent text-white' : 'border-ink-1 text-ink-1 hover:bg-ink-1 hover:text-page'}`}
    >
      {children}
    </Link>
  );
}
