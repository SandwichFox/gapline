// The championships: the title fight, the top three as cards in the team's colour (the driver's
// photo over the team's logo, or the team's car), the full table with photos, logos, flags, the
// places gained or lost since the round before and the gap to the leader, then the season's charts.

import type { StandingRow, StandingsBy } from '@gapline/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { ChampionshipCharts } from '../components/charts/ChampionshipCharts';
import { DriverCard, TeamCard } from '../components/profile/cards';
import { DriverIdentity, TeamIdentity } from '../components/profile/identity';
import { Move, useStandingMoves } from '../components/charts/StandingsMove';
import { TitleFight } from '../components/charts/TitleFight';
import { TopBar } from '../components/ui/TopBar';
import { ShareCardButton } from '../components/ui/ShareCardButton';
import { useSchedule, useSeason, useStandings } from '../lib/data/api';
import { teamCar } from '../lib/data/f1media';
import { usePhotos } from '../lib/data/photos';
import { renderStandingsCard } from '../lib/ui/shareCard';
import { YearSelect } from './Schedule';
import { Choice } from './settings/controls';

export function Standings() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const by: StandingsBy = params.get('view') === 'teams' ? 'team' : 'driver';
  const set = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === 'view' });
  };
  const standings = useStandings(year);
  const { isLoading, error } = standings;
  // The official tables stay the authority; the charts and the movement are computed from the
  // season's results.
  const season = useSeason(year);
  const schedule = useSchedule(year);
  // Shown together with the calendar the title fight is reckoned from: one after the other, the
  // title fight would push the tables down as it comes in.
  const data = schedule.isPending ? undefined : standings.data;
  const photos = usePhotos(year, season.data);

  const moves = useStandingMoves(season.data, by, data?.round);

  const rows = by === 'driver' ? data?.drivers : data?.constructors;
  const leader = rows?.[0]?.points ?? 0;
  const lineUp = (team: string) =>
    (data?.drivers ?? [])
      .filter((d) => d.teamId === team && d.id)
      .map((d) => ({ id: d.id!, name: d.name }))
      .slice(0, 2);

  return (
    <div className="page">
      <TopBar
        title={t('standings.title')}
        subtitle={data?.round ? t('standings.afterRound', { round: data.round }) : undefined}
        className="mb-4"
      >
        {rows?.length ? (
          <ShareCardButton
            filename={`gapline_${year}_${by}_standings.png`}
            render={() =>
              renderStandingsCard({
                year,
                round: data?.round,
                by,
                rows,
                t,
                photos: (row) =>
                  by === 'driver'
                    ? row.id
                      ? photos(row.id, 640)
                      : []
                    : [row.id ? teamCar(row.id, year, 1200) : undefined],
              })
            }
            testId="standings-share-card"
          />
        ) : null}
        <Choice
          label={t('standings.view')}
          value={by}
          options={[
            ['driver', t('standings.drivers')],
            ['team', t('standings.constructors')],
          ]}
          onChange={(v) => set('view', v === 'team' ? 'teams' : undefined)}
        />
        <YearSelect year={year} onChange={(y) => set('year', String(y))} from={1950} />
      </TopBar>
      {isLoading || (standings.data && !data) ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {data && schedule.data ? <TitleFight standings={data} schedule={schedule.data} /> : null}
      {rows?.length ? (
        <>
          <ol className="grid gap-3 sm:grid-cols-3" data-testid="standings-podium">
            {rows.slice(0, 3).map((r, i) => (
              <li key={r.id ?? r.name}>
                {by === 'driver' ? (
                  <DriverCard
                    to={r.id ? `/drivers/${r.id}?year=${year}` : '#'}
                    name={r.name}
                    teamId={r.teamId}
                    teamName={r.team}
                    year={year}
                    color={r.color}
                    number={r.number}
                    nationality={r.nationality}
                    position={r.position ?? i + 1}
                    points={r.points}
                    gap={leader - r.points}
                    photos={r.id ? photos(r.id, 320) : []}
                    eager
                    className="h-44"
                  />
                ) : (
                  <TeamCard
                    to={`/teams/${r.id}?year=${year}`}
                    id={r.id ?? ''}
                    name={r.name}
                    year={year}
                    color={r.color}
                    position={r.position ?? i + 1}
                    points={r.points}
                    gap={leader - r.points}
                    drivers={r.id ? lineUp(r.id) : []}
                    photos={photos}
                  />
                )}
              </li>
            ))}
          </ol>
          <Table
            by={by}
            rows={rows}
            year={year}
            moves={moves}
            identity={(r) =>
              by === 'driver' ? (
                <DriverIdentity row={r} year={year} photos={r.id ? photos(r.id, 120) : []} />
              ) : (
                <TeamIdentity row={r} year={year} drivers={r.id ? lineUp(r.id) : []} />
              )
            }
          />
        </>
      ) : data && by === 'team' ? (
        <p className="text-ink-2" data-testid="standings-no-constructors">
          {t('standings.noConstructors', { year })}
        </p>
      ) : null}
      {season.data ? <ChampionshipCharts season={season.data} by={by} /> : null}
    </div>
  );
}

function Table({
  by,
  rows,
  year,
  moves,
  identity,
}: {
  by: StandingsBy;
  rows: StandingRow[];
  year: number;
  moves: Map<string, number>;
  identity: (r: StandingRow) => ReactNode;
}) {
  const { t } = useTranslation();
  const leader = rows[0]?.points ?? 0;
  const max = Math.max(1, leader);
  const link = (id: string) =>
    by === 'driver' ? `/drivers/${id}?year=${year}` : `/teams/${id}?year=${year}`;
  return (
    <section className="mt-4 overflow-x-auto rounded-panel border border-line bg-surface-1 px-2">
      <table
        className="f1-table w-full text-sm tabular"
        data-testid={by === 'driver' ? 'driver-standings' : 'constructor-standings'}
      >
        <thead>
          <tr>
            <th className="w-10 px-2 text-right">{t('tower.pos')}</th>
            <th className="w-10 px-1">
              <span className="sr-only">{t('standings.change')}</span>
            </th>
            <th className="px-2 text-left">{by === 'driver' ? t('tower.driver') : t('pits.team')}</th>
            <th className="w-14 px-2 text-right max-sm:hidden">{t('standings.wins')}</th>
            <th className="px-3 text-right sm:w-72">{t('standings.points')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const gap = leader - r.points;
            return (
              <tr key={`${r.name}-${r.positionText}`} className="hover:bg-surface-2/60">
                <td className="px-2 text-right font-display text-base font-bold">{r.positionText}</td>
                <td className="px-1">
                  <Move value={r.id ? moves.get(r.id) : undefined} />
                </td>
                <td className="px-2">
                  {r.id ? (
                    <Link to={link(r.id)} className="group block min-w-0" aria-label={r.name}>
                      {identity(r)}
                    </Link>
                  ) : (
                    identity(r)
                  )}
                </td>
                <td className="px-2 text-right text-ink-2 max-sm:hidden">{r.wins || ''}</td>
                <td className="px-3">
                  <div className="flex items-center justify-end gap-3">
                    <span
                      className="hidden h-1.5 max-w-36 flex-1 overflow-hidden rounded-full bg-surface-3 md:block"
                      aria-hidden
                    >
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${(r.points / max) * 100}%`, background: r.color ?? 'var(--ink-3)' }}
                      />
                    </span>
                    <span className="flex flex-col items-end sm:w-24 sm:flex-row sm:items-baseline sm:justify-end sm:gap-2">
                      <span className="font-display text-base font-bold">{r.points}</span>
                      <span className="text-xs text-ink-3" data-testid="standings-gap">
                        {gap ? `−${gap}` : t('standings.leader')}
                      </span>
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
