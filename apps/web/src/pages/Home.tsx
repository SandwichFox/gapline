// The start page: the next session with a countdown, the last race, the championship and the
// sessions stored on this server. The app opens here unless something is live (see App.tsx).

import type { ResultRow, ScheduleRound, ScheduleSession, StandingRow } from '@f1dash/core';
import { Bell, BellRing, CalendarDays, Gamepad2, Play, Radio, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { TopBar } from '../components/TopBar';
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
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6" data-testid="home">
      <TopBar title={t('home.title')} subtitle={t('home.season', { year })} />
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
        <section className="glass rounded-panel border border-line bg-surface-1 p-5 md:p-6">
          <h2 className="text-xl font-semibold">{t('home.seasonOver', { year })}</h2>
          <p className="mt-1 text-sm text-ink-2">{t('home.seasonOverHint')}</p>
        </section>
      ) : null}
      {schedule.error ? (
        <p className="text-s-critical">{t('common.error', { message: schedule.error.message })}</p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <LastRace year={year} round={lastRace(rounds, now)} loading={schedule.isPending} />
        <Championship year={year} />
        <Sessions year={year} />
      </div>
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
      className="glass flex flex-wrap items-center gap-3 rounded-panel border border-accent bg-surface-1 px-4 py-3"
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
      className="glass relative overflow-hidden rounded-panel border border-line bg-surface-1 p-5 md:p-6"
      data-testid="next-session"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{ background: 'radial-gradient(circle at 100% 0%, var(--accent), transparent 55%)' }}
      />
      <div className="relative flex flex-col gap-5 md:flex-row md:items-end">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium tracking-wide text-ink-3 uppercase">
            {running ? t('schedule.now') : t('schedule.next')} · {t('replays.round', { round: round.round })}
          </div>
          <h2 className="mt-1 text-2xl font-semibold md:text-3xl">{round.name}</h2>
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
          <div className="text-2xl font-semibold tabular">{String(n).padStart(2, '0')}</div>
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
    <Box title={t('home.lastRace')} icon={<Trophy size={14} />} testId="last-race">
      {round ? (
        <>
          <p className="mb-3 text-sm text-ink-2">
            {round.name} · {formatDate(race?.start, { day: '2-digit', month: 'short' })}
          </p>
          <Podium rows={results.data?.race.slice(0, 3) ?? []} />
          <div className="mt-3 flex flex-wrap gap-2">
            {replay ? (
              <Button to={`/replays/${replay.id}`} primary>
                <Play size={14} /> {t('home.watchReplay')}
              </Button>
            ) : null}
            <Button to={`/results/${year}/${round.round}`}>{t('schedule.results')}</Button>
          </div>
        </>
      ) : loading ? null : (
        <p className="text-sm text-ink-3">{t('home.noRace')}</p>
      )}
    </Box>
  );
}

function Podium({ rows }: { rows: ResultRow[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.code} className="flex items-center gap-2.5 text-sm">
          <span className="w-5 text-center font-semibold tabular">{r.position}</span>
          <span className="h-5 w-1 shrink-0 rounded-full" style={{ background: r.color ?? 'var(--ink-3)' }} />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{r.name}</span> <span className="text-ink-3">{r.team}</span>
          </span>
          <span className="shrink-0 text-xs text-ink-2 tabular">{r.time ?? r.status}</span>
        </li>
      ))}
    </ol>
  );
}

/** The top three drivers, and the leading team. */
function Championship({ year }: { year: number }) {
  const { t } = useTranslation();
  const { data } = useStandings(year);
  const drivers = data?.drivers.slice(0, 3) ?? [];
  const team = data?.constructors[0];
  return (
    <Box
      title={t('home.championship')}
      icon={<Trophy size={14} />}
      note={data?.round ? t('standings.afterRound', { round: data.round }) : undefined}
      testId="championship"
    >
      {drivers.length ? (
        <>
          <Leaders rows={drivers} />
          {team ? (
            <p className="mt-3 border-t border-line pt-2 text-sm text-ink-2">
              {t('home.constructors')}: <span className="font-semibold text-ink-1">{team.name}</span> ·{' '}
              <span className="tabular">{t('home.points', { points: team.points })}</span>
            </p>
          ) : null}
          <div className="mt-3">
            <Button to={`/standings?year=${year}`}>{t('nav.standings')}</Button>
          </div>
        </>
      ) : data ? (
        <p className="text-sm text-ink-3">{t('home.noStandings')}</p>
      ) : null}
    </Box>
  );
}

function Leaders({ rows }: { rows: StandingRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.points));
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.name} className="text-sm">
          <div className="flex items-baseline gap-2">
            <span className="w-4 text-ink-3 tabular">{r.position}</span>
            <span className="truncate font-medium">{r.name}</span>
            <span className="ml-auto font-semibold tabular">{r.points}</span>
          </div>
          <div className="mt-1 ml-6 h-1 rounded-full bg-surface-3">
            <div
              className="h-1 rounded-full"
              style={{ width: `${(r.points / max) * 100}%`, background: r.color ?? 'var(--accent)' }}
            />
          </div>
        </li>
      ))}
    </ol>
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
    <Box title={t('home.sessions')} icon={<Play size={14} />} testId="recent-sessions">
      {items.length ? (
        <ul className="flex flex-col">
          {items.map((s) => (
            <li key={s.id}>
              <Link
                to={`/replays/${s.id}`}
                className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-2"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-md bg-surface-3 text-ink-2">
                  {s.game ? <Gamepad2 size={14} /> : <Play size={13} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{s.meetingName}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName })}
                  </span>
                </span>
                <span className="text-xs text-ink-3 tabular">
                  {formatDate(s.start, { day: '2-digit', month: 'short' })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : catalog.data && !games.isPending ? (
        <p className="text-sm text-ink-3">{t('home.noSessions')}</p>
      ) : null}
      <div className="mt-3">
        <Button to="/replays">{t('home.allReplays')}</Button>
      </div>
    </Box>
  );
}

function Box({
  title,
  icon,
  note,
  testId,
  children,
}: {
  title: string;
  icon: ReactNode;
  note?: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="glass min-w-0 rounded-panel border border-line bg-surface-1 p-4" data-testid={testId}>
      <h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-2 uppercase">
        {icon}
        {title}
        {note ? (
          <span className="ml-auto font-normal tracking-normal text-ink-3 normal-case">{note}</span>
        ) : null}
      </h2>
      {children}
    </section>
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
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${primary ? 'bg-accent text-white' : 'border border-line bg-surface-2 text-ink-1 hover:border-ink-3'}`}
    >
      {children}
    </Link>
  );
}
