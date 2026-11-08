// The season's drivers: a card each in their team's colour (the overview), and a driver's season on
// a page of its own: where they stand, their figures weekend by weekend, their teammate duel, their
// points against the year before, their finishing places and grid to finish.

import {
  championshipOrder,
  driverProfile,
  type DriverProfile as Profile,
  type SeasonResponse,
} from '@gapline/core';
import { ArrowLeftRight, ChevronLeft, Grid3x3 } from 'lucide-react';
import { useCallback, useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { Card } from '../components/Card';
import { LineChart, type Series } from '../components/LineChart';
import {
  FinishDistribution,
  GridToFinish,
  Headshot,
  HeadToHeadBars,
  largeHeadshot,
  Nationality,
  Photo,
  resultText,
  RoundStrip,
  SplitName,
  StripLegend,
  StripTile,
  TeamLogo,
} from '../components/profile/parts';
import { StatTile, StatTiles } from '../components/StatTiles';
import { TopBar } from '../components/TopBar';
import { useHeadshots, useSeason } from '../lib/api';
import { driverPhoto, nationalityFlag, teamLogo } from '../lib/f1media';
import { YearSelect } from './Schedule';

export function useYear(): [number, (y: number) => void] {
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  return [year, (y) => setParams({ ...Object.fromEntries(params), year: String(y) })];
}

/** Loading, errors and a season without results yet, shared by the four pages. */
export function SeasonState({
  year,
  season,
  isLoading,
  error,
  onYear,
}: {
  year: number;
  season?: SeasonResponse;
  isLoading: boolean;
  error: Error | null;
  onYear: (y: number) => void;
}) {
  const { t } = useTranslation();
  if (isLoading) return <p className="text-ink-3">{t('common.loading')}</p>;
  if (error) return <p className="text-s-critical">{t('common.error', { message: error.message })}</p>;
  if (season && !season.drivers.length)
    return (
      <p className="text-ink-2" data-testid="profile-empty">
        {t('profile.empty', { year })}{' '}
        <button type="button" className="font-semibold underline" onClick={() => onYear(year - 1)}>
          {t('profile.previous', { year: year - 1 })}
        </button>
      </p>
    );
  return null;
}

/** Every picture there may be of a driver, best first: formula1.com's for the season, then OpenF1's. */
export function usePhotos(year: number, season?: SeasonResponse) {
  const shots = useHeadshots(year).data;
  return useCallback(
    (id: string, size = 440): (string | undefined)[] => {
      const d = season?.drivers.find((x) => x.id === id);
      if (!d) return [];
      const openf1 = d.code ? shots?.[d.code] : undefined;
      return [driverPhoto(d, year, size, openf1), openf1 && largeHeadshot(openf1)];
    },
    [season, shots, year],
  );
}

export const teamName = (season: SeasonResponse, id: string) =>
  season.teams.find((x) => x.id === id)?.name ?? id;

export function Drivers() {
  const { t } = useTranslation();
  const [year, setYear] = useYear();
  const { data, isLoading, error } = useSeason(year);
  const photos = usePhotos(year, data);
  const order = useMemo(() => (data ? championshipOrder(data, 'driver') : []), [data]);
  const names = useMemo(() => new Map(data?.drivers.map((d) => [d.id, d])), [data]);
  return (
    <div className="page" data-testid="drivers">
      <TopBar title={t('drivers.title')} className="mb-4">
        <nav className="flex gap-2 text-sm" aria-label={t('drivers.more')}>
          <Link
            to={`/drivers/compare?year=${year}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 font-semibold text-ink-2 hover:text-ink-1"
            data-testid="drivers-compare"
          >
            <ArrowLeftRight size={14} />
            {t('driverCompare.title')}
          </Link>
          <Link
            to={`/drivers/consistency?year=${year}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 font-semibold text-ink-2 hover:text-ink-1"
            data-testid="drivers-consistency"
          >
            <Grid3x3 size={14} />
            {t('consistency.title')}
          </Link>
        </nav>
        <YearSelect year={year} onChange={setYear} from={1950} />
      </TopBar>
      <SeasonState year={year} season={data} isLoading={isLoading} error={error} onYear={setYear} />
      {data ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="driver-cards">
          {order.map(({ id, position, points }, i) => {
            const d = names.get(id);
            if (!d) return null;
            return (
              <li key={id}>
                <Link
                  to={`/drivers/${id}?year=${year}`}
                  className="podium-card relative flex h-40 overflow-hidden rounded-panel p-4 transition-transform hover:-translate-y-0.5"
                  style={{ '--team': d.color ?? 'var(--accent)' } as CSSProperties}
                  data-testid="driver-card"
                >
                  {teamLogo(d.team, year) ? (
                    <TeamLogo
                      id={d.team}
                      year={year}
                      className="logo-fade absolute top-1/2 right-0 h-32 w-72 -translate-y-1/2 object-[35%_50%]"
                    />
                  ) : d.number ? (
                    <span
                      aria-hidden
                      className="absolute right-28 -bottom-5 font-display text-[6rem] leading-none font-black text-white/10"
                    >
                      {d.number}
                    </span>
                  ) : null}
                  {/* About 150 pixels high on the card: twice that is sharp on high-density screens. */}
                  <Photo
                    urls={photos(id, 320)}
                    eager={i < 4}
                    className="absolute right-0 bottom-0 h-[92%] object-contain object-bottom"
                  />
                  <div className="relative flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 font-display text-sm font-bold text-white/80">
                      {position ? `P${position}` : ''}
                      {nationalityFlag(d.nationality) ? (
                        <img
                          src={nationalityFlag(d.nationality, 48)}
                          alt={d.nationality}
                          title={d.nationality}
                          loading="lazy"
                          className="h-3 w-4.5 rounded-[2px] object-cover ring-1 ring-black/20"
                          data-testid="nationality-flag"
                        />
                      ) : null}
                    </span>
                    <SplitName name={d.name} />
                    <span className="text-xs text-white/75">
                      {teamName(data, d.team)}
                      {d.number ? (
                        <span className="ml-2 font-display font-bold text-white">{d.number}</span>
                      ) : null}
                    </span>
                    <span className="mt-auto font-display text-lg font-bold">
                      {points} <span className="text-xs font-semibold">{t('home.pts')}</span>
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function DriverProfile() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const [year, setYear] = useYear();
  const { data, isLoading, error } = useSeason(year);
  const previous = useSeason(year - 1).data;
  const photos = usePhotos(year, data);
  const profile = useMemo(() => (data ? driverProfile(data, id) : undefined), [data, id]);
  const driver = data?.drivers.find((d) => d.id === id);
  return (
    <div className="page" data-testid="driver-profile">
      <TopBar className="mb-4">
        <Link
          to={`/drivers?year=${year}`}
          className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink-1"
        >
          <ChevronLeft size={16} />
          {t('drivers.all')}
        </Link>
        <YearSelect year={year} onChange={setYear} from={1950} />
      </TopBar>
      <SeasonState year={year} season={data} isLoading={isLoading} error={error} onYear={setYear} />
      {data?.drivers.length && !profile ? (
        <p className="text-ink-2" data-testid="profile-missing">
          {t('drivers.missing', { year })}
        </p>
      ) : null}
      {data && profile && driver ? (
        <Body
          season={data}
          previous={previous}
          profile={profile}
          photo={photos(id)}
          matePhoto={profile.teammate ? photos(profile.teammate.id, 200) : []}
        />
      ) : null}
    </div>
  );
}

function Body({
  season,
  previous,
  profile,
  photo,
  matePhoto,
}: {
  season: SeasonResponse;
  previous?: SeasonResponse;
  profile: Profile;
  photo: (string | undefined)[];
  matePhoto: (string | undefined)[];
}) {
  const { t } = useTranslation();
  const names = new Map(season.drivers.map((d) => [d.id, d]));
  const driver = names.get(profile.id)!;
  const color = driver.color ?? 'var(--accent)';
  const team = teamName(season, profile.team);
  const { standing, stats, teammate, rounds } = profile;
  const rival = standing.rival ? names.get(standing.rival.id) : undefined;
  const mate = teammate ? names.get(teammate.id) : undefined;
  const lastName = (id?: string) =>
    names
      .get(id ?? '')
      ?.name.split(' ')
      .slice(1)
      .join(' ') ||
    id ||
    '';
  const raced = rounds.filter((r) => !r.upcoming);
  const sprintPodiums = rounds.filter((r) => (r.sprint?.pos ?? 99) <= 3).length;
  const weekends = raced.filter((r) => r.race).length;
  const per = (n: number, d: number) => (d ? n / d : 0);

  const series = useMemo<Series[]>(() => {
    const out: Series[] = [
      {
        id: String(season.year),
        label: String(season.year),
        color,
        points: profile.cumulative.map((c) => ({ x: c.round, y: c.points })),
      },
    ];
    const before = previous ? driverProfile(previous, profile.id) : undefined;
    if (before?.cumulative.length)
      out.push({
        id: String(previous!.year),
        label: String(previous!.year),
        color: 'var(--ink-3)',
        dashed: true,
        points: before.cumulative.map((c) => ({ x: c.round, y: c.points })),
      });
    return out;
  }, [season.year, previous, profile, color]);

  return (
    <div className="flex flex-col gap-4">
      <header
        className="podium-card relative flex min-h-44 items-end overflow-hidden rounded-panel p-5"
        style={{ '--team': color } as CSSProperties}
        data-testid="profile-header"
      >
        {driver.number && !teamLogo(profile.team, season.year) ? (
          <span
            aria-hidden
            className="absolute right-4 -bottom-8 font-display text-[9rem] leading-none font-black text-white/10 sm:right-48"
          >
            {driver.number}
          </span>
        ) : null}
        <TeamLogo
          id={profile.team}
          year={season.year}
          className="logo-fade absolute top-1/2 right-0 h-40 w-[26rem] -translate-y-1/2 object-[40%_50%] max-md:hidden"
        />
        <Photo
          urls={photo}
          eager
          className="absolute right-0 bottom-0 h-full object-contain object-bottom max-sm:opacity-40"
        />
        <div className="relative flex min-w-0 flex-1 flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <SplitName name={driver.name} className="text-3xl md:text-4xl" />
            <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-white/80">
              <Link
                to={`/teams/${profile.team}?year=${season.year}`}
                className="inline-flex items-center gap-1.5 font-semibold hover:underline"
              >
                <TeamLogo
                  id={profile.team}
                  year={season.year}
                  variant="white"
                  height={64}
                  className="h-4 w-5"
                />
                {team}
              </Link>
              {driver.code ? (
                <span className="rounded bg-black/25 px-1.5 text-xs font-bold">{driver.code}</span>
              ) : null}
              {driver.nationality ? <Nationality nationality={driver.nationality} /> : null}
            </div>
          </div>
          <div className="text-right sm:mr-48 md:mr-[26rem]" data-testid="profile-standing">
            <div className="font-display text-4xl leading-none font-black">
              {standing.position ? `P${standing.position}` : '–'}
            </div>
            <div className="mt-1 text-sm text-white/80">{t('home.points', { points: standing.points })}</div>
          </div>
        </div>
      </header>

      <StatTiles testId="profile-figures">
        <StatTile
          label={
            standing.position === 1
              ? t('profile.leadOver', { name: lastName(rival?.id) })
              : t('profile.gapTo', { name: lastName(rival?.id) })
          }
          value={rival ? `${standing.position === 1 ? '+' : '−'}${standing.rival!.gap}` : '–'}
          sub={
            standing.position === 1
              ? t('profile.leader')
              : t('profile.behindLeader', { points: standing.behindLeader })
          }
          color={color}
        />
        <StatTile
          label={t('profile.teamShare')}
          value={`${Math.round(profile.teamShare * 100)}%`}
          sub={t('profile.teamShareSub', { team, total: profile.teamPoints })}
          color={color}
        >
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
            <div className="h-full" style={{ width: `${profile.teamShare * 100}%`, background: color }} />
          </div>
        </StatTile>
        {teammate && mate ? (
          <>
            <StatTile
              label={t('profile.vsTeammate')}
              value={`${stats.points - teammate.points >= 0 ? '+' : '−'}${Math.abs(stats.points - teammate.points)}`}
              sub={
                stats.points >= teammate.points
                  ? t('profile.aheadOf', { name: lastName(mate.id) })
                  : t('profile.behindOf', { name: lastName(mate.id) })
              }
              color={color}
            />
            <StatTile
              label={t('profile.avgVsTeammate')}
              value={(() => {
                const d = per(teammate.h2h.points[0] - teammate.h2h.points[1], teammate.h2h.weekends);
                return `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`;
              })()}
              sub={t('profile.avgSub', {
                mine: per(teammate.h2h.points[0], teammate.h2h.weekends).toFixed(1),
                theirs: per(teammate.h2h.points[1], teammate.h2h.weekends).toFixed(1),
                name: lastName(mate.id),
              })}
              color={color}
            />
          </>
        ) : null}
      </StatTiles>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="profile-strips">
        <StripTile
          label={t('profile.wins')}
          value={stats.wins}
          sub={t('profile.sprintWins', { count: stats.sprintWins })}
          testId="tile-wins"
        >
          <RoundStrip rounds={rounds} kind="wins" color={color} />
        </StripTile>
        <StripTile
          label={t('profile.podiums')}
          value={stats.podiums}
          sub={t('profile.sprintPodiums', { count: sprintPodiums })}
          testId="tile-podiums"
        >
          <RoundStrip rounds={rounds} kind="podiums" color={color} />
        </StripTile>
        <StripTile
          label={t('profile.points')}
          value={stats.points}
          sub={t('profile.avgPoints', { points: per(stats.points, weekends).toFixed(1) })}
          testId="tile-points"
        >
          <RoundStrip rounds={rounds} kind="points" color={color} />
        </StripTile>
        <StripTile
          label={t('profile.poles')}
          value={stats.poles}
          sub={t('profile.fastestLaps', { count: stats.fastestLaps })}
          testId="tile-poles"
        >
          <RoundStrip rounds={rounds} kind="poles" color={color} />
        </StripTile>
      </div>
      <StripLegend color={color} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title={t('profile.evolution')}>
            <LineChart
              series={series}
              yFormat={(v) => String(v)}
              xTitle={t('season.round')}
              integerY
              ariaLabel={t('profile.evolution')}
              testId="profile-evolution"
            />
          </Card>
        </div>
        <Card title={t('profile.distribution')} note={t('profile.sprintsExcluded')}>
          <FinishDistribution rounds={rounds} color={color} />
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Card title={t('profile.gridToFinish')} note={t('profile.gridToFinishNote')}>
          <GridToFinish rounds={rounds} />
        </Card>
        <div className="flex flex-col gap-4">
          {teammate && mate ? (
            <Card title={t('profile.h2h')}>
              <div className="mb-3 flex items-center justify-between">
                <Headshot urls={photo} name={driver.name} color={color} className="size-12" />
                <span className="flex flex-col items-center gap-0.5 text-xs text-ink-2">
                  <Link
                    to={`/drivers/${mate.id}?year=${season.year}`}
                    className="underline-offset-2 hover:underline"
                  >
                    {t('profile.openProfile', { name: mate.name })}
                  </Link>
                  <Link
                    to={`/drivers/compare?year=${season.year}&a=${driver.id}&b=${mate.id}`}
                    className="font-semibold underline-offset-2 hover:underline"
                    data-testid="profile-compare"
                  >
                    {t('driverCompare.full')}
                  </Link>
                </span>
                <Headshot urls={matePhoto} name={mate.name} color={mate.color} className="size-12" />
              </div>
              <HeadToHeadBars
                h2h={teammate.h2h}
                left={{ label: driver.code ?? driver.name, color }}
                right={{
                  label: mate.code ?? mate.name,
                  color: `color-mix(in srgb, ${mate.color ?? color} 45%, var(--ink-3))`,
                }}
              />
            </Card>
          ) : null}
          <Results season={season} profile={profile} />
        </div>
      </div>
    </div>
  );
}

/** The weekends one by one: grid, finish, sprint and points, with links to the results. */
function Results({ season, profile }: { season: SeasonResponse; profile: Profile }) {
  const { t } = useTranslation();
  const sprints = profile.rounds.some((r) => r.sprint);
  return (
    <Card title={t('profile.results')}>
      <div className="overflow-x-auto">
        <table className="f1-table w-full text-sm whitespace-nowrap tabular" data-testid="profile-results">
          <thead>
            <tr>
              <th className="pr-2 text-left">{t('season.gp')}</th>
              <th className="px-2 text-right">{t('profile.grid')}</th>
              <th className="px-2 text-right">{t('profile.finish')}</th>
              {sprints ? <th className="px-2 text-right">{t('profile.legend.sprint')}</th> : null}
              <th className="pl-2 text-right">{t('season.stat.points')}</th>
            </tr>
          </thead>
          <tbody>
            {profile.rounds
              .filter((r) => !r.upcoming)
              .map((r) => (
                <tr key={r.round} className="border-t border-line/50">
                  <td className="pr-2">
                    <Link
                      to={`/results/${season.year}/${r.round}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {r.name.replace(/ Grand Prix$/, '')}
                    </Link>
                    {r.pole ? (
                      <span className="ml-1.5 text-[0.625rem] font-bold text-accent">POLE</span>
                    ) : null}
                  </td>
                  <td className="px-2 text-right text-ink-2">{r.race?.grid ?? ''}</td>
                  <td className="px-2 text-right font-semibold">{resultText(r.race) || '–'}</td>
                  {sprints ? <td className="px-2 text-right text-ink-2">{resultText(r.sprint)}</td> : null}
                  <td className="pl-2 text-right font-semibold">
                    {(r.race?.points ?? 0) + (r.sprint?.points ?? 0) || ''}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
