// The start page: tiles for what is on or next, the calendar, the last race, the title fight and
// the season's quickest pit stop; the two championships side by side; and the sessions stored on
// this server. The app opens here unless something is live (see App.tsx).

import {
  seasonPitStops,
  type ScheduleRound,
  type ScheduleSession,
  type SeasonResponse,
  type StandingRow,
  type StandingsBy,
  type StandingsResponse,
} from '@gapline/core';
import { Bell, BellRing, CalendarDays, ChevronRight, Gamepad2, Play, Radio, Timer } from 'lucide-react';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { TiltedTrack } from '../components/map/TiltedTrack';
import { Countdown } from '../components/session/NextSession';
import { MoreLink, PillLink } from '../components/ui/PageSection';
import { Headshot, Photo, SplitName, TeamLogo } from '../components/profile/parts';
import { ContinueWatching, SpoilerControl, SpoilerNotice } from '../components/ui/SpoilerControl';
import { Move, useStandingMoves } from '../components/charts/StandingsMove';
import { ForecastLine } from '../components/ui/WeatherIcon';
import {
  useCatalog,
  usePitStops,
  useResults,
  useRoundWeather,
  useSchedule,
  useSeason,
  useServerStatus,
  useStandings,
} from '../lib/data/api';
import { countryFlag, teamLogo } from '../lib/data/f1media';
import { dateSpan, formatDate } from '../lib/ui/format';
import { chooseLiveSource, useGameSessions } from '../lib/data/game';
import { useWallNow } from '../lib/session/hooks';
import { usePhotos } from '../lib/data/photos';
import {
  focusRound,
  forecastDue,
  lastRace,
  nextSession,
  roundStatus,
  sessionLength,
} from '../lib/data/schedule';
import { isNewDesign } from '../lib/ui/designs';
import { useSettings } from '../lib/ui/settings';

export function Home() {
  const { t } = useTranslation();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const broadcast = useSettings((s) => isNewDesign(s.design));
  const year = new Date().getFullYear();
  const now = useWallNow(1000);
  const status = useServerStatus().data;
  const schedule = useSchedule(year);
  const rounds = schedule.data?.rounds ?? [];
  // Once the season is over, the next one's first weekend (when its calendar is out).
  const thisYear = nextSession(rounds, now);
  const following = useSchedule(year + 1, Boolean(schedule.data) && !thisYear);
  const next = thisYear ?? nextSession(following.data?.rounds ?? [], now);
  // The live session, unless the next session is already shown as on (known once the calendar is
  // in: shown before it, the banner could come and go again as the page loads).
  const settled = !schedule.isPending && !following.isFetching;
  const live =
    settled && status?.onAir && !(next && Date.parse(next.session.start) <= now) ? status.liveSession : null;
  // Photos, the places moved and the pit stops are reckoned from the season's results.
  const season = useSeason(year);
  const standings = useStandings(year);
  const previous = lastRace(rounds, now);

  const onNow =
    status?.game?.receiving || live ? (
      <div className="broadcast-on-now-list flex flex-col gap-3">
        {status?.game?.receiving ? (
          <OnNow
            icon={<Gamepad2 size={18} />}
            text={t('home.gameOn')}
            action={t('home.watchGame')}
            source="game"
            testId="home-game"
            broadcast={broadcast}
          />
        ) : null}
        {live ? (
          <OnNow
            icon={<Radio size={18} />}
            text={`${t('schedule.now')}: ${live.meetingName} – ${t(`schedule.session.${live.sessionName}`, { defaultValue: live.sessionName })}`}
            action={t('schedule.watchLive')}
            source="f1"
            testId="home-live"
            broadcast={broadcast}
          />
        ) : null}
      </div>
    ) : null;

  const nextCard = next ? (
    <SessionTile
      year={thisYear ? year : year + 1}
      round={next.round}
      session={next.session}
      now={now}
      broadcast={broadcast}
    />
  ) : schedule.isPending || following.isFetching ? (
    // Its room, kept while the calendar loads, so the page under it doesn't jump down.
    <div
      aria-hidden
      className="placeholder h-full min-h-[23rem] rounded-panel sm:min-h-[17rem]"
      data-testid="next-session-placeholder"
    />
  ) : schedule.data ? (
    <section className="flex h-full flex-col justify-center rounded-panel border border-line bg-surface-1 p-5 md:p-6">
      <h2 className="text-xl font-semibold">{t('home.seasonOver', { year })}</h2>
      <p className="mt-1 text-sm text-ink-2">{t('home.seasonOverHint')}</p>
    </section>
  ) : null;

  return (
    <div className={`page flex flex-col ${broadcast ? 'broadcast-home gap-4' : 'gap-8'}`} data-testid="home">
      {onNow}

      {broadcast ? (
        <>
          <div className="broadcast-home-grid" data-testid="home-tiles">
            <div className="broadcast-home-next min-w-0">{nextCard}</div>
            {spoilerFree ? null : (
              <div className="broadcast-home-drivers min-w-0" data-testid="championship">
                <StandingsTile
                  year={year}
                  by="driver"
                  standings={standings.data}
                  loading={standings.isPending}
                  season={season.data}
                />
              </div>
            )}
            <div className="broadcast-home-side grid min-w-0 gap-4">
              <CalendarTile year={year} rounds={rounds} now={now} loading={schedule.isPending} />
              {spoilerFree ? <SpoilerNotice /> : null}
              {spoilerFree ? null : (
                <LastRaceTile
                  year={year}
                  round={previous}
                  season={season.data}
                  loading={schedule.isPending}
                />
              )}
            </div>
            {spoilerFree ? null : (
              <>
                <div className="broadcast-home-stats grid min-w-0 gap-4">
                  <LeaderTile
                    year={year}
                    standings={standings.data}
                    loading={standings.isPending}
                    season={season.data}
                  />
                  <PitStopTile year={year} season={season.data} seasonPending={season.isPending} />
                  <GameTile receiving={Boolean(status?.game?.receiving)} />
                </div>
                <div className="broadcast-home-teams min-w-0">
                  <StandingsTile
                    year={year}
                    by="team"
                    standings={standings.data}
                    loading={standings.isPending}
                    season={season.data}
                  />
                </div>
              </>
            )}
            <div className="broadcast-home-sessions min-w-0">
              <Sessions year={year} wide />
            </div>
            <div className="broadcast-home-spoiler min-w-0 rounded-panel border border-line bg-surface-1 p-5">
              <SpoilerControl />
              <p className="mt-2 text-xs text-ink-3">{t('spoiler.hint')}</p>
            </div>
          </div>
          <ContinueWatching />
        </>
      ) : (
        <>
          {/* As formula1dashboard.com's home: what is on or next is the first and widest tile. */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="home-tiles">
            <div className="min-w-0 md:col-span-2">{nextCard}</div>
            <CalendarTile year={year} rounds={rounds} now={now} loading={schedule.isPending} />
            {spoilerFree ? (
              <div className="md:col-span-2 xl:col-span-3">
                <SpoilerNotice />
              </div>
            ) : (
              <>
                <LastRaceTile
                  year={year}
                  round={previous}
                  season={season.data}
                  loading={schedule.isPending}
                />
                <LeaderTile
                  year={year}
                  standings={standings.data}
                  loading={standings.isPending}
                  season={season.data}
                />
                <PitStopTile year={year} season={season.data} seasonPending={season.isPending} />
              </>
            )}
            {schedule.error ? (
              <p className="text-s-critical md:col-span-2 xl:col-span-3">
                {t('common.error', { message: schedule.error.message })}
              </p>
            ) : null}
          </div>

          {spoilerFree ? null : <SpoilerControl />}
          <ContinueWatching />

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {spoilerFree ? null : (
              <div
                className="grid grid-cols-1 items-start gap-4 lg:col-span-2 lg:grid-cols-2"
                data-testid="championship"
              >
                {(['driver', 'team'] as const).map((by) => (
                  <StandingsTile
                    key={by}
                    year={year}
                    by={by}
                    standings={standings.data}
                    loading={standings.isPending}
                    season={season.data}
                  />
                ))}
              </div>
            )}
            <div className={spoilerFree ? 'lg:col-span-2 xl:col-span-3' : 'lg:col-span-2 xl:col-span-1'}>
              <Sessions year={year} wide={spoilerFree} />
            </div>
          </div>
        </>
      )}

      {broadcast && schedule.error ? (
        <p className="text-s-critical">{t('common.error', { message: schedule.error.message })}</p>
      ) : null}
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
  broadcast,
}: {
  icon: ReactNode;
  text: string;
  action: string;
  source: 'f1' | 'game';
  testId: string;
  broadcast: boolean;
}) {
  const { t } = useTranslation();
  if (broadcast)
    return (
      <section
        className="broadcast-on-now flex min-w-0 items-center overflow-hidden rounded-panel bg-surface-1"
        data-testid={testId}
      >
        <span className="broadcast-on-now-badge grid self-stretch place-items-center gap-1 bg-accent px-4 font-wide text-xs font-extrabold text-white uppercase">
          {icon}
          <span>{source === 'f1' ? t('home.live') : 'F1 25'}</span>
        </span>
        <span className="min-w-0 flex-1 px-4 py-3 font-semibold">{text}</span>
        <PillLink to="/" primary onClick={() => chooseLiveSource(source)}>
          <Play size={14} /> <span className="broadcast-on-now-action">{action}</span>
          <ChevronRight size={14} className="broadcast-on-now-chevron" aria-hidden />
        </PillLink>
      </section>
    );
  return (
    <section
      className="flex flex-wrap items-center gap-3 rounded-panel border border-accent bg-surface-1 px-4 py-3"
      data-testid={testId}
    >
      <span className="text-accent">{icon}</span>
      <span className="min-w-0 flex-1 font-medium">{text}</span>
      <PillLink to="/" primary onClick={() => chooseLiveSource(source)}>
        <Play size={14} /> {action}
      </PillLink>
    </section>
  );
}

/** A tile of the grid: a heading, then what it shows; the whole tile a link where it leads on. */
function Tile({
  title,
  icon,
  to,
  testId,
  className = '',
  style,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  to?: string;
  testId: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const body = (
    <>
      <div className="relative flex items-start justify-between gap-3">
        <h2 className="tile-title text-sm font-semibold">{title}</h2>
        {icon ? (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2">
            {icon}
          </span>
        ) : null}
      </div>
      {children}
    </>
  );
  const classes = `relative flex min-h-36 min-w-0 flex-col overflow-hidden rounded-panel border border-line bg-surface-1 p-5 ${className}`;
  return to ? (
    <Link
      to={to}
      className={`${classes} transition-colors hover:bg-surface-2`}
      style={style}
      data-testid={testId}
    >
      {body}
    </Link>
  ) : (
    <section className={classes} style={style} data-testid={testId}>
      {body}
    </section>
  );
}

/**
 * The session on now or next, in the racing red: its weekend, when, the weather, a countdown, and
 * the rest of the weekend's sessions.
 */
function SessionTile({
  year,
  round,
  session,
  now,
  broadcast = false,
}: {
  year: number;
  round: ScheduleRound;
  session: ScheduleSession;
  now: number;
  broadcast?: boolean;
}) {
  const { t } = useTranslation();
  const due = forecastDue(round, now);
  const weather = useRoundWeather(year, round.round, due);
  const forecast = weather.data?.sessions.find((s) => s.name === session.name)?.forecast;
  const reminded = useSettings((s) => s.pushEnabled && s.reminderKinds.includes(session.kind));
  const start = Date.parse(session.start);
  const running = start <= now;
  const name = (s: ScheduleSession) => t(`schedule.session.${s.name}`, { defaultValue: s.name });
  const flag = countryFlag(round.country, 40);
  if (broadcast) {
    return (
      <section
        className="broadcast-next-session relative flex h-full min-h-[23.75rem] flex-col overflow-hidden rounded-panel px-7 py-6 text-white"
        data-testid="next-session"
      >
        {round.outline?.length ? (
          <div className="broadcast-next-track track-stage pointer-events-none absolute top-5 right-4 flex h-64 w-[42%] items-center justify-center opacity-90">
            <TiltedTrack outline={round.outline} className="w-64" testId="home-next" />
          </div>
        ) : null}
        <div className="broadcast-next-copy relative flex min-w-0 flex-1 flex-col">
          <div className="broadcast-next-eyebrow flex flex-wrap items-center gap-2 font-wide text-xs font-bold tracking-wide text-white/80 uppercase">
            <span>R{round.round}</span>
            <span aria-hidden className="text-white/35">
              |
            </span>
            <span>{dateSpan(round.sessions.map((s) => s.start))}</span>
            <span aria-hidden>·</span>
            <span>{running ? t('schedule.now') : t('schedule.next')}</span>
            {flag ? (
              <img src={flag} alt="" className="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/20" />
            ) : null}
          </div>
          <h2
            aria-label={round.name}
            className="broadcast-next-title mt-2 max-w-[62%] font-display text-5xl leading-none font-extrabold"
          >
            {round.locality || round.name.replace(/ Grand Prix$/, '')}
          </h2>
          <p className="broadcast-next-place mt-2 max-w-[62%] text-sm text-white/75">
            {round.name} · {round.circuit}
          </p>
          {forecast ? (
            <p
              className="broadcast-next-weather mt-2 text-sm text-white/80 [&_*]:!text-white/80"
              data-testid="next-forecast"
            >
              <ForecastLine hour={forecast} detail />
            </p>
          ) : due && weather.isPending ? (
            <p className="broadcast-next-weather mt-2 h-6" aria-hidden />
          ) : null}

          <div className="broadcast-next-bottom mt-auto pt-5">
            <div className="mb-2 font-wide text-[0.6875rem] font-bold tracking-wider text-white/70 uppercase">
              {running
                ? name(session)
                : `${name(session)} · ${formatDate(start, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`}
            </div>
            <div className="broadcast-next-actions flex flex-wrap items-end gap-4">
              {running ? null : <Countdown to={start} now={now} light />}
              <div className="flex flex-wrap gap-2 pb-0.5">
                {running ? (
                  <PillLink to="/" light primary onClick={() => chooseLiveSource('f1')}>
                    <Radio size={14} /> {t('schedule.watchLive')}
                  </PillLink>
                ) : (
                  <PillLink to="/settings#notifications" light primary={!reminded}>
                    {reminded ? <BellRing size={14} /> : <Bell size={14} />}
                    {reminded ? t('home.reminderOn') : t('home.remind')}
                  </PillLink>
                )}
                <PillLink to={`/schedule?year=${year}`} light>
                  <CalendarDays size={14} /> {t('home.fullSchedule')}
                </PillLink>
              </div>
            </div>
            <ul className="broadcast-next-weekend mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {round.sessions.map((s) => {
                const over = Date.parse(s.start) + sessionLength(s) < now;
                return (
                  <li
                    key={s.name}
                    data-current={s === session || undefined}
                    className={`rounded-lg border px-3 py-2 text-sm ${s === session ? 'border-white bg-white/20' : 'border-white/15 bg-black/20'} ${over ? 'opacity-70' : ''}`}
                  >
                    <div
                      className={`text-xs ${s.kind === 'race' ? 'font-semibold text-white' : 'text-white/75'}`}
                    >
                      {name(s)}
                    </div>
                    <div className="tabular">
                      {formatDate(s.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      className="podium-card relative flex h-full flex-col overflow-hidden rounded-panel p-5 md:p-6"
      style={{ '--team': 'var(--accent)' } as CSSProperties}
      data-testid="next-session"
    >
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span className="hero-badge rounded border border-white/60 px-1.5 font-display text-xs leading-5">
              R{round.round}
            </span>
            {flag ? (
              <img src={flag} alt="" className="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/20" />
            ) : null}
            <span className="text-white/85">{running ? t('schedule.now') : t('schedule.next')}</span>
          </div>
          <h2 className="mt-2 font-display text-3xl leading-none font-extrabold md:text-4xl">{round.name}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-white/85">
            <span className="font-semibold text-white">{name(session)}</span>
            {running ? (
              <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 text-xs font-bold text-accent uppercase">
                <span className="size-1.5 rounded-full bg-accent" /> {t('home.live')}
              </span>
            ) : null}
            <span>
              {formatDate(start, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </p>
          {forecast ? (
            <p className="mt-1 text-sm [&_*]:!text-white" data-testid="next-forecast">
              <ForecastLine hour={forecast} detail />
            </p>
          ) : due && weather.isPending ? (
            // The forecast's line, kept while it loads, so the buttons under it don't jump.
            <p className="mt-1 h-6" aria-hidden />
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {running ? (
              <PillLink to="/" light primary onClick={() => chooseLiveSource('f1')}>
                <Radio size={14} /> {t('schedule.watchLive')}
              </PillLink>
            ) : (
              <PillLink to="/settings#notifications" light primary={!reminded}>
                {reminded ? <BellRing size={14} /> : <Bell size={14} />}
                {reminded ? t('home.reminderOn') : t('home.remind')}
              </PillLink>
            )}
            <PillLink to={`/schedule?year=${year}`} light>
              <CalendarDays size={14} /> {t('home.fullSchedule')}
            </PillLink>
          </div>
        </div>
        {running ? null : <Countdown to={start} now={now} light />}
      </div>
      <ul className="relative mt-auto grid grid-cols-2 gap-2 pt-5 sm:grid-cols-5">
        {round.sessions.map((s) => {
          const over = Date.parse(s.start) + sessionLength(s) < now;
          return (
            <li
              key={s.name}
              className={`rounded-lg border px-3 py-2 text-sm ${s === session ? 'border-white bg-white/20' : 'border-white/15 bg-black/20'} ${over ? 'opacity-70' : ''}`}
            >
              <div className={`text-xs ${s.kind === 'race' ? 'font-semibold text-white' : 'text-white/75'}`}>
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

/** The calendar: the weekend on or next with its flag and circuit, and how much of the season is done. */
function CalendarTile({
  year,
  rounds,
  now,
  loading,
}: {
  year: number;
  rounds: ScheduleRound[];
  now: number;
  loading: boolean;
}) {
  const { t, i18n } = useTranslation();
  if (loading) return <div aria-hidden className="placeholder min-h-44 rounded-panel" />;
  const round = focusRound(rounds, now);
  const done = rounds.filter((r) => roundStatus(rounds, r, now) === 'done').length;
  const share = rounds.length ? Math.round((done / rounds.length) * 1000) / 10 : 0;
  const flag = countryFlag(round?.country, 80);
  return (
    <Tile
      title={t('home.calendar', { year })}
      to={`/schedule?year=${year}`}
      testId="home-calendar"
      className="min-h-44"
    >
      {round ? (
        <>
          {round.outline?.length ? (
            <div className="track-stage pointer-events-none absolute inset-y-0 right-3 flex w-44 items-center justify-center">
              <TiltedTrack outline={round.outline} className="mt-6 w-40 sm:w-44" testId="home-calendar" />
            </div>
          ) : null}
          <div className="relative mt-3 flex min-w-0 items-center gap-2 pr-32">
            {flag ? (
              <img
                src={flag}
                alt=""
                className="h-5 w-7 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
              />
            ) : null}
            <span className="truncate font-display text-2xl font-bold">{round.locality || round.name}</span>
          </div>
          <span className="relative pr-32 text-xs text-ink-3">
            {t('home.roundOf', { round: round.round, total: rounds.length })} · {round.name}
          </span>
          <div className="relative mt-auto pt-4 pr-36">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <span className="block h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
            </div>
            <span className="mt-1.5 block text-xs text-ink-2" data-testid="season-done">
              {t('home.seasonDone', { share: share.toLocaleString(i18n.language) })}
            </span>
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-3">{t('home.noCalendar')}</p>
      )}
    </Tile>
  );
}

/** The last race: its winner on the team's colour with the podium under, and its replay. */
function LastRaceTile({
  year,
  round,
  season,
  loading,
}: {
  year: number;
  round?: ScheduleRound;
  season?: SeasonResponse;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const results = useResults(year, round?.round ?? 0, round !== undefined);
  const catalog = useCatalog(year);
  const photos = usePhotos(year, season);
  const replay = catalog.data?.meetings
    .find((m) => m.round === round?.round)
    ?.sessions.find((s) => s.kind === 'race' && s.replayable);
  if (loading || (round && results.isPending))
    return <div aria-hidden className="placeholder min-h-56 rounded-panel" />;
  if (!round)
    return (
      <Tile title={t('home.lastRace')} testId="last-race">
        <p className="mt-3 text-sm text-ink-3">{t('home.noRace')}</p>
      </Tile>
    );
  const podium = results.data?.race.slice(0, 3) ?? [];
  const winner = podium[0];
  return (
    <section
      className="podium-card relative flex min-h-56 min-w-0 flex-col overflow-hidden rounded-panel p-5"
      style={{ '--team': winner?.color ?? 'var(--accent)' } as CSSProperties}
      data-testid="last-race"
    >
      {winner?.teamId && teamLogo(winner.teamId, year) ? (
        <TeamLogo
          id={winner.teamId}
          year={year}
          className="logo-fade absolute top-1/2 right-0 h-32 w-72 -translate-y-1/2 object-[35%_50%]"
        />
      ) : null}
      {winner?.driverId ? (
        <Photo
          urls={photos(winner.driverId, 320)}
          className="absolute right-0 bottom-0 h-[85%] object-contain object-bottom max-sm:opacity-50"
        />
      ) : null}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2">
          <h2 className="tile-eyebrow truncate text-sm font-semibold text-white/85">
            {t('home.lastRace')} · {round.name}
          </h2>
        </div>
        {winner ? (
          <>
            <span className="mt-2 font-display text-sm font-bold text-white/80">{t('home.winner')}</span>
            <SplitName name={winner.name} />
            <span className="text-xs text-white/75">{winner.team}</span>
            <ol className="mt-3 flex flex-col gap-0.5 text-xs tabular" data-testid="last-race-podium">
              {podium.map((r) => (
                <li key={r.code} className="flex max-w-[52%] gap-2">
                  <span className="w-3 font-bold">{r.position}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
                  <span className="text-white/75">{r.time ?? r.status}</span>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="mt-3 text-sm text-white/80">{t('home.noResults')}</p>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {replay ? (
            <PillLink to={`/replays/${replay.id}`} light primary>
              <Play size={14} /> {t('home.watchReplay')}
            </PillLink>
          ) : null}
          <PillLink to={`/results/${year}/${round.round}`} light>
            {t('schedule.results')}
          </PillLink>
        </div>
      </div>
    </section>
  );
}

/** Who leads each championship, and by how much. */
function LeaderTile({
  year,
  standings,
  loading,
  season,
}: {
  year: number;
  standings?: StandingsResponse;
  loading: boolean;
  season?: SeasonResponse;
}) {
  const { t } = useTranslation();
  const photos = usePhotos(year, season);
  if (loading) return <div aria-hidden className="placeholder min-h-56 rounded-panel" />;
  const [first, second] = standings?.drivers ?? [];
  const [team, teamSecond] = standings?.constructors ?? [];
  return (
    <Tile
      title={t('home.leader', { year })}
      to={`/standings?year=${year}`}
      testId="title-leader"
      className="min-h-56"
    >
      {first ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            <Headshot
              urls={first.id ? photos(first.id, 200) : []}
              name={first.name}
              color={first.color}
              className="size-14"
            />
            <div className="min-w-0">
              <SplitName name={first.name} className="text-xl" />
              <span className="text-xs text-ink-3">{first.team}</span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-3xl font-bold tabular">{first.points}</span>
            <span className="text-xs font-semibold text-ink-2">{t('home.pts')}</span>
            {second ? (
              <span className="text-xs text-ink-2" data-testid="leader-gap">
                {t('home.leadBy', { points: first.points - second.points, name: second.name })}
              </span>
            ) : null}
          </div>
          {team ? (
            <div className="mt-auto flex items-center gap-2 border-t border-line pt-3 text-sm">
              <span
                className="h-3.5 w-1 shrink-0 rounded-sm"
                style={{ background: team.color ?? 'var(--ink-3)' }}
              />
              <span className="min-w-0 flex-1 truncate">
                <span className="text-ink-3">{t('standings.constructors')}: </span>
                <b className="font-semibold">{team.name}</b>
              </span>
              <span className="tabular">
                {team.points}
                {teamSecond ? (
                  <span className="ml-1.5 text-xs text-ink-3">+{team.points - teamSecond.points}</span>
                ) : null}
              </span>
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-3">{t('home.noStandings')}</p>
      )}
    </Tile>
  );
}

/**
 * The season's quickest pit stop: the time standing in the box where OpenF1 has it (the same on
 * every track), otherwise the stop quickest against its race's median.
 */
function PitStopTile({
  year,
  season,
  seasonPending,
}: {
  year: number;
  season?: SeasonResponse;
  seasonPending: boolean;
}) {
  const { t } = useTranslation();
  const pits = usePitStops(year);
  const stats = useMemo(
    () => (season && pits.data ? seasonPitStops(season, pits.data) : undefined),
    [season, pits.data],
  );
  if (!stats && (pits.isPending || seasonPending))
    return <div aria-hidden className="placeholder min-h-56 rounded-panel" />;
  const standing = stats?.stationary?.fastest[0];
  const lane = stats?.fastest[0];
  const stop = standing ?? lane;
  const driver = season?.drivers.find((d) => d.id === stop?.driver);
  const team = season?.teams.find((x) => x.id === stop?.team);
  const flag = countryFlag(season?.rounds.find((r) => r.round === stop?.round)?.country, 40);
  return (
    <Tile
      title={t('home.quickestStop', { year })}
      icon={<Timer size={16} />}
      to={`/teams/pitstops?year=${year}`}
      testId="quickest-stop"
      className="min-h-56"
    >
      {stop ? (
        <>
          <span className="mt-3 font-display text-4xl font-bold tabular">
            {standing ? `${standing.stationary.toFixed(2)} s` : `${lane!.duration.toFixed(1)} s`}
          </span>
          <span className="text-xs text-ink-3">
            {standing
              ? t('home.standing')
              : t('home.pitLane', {
                  delta: `${lane!.delta < 0 ? '−' : '+'}${Math.abs(lane!.delta).toFixed(1)}`,
                })}
          </span>
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-sm">
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-3.5 w-1 shrink-0 rounded-sm"
                style={{ background: team?.color ?? 'var(--ink-3)' }}
              />
              <b className="truncate font-semibold">{driver?.name ?? stop.driver}</b>
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
              {t('replays.round', { round: stop.round })}
              {flag ? (
                <img
                  src={flag}
                  alt=""
                  className="h-3 w-4.5 rounded-[2px] object-cover ring-1 ring-black/20"
                />
              ) : null}
              <span className="truncate">{stop.name.replace(/ Grand Prix$/, '')}</span>
            </span>
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-3">{t('pitSeason.none', { year })}</p>
      )}
    </Tile>
  );
}

/** The game at a glance: whether it is sending, or the latest session kept on this server. */
function GameTile({ receiving }: { receiving: boolean }) {
  const { t } = useTranslation();
  const sessions = useGameSessions();
  const latest = [...(sessions.data ?? [])].sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''))[0];
  return (
    <Tile title="F1 25" icon={<Gamepad2 size={16} />} testId="home-game-progress" className="min-h-36">
      <div className="mt-3 flex min-w-0 flex-1 flex-col">
        <p className="font-semibold">{receiving ? t('home.gameOn') : t('game.setup.state.waiting')}</p>
        {latest ? (
          <p className="mt-1 text-xs text-ink-3">
            <span className="font-semibold text-ink-2">{latest.meetingName.replace(/ \(F1 25\)$/, '')}</span>
            {' · '}
            {t(`schedule.session.${latest.sessionName}`, { defaultValue: latest.sessionName })}
            {latest.start ? ` · ${formatDate(latest.start, { day: '2-digit', month: 'short' })}` : ''}
          </p>
        ) : sessions.isPending ? (
          <span aria-hidden className="placeholder mt-2 h-4 w-4/5 rounded" />
        ) : (
          <p className="mt-1 text-xs text-ink-3">{t('gameProgress.empty')}</p>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {receiving ? (
            <PillLink to="/" primary onClick={() => chooseLiveSource('game')}>
              <Play size={14} /> {t('home.watchGame')}
            </PillLink>
          ) : null}
          <PillLink to="/f1-25">{t('gameProgress.title')}</PillLink>
        </div>
      </div>
    </Tile>
  );
}

/** One championship's top ten: logo, name, points, the gap to the leader and places moved. */
function StandingsTile({
  year,
  by,
  standings,
  loading,
  season,
}: {
  year: number;
  by: StandingsBy;
  standings?: StandingsResponse;
  loading: boolean;
  season?: SeasonResponse;
}) {
  const { t } = useTranslation();
  // The Broadcast design ranks them as the TV's graphics: the team's colour, the driver's team under
  // the name, then the gap, the move and the points.
  const ranked = useSettings((s) => isNewDesign(s.design));
  const moves = useStandingMoves(season, by, standings?.round);
  const rows: StandingRow[] = (by === 'driver' ? standings?.drivers : standings?.constructors) ?? [];
  const leader = rows[0]?.points ?? 0;
  const title = t(by === 'driver' ? 'home.driverStandings' : 'home.teamStandings', { year });
  const link = (id: string) =>
    by === 'driver' ? `/drivers/${id}?year=${year}` : `/teams/${id}?year=${year}`;
  const full = `/standings?year=${year}${by === 'team' ? '&view=teams' : ''}`;
  return (
    <section
      className="standings-tile min-w-0 overflow-hidden rounded-panel border border-line bg-surface-1"
      data-testid={by === 'driver' ? 'home-driver-standings' : 'home-team-standings'}
    >
      <div className="standings-tile-head flex flex-wrap items-baseline gap-x-3 px-5 pt-5 pb-3">
        <h2 className="font-display text-xl font-bold">{title}</h2>
        {standings?.round ? (
          <span className="text-xs text-ink-3">{t('standings.afterRound', { round: standings.round })}</span>
        ) : null}
        {ranked && rows.length ? (
          <Link to={full} className="ml-auto text-xs text-ink-2 hover:text-ink-1">
            {t('home.fullStandings')}
          </Link>
        ) : null}
      </div>
      {loading ? (
        <div aria-hidden className="placeholder mx-5 mb-5 h-[26rem] rounded-lg" />
      ) : rows.length && ranked ? (
        <ol className="ranked-standings text-sm tabular">
          {rows.slice(0, 10).map((r) => {
            const gap = leader - r.points;
            const name = (
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-6 w-1 shrink-0 rounded-sm"
                  style={{ background: r.color ?? 'var(--ink-3)' }}
                />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate font-bold group-hover:underline">{r.name}</span>
                  {by === 'driver' && r.team ? (
                    <span className="block truncate text-xs text-ink-3">{r.team}</span>
                  ) : null}
                </span>
              </span>
            );
            return (
              <li
                key={`${r.name}-${r.positionText}`}
                className="grid grid-cols-[2rem_minmax(0,1fr)_3rem_2.25rem_3.5rem] items-center gap-x-2 border-t border-line px-4 py-1.5 hover:bg-surface-2/60"
              >
                <span className="font-display font-extrabold">{r.positionText}</span>
                {r.id ? (
                  <Link to={link(r.id)} className="group block min-w-0">
                    {name}
                  </Link>
                ) : (
                  name
                )}
                <span className="text-right text-xs text-ink-3">{gap ? `−${gap}` : ''}</span>
                <span className="text-center">
                  <Move value={r.id ? moves.get(r.id) : undefined} />
                </span>
                <span className="text-right font-display text-[0.9375rem] font-extrabold">{r.points}</span>
              </li>
            );
          })}
        </ol>
      ) : rows.length ? (
        <>
          <table className="f1-table w-full table-fixed text-sm tabular">
            <thead>
              <tr>
                <th className="w-14 pl-5 text-left">{t('tower.pos')}</th>
                <th className="px-2 text-left">{by === 'driver' ? t('tower.driver') : t('pits.team')}</th>
                <th className="w-28 px-2 text-right">{t('standings.points')}</th>
                <th className="w-12 pr-5 text-center">
                  <span className="sr-only">{t('standings.change')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 10).map((r) => {
                const gap = leader - r.points;
                const logo = by === 'driver' ? r.teamId : r.id;
                const label = (
                  <span className="flex min-w-0 items-center gap-2.5">
                    {logo && teamLogo(logo, year) ? (
                      <TeamLogo id={logo} year={year} height={48} className="h-5 w-6 shrink-0" />
                    ) : (
                      <span
                        className="h-3.5 w-1 shrink-0 rounded-sm"
                        style={{ background: r.color ?? 'var(--ink-3)' }}
                      />
                    )}
                    <span className="truncate font-semibold group-hover:underline">{r.name}</span>
                  </span>
                );
                return (
                  <tr key={`${r.name}-${r.positionText}`} className="hover:bg-surface-2/60">
                    <td className="pl-5 font-display font-bold">{r.positionText}</td>
                    <td className="px-2">
                      {r.id ? (
                        <Link to={link(r.id)} className="group block min-w-0">
                          {label}
                        </Link>
                      ) : (
                        label
                      )}
                    </td>
                    <td className="px-2 text-right whitespace-nowrap">
                      <span className="font-display font-bold">{r.points}</span>
                      <span className="ml-1.5 inline-block w-9 text-left text-xs text-ink-3">
                        {gap ? `−${gap}` : ''}
                      </span>
                    </td>
                    <td className="pr-5 text-center">
                      <Move value={r.id ? moves.get(r.id) : undefined} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Link
            to={full}
            className="flex items-center justify-center gap-1 border-t border-line px-5 py-3 text-sm font-bold hover:bg-surface-2"
          >
            {t('home.fullStandings')} <ChevronRight size={14} />
          </Link>
        </>
      ) : (
        <p className="px-5 pb-5 text-sm text-ink-3">{t('home.noStandings')}</p>
      )}
    </section>
  );
}

/** The latest sessions stored on this server: F1 25 races and replays opened before. */
function Sessions({ year, wide }: { year: number; wide: boolean }) {
  const { t } = useTranslation();
  const catalog = useCatalog(year);
  const games = useGameSessions();
  const stored = (catalog.data?.meetings ?? []).flatMap((m) => m.sessions.filter((s) => s.prepared));
  const items = [
    ...(games.data ?? []).map((s) => ({ ...s, game: true })),
    ...stored.map((s) => ({ ...s, game: false })),
  ]
    .sort((a, b) => Date.parse(b.start ?? '') - Date.parse(a.start ?? ''))
    .slice(0, 6);
  const list = wide ? 'grid gap-2 sm:grid-cols-2 xl:grid-cols-3' : 'grid gap-2 lg:grid-cols-2 xl:grid-cols-1';
  return (
    <section
      className="min-w-0 rounded-panel border border-line bg-surface-1 p-5"
      data-testid="recent-sessions"
    >
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-display text-xl font-bold">{t('home.sessions')}</h2>
        <span className="ml-auto">
          <MoreLink to="/replays">{t('home.allReplays')}</MoreLink>
        </span>
      </div>
      {items.length ? (
        <ul className={list}>
          {items.map((s) => (
            <li key={s.id} className="min-w-0">
              <Link
                to={`/replays/${s.id}`}
                className="group flex items-center gap-3 rounded-lg bg-surface-2 p-2 hover:bg-surface-3"
              >
                <span className="thumb relative grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-md">
                  <span className="absolute top-1 left-1 rounded-sm bg-accent px-1 text-[0.5625rem] font-bold tracking-wide text-white uppercase">
                    {s.game ? 'F1 25' : t('header.replay')}
                  </span>
                  <span className="grid size-6 place-items-center rounded-full border-2 border-white text-white">
                    {s.game ? <Gamepad2 size={11} /> : <Play size={10} />}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold group-hover:underline">
                    {s.meetingName}
                  </span>
                  <span className="block truncate text-xs text-ink-3">
                    {t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName })} ·{' '}
                    {formatDate(s.start, { day: '2-digit', month: 'short' })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : catalog.isPending || games.isPending ? (
        // Room for the list while it loads.
        <ul aria-hidden className={list}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="placeholder h-[4.375rem] rounded-lg" />
          ))}
        </ul>
      ) : catalog.data ? (
        <p className="text-sm text-ink-3">{t('home.noSessions')}</p>
      ) : null}
    </section>
  );
}
