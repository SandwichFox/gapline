// The season's teams: a card each with its drivers (the overview), and a team's season on a page of
// its own: where it stands, its figures, its drivers and their duel, its points against the year
// before, and every weekend's results.

import {
  championshipOrder,
  teamProfile,
  type SeasonResponse,
  type TeamProfile as Profile,
} from '@gapline/core';
import { ChevronLeft, Timer } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Card } from '../components/Card';
import { LineChart, type Series } from '../components/LineChart';
import {
  Headshot,
  HeadToHeadBars,
  Nationality,
  resultText,
  TeamCar,
  TeamFactsList,
  TeamLogo,
} from '../components/profile/parts';
import { StatTile, StatTiles } from '../components/StatTiles';
import { TopBar } from '../components/TopBar';
import { useSeason } from '../lib/api';
import { teamCar } from '../lib/f1media';
import { teamFacts } from '../lib/teamfacts';
import { SeasonState, usePhotos, useYear } from './Drivers';
import { YearSelect } from './Schedule';

/** The drivers who raced for a team, most races first. */
function lineUp(season: SeasonResponse, team: string): string[] {
  const races = new Map<string, number>();
  for (const r of season.rounds)
    for (const [id, res] of Object.entries(r.race))
      if (res.team === team) races.set(id, (races.get(id) ?? 0) + 1);
  return [...races.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export function Teams() {
  const { t } = useTranslation();
  const [year, setYear] = useYear();
  const { data, isLoading, error } = useSeason(year);
  const photos = usePhotos(year, data);
  const order = useMemo(() => (data ? championshipOrder(data, 'team') : []), [data]);
  const drivers = useMemo(() => new Map(data?.drivers.map((d) => [d.id, d])), [data]);
  return (
    <div className="page" data-testid="teams">
      <TopBar title={t('teams.title')} className="mb-4">
        <Link
          to={`/teams/pitstops?year=${year}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-sm font-semibold text-ink-2 hover:text-ink-1"
          data-testid="teams-pitstops"
        >
          <Timer size={14} />
          {t('pitSeason.title')}
        </Link>
        <YearSelect year={year} onChange={setYear} from={1950} />
      </TopBar>
      <SeasonState year={year} season={data} isLoading={isLoading} error={error} onYear={setYear} />
      {data ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="team-cards">
          {order.map(({ id, position, points }) => {
            const team = data.teams.find((x) => x.id === id)!;
            const line = lineUp(data, id).slice(0, 2);
            return (
              <li key={id}>
                <Link
                  to={`/teams/${id}?year=${year}`}
                  className="podium-card relative flex h-48 flex-col overflow-hidden rounded-panel p-4 transition-transform hover:-translate-y-0.5"
                  style={{ '--team': team.color ?? 'var(--accent)' } as CSSProperties}
                  data-testid="team-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-display text-sm font-bold text-white/80">
                        {position ? `P${position}` : ''}
                      </span>
                      <span className="flex items-center gap-2 font-display text-2xl font-extrabold uppercase">
                        {teamCar(id, year) ? (
                          <TeamLogo
                            id={id}
                            year={year}
                            variant="white"
                            height={96}
                            className="h-7 w-9 shrink-0"
                          />
                        ) : null}
                        <span className="truncate">{team.name}</span>
                      </span>
                    </div>
                    <div className="flex -space-x-3">
                      {line.map((d) => {
                        const x = drivers.get(d);
                        return (
                          <Headshot
                            key={d}
                            urls={photos(d, 200)}
                            name={x?.name ?? d}
                            color={team.color}
                            className="size-14 border-2 border-white/30"
                          />
                        );
                      })}
                    </div>
                  </div>
                  <span className="mt-1 truncate text-xs text-white/75">
                    {line.map((d) => drivers.get(d)?.name ?? d).join(' · ')}
                  </span>
                  {teamCar(id, year) ? (
                    <TeamCar
                      id={id}
                      year={year}
                      width={700}
                      className="absolute right-2 -bottom-1 w-[62%] object-right-bottom drop-shadow-lg"
                    />
                  ) : (
                    <TeamLogo
                      id={id}
                      year={year}
                      className="absolute right-4 bottom-3 h-24 w-40 object-right-bottom opacity-90"
                    />
                  )}
                  <span className="relative mt-auto font-display text-lg font-bold">
                    {points} <span className="text-xs font-semibold">{t('home.pts')}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function TeamProfile() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const [year, setYear] = useYear();
  const { data, isLoading, error } = useSeason(year);
  const previous = useSeason(year - 1).data;
  const photos = usePhotos(year, data);
  const profile = useMemo(() => (data ? teamProfile(data, id) : undefined), [data, id]);
  return (
    <div className="page" data-testid="team-profile">
      <TopBar className="mb-4">
        <Link
          to={`/teams?year=${year}`}
          className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink-1"
        >
          <ChevronLeft size={16} />
          {t('teams.all')}
        </Link>
        <YearSelect year={year} onChange={setYear} from={1950} />
      </TopBar>
      <SeasonState year={year} season={data} isLoading={isLoading} error={error} onYear={setYear} />
      {data?.drivers.length && !profile ? (
        <p className="text-ink-2" data-testid="profile-missing">
          {t('teams.missing', { year })}
        </p>
      ) : null}
      {data && profile ? <Body season={data} previous={previous} profile={profile} photos={photos} /> : null}
    </div>
  );
}

function Body({
  season,
  previous,
  profile,
  photos,
}: {
  season: SeasonResponse;
  previous?: SeasonResponse;
  profile: Profile;
  photos: (id: string, size?: number) => (string | undefined)[];
}) {
  const { t } = useTranslation();
  const team = season.teams.find((x) => x.id === profile.id)!;
  const color = team.color ?? 'var(--accent)';
  const names = new Map(season.drivers.map((d) => [d.id, d]));
  const teams = new Map(season.teams.map((x) => [x.id, x]));
  const { standing, stats } = profile;
  const rival = standing.rival ? teams.get(standing.rival.id) : undefined;
  const code = (id: string) => names.get(id)?.code ?? names.get(id)?.name ?? id;
  const line = profile.h2h ? [profile.h2h.a, profile.h2h.b] : profile.drivers.slice(0, 2).map((d) => d.id);
  const second = `color-mix(in srgb, ${color} 45%, var(--ink-3))`;
  const car = Boolean(teamCar(profile.id, season.year));
  const facts = teamFacts(profile.id, season.year);

  const series = useMemo<Series[]>(() => {
    const out: Series[] = [
      {
        id: String(season.year),
        label: String(season.year),
        color,
        points: profile.cumulative.map((c) => ({ x: c.round, y: c.points })),
      },
    ];
    const before = previous ? teamProfile(previous, profile.id) : undefined;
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
        className={`podium-card relative flex items-end overflow-hidden rounded-panel p-5 ${car ? 'min-h-56 max-md:pb-28' : 'min-h-40'}`}
        style={{ '--team': color } as CSSProperties}
        data-testid="profile-header"
      >
        {car ? (
          <TeamCar
            id={profile.id}
            year={season.year}
            className="absolute right-4 bottom-2 w-[min(70%,36rem)] drop-shadow-xl md:right-36"
          />
        ) : (
          <TeamLogo
            id={profile.id}
            year={season.year}
            className="absolute top-1/2 right-36 h-32 w-56 -translate-y-1/2 object-right opacity-90 max-sm:hidden"
          />
        )}
        <div className="relative flex min-w-0 flex-1 flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3 font-display text-3xl font-extrabold uppercase md:text-4xl">
              {car ? (
                <TeamLogo
                  id={profile.id}
                  year={season.year}
                  variant="white"
                  height={128}
                  className="h-10 w-12 shrink-0"
                />
              ) : null}
              {team.name}
            </div>
            {team.nationality ? (
              <Nationality nationality={team.nationality} className="mt-1 text-sm text-white/80" />
            ) : null}
            <div className="mt-3 flex -space-x-3">
              {line.map((d) => (
                <Headshot
                  key={d}
                  urls={photos(d, 200)}
                  name={names.get(d)?.name ?? d}
                  color={color}
                  className="size-16 border-2 border-white/30"
                />
              ))}
            </div>
          </div>
          <div className="relative self-start text-right" data-testid="profile-standing">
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
              ? t('profile.leadOver', { name: rival?.name ?? '' })
              : t('profile.gapTo', { name: rival?.name ?? '' })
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
          label={t('profile.wins')}
          value={stats.wins}
          sub={t('profile.sprintWins', { count: stats.sprintWins })}
          color={color}
        />
        <StatTile label={t('profile.podiums')} value={stats.podiums} color={color} />
        <StatTile label={t('profile.oneTwos')} value={profile.oneTwos} color={color} />
        <StatTile label={t('profile.poles')} value={stats.poles} color={color} />
        <StatTile label={t('profile.dnfs')} value={stats.dnfs} color={color} />
      </StatTiles>

      {facts ? (
        <Card title={t('teamFacts.title')} note={t('teamFacts.source')}>
          <TeamFactsList facts={facts} />
        </Card>
      ) : null}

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
        <Card title={t('profile.teamDrivers')}>
          <ul className="flex flex-col gap-3" data-testid="team-drivers">
            {profile.drivers.map((d) => {
              const x = names.get(d.id);
              return (
                <li key={d.id}>
                  <Link
                    to={`/drivers/${d.id}?year=${season.year}`}
                    className="flex items-center gap-3 rounded-lg hover:bg-surface-2"
                  >
                    <Headshot
                      urls={photos(d.id, 200)}
                      name={x?.name ?? d.id}
                      color={color}
                      className="size-11"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-2 text-sm">
                        <span className="truncate font-semibold">{x?.name ?? d.id}</span>
                        <span className="font-bold tabular">{d.points}</span>
                      </span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-3">
                        <span
                          className="block h-full"
                          style={{ width: `${d.share * 100}%`, background: color }}
                        />
                      </span>
                      <span className="mt-0.5 block text-[0.6875rem] text-ink-3">
                        {t('profile.shareOf', { share: Math.round(d.share * 100) })} ·{' '}
                        {t('profile.races', { count: d.races })}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        {profile.h2h ? (
          <Card title={t('profile.h2h')}>
            <HeadToHeadBars
              h2h={profile.h2h.result}
              left={{ label: code(profile.h2h.a), color }}
              right={{ label: code(profile.h2h.b), color: second }}
            />
          </Card>
        ) : null}
        <div className={profile.h2h ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <Card title={t('profile.results')}>
            <div className="overflow-x-auto">
              <table className="f1-table w-full text-sm whitespace-nowrap tabular" data-testid="team-results">
                <thead>
                  <tr>
                    <th className="pr-2 text-left">{t('season.gp')}</th>
                    {line.map((d) => (
                      <th key={d} className="px-2 text-right">
                        {code(d)}
                      </th>
                    ))}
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
                        </td>
                        {line.map((d) => {
                          const res = r.results.find((x) => x.driver === d);
                          // A stand-in drove instead: their result, under their code.
                          const sub = !res ? r.results.find((x) => !line.includes(x.driver)) : undefined;
                          const shown = res ?? sub;
                          return (
                            <td key={d} className="px-2 text-right font-semibold">
                              {shown ? resultText(shown.race) || '–' : ''}
                              {sub ? (
                                <span className="ml-1 text-[0.625rem] text-ink-3">{code(sub.driver)}</span>
                              ) : null}
                            </td>
                          );
                        })}
                        <td className="pl-2 text-right font-semibold">{r.points || ''}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
