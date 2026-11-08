// A season's pit stops: the quickest, each team against the median stop of every race (pit lanes
// differ in length, so plain times would favour short ones), how steady each team was, and every
// race's quickest stop.

import { seasonPitStops, type SeasonResponse } from '@gapline/core';
import { ChevronLeft } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Card } from '../components/Card';
import { StatTile, StatTiles } from '../components/StatTiles';
import { TopBar } from '../components/TopBar';
import { usePitStops, useSeason } from '../lib/api';
import { SeasonState, teamName, useYear } from './Drivers';
import { YearSelect } from './Schedule';

const secs = (v: number) => `${v.toFixed(1)} s`;
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(2)} s`;
const shortName = (name: string) => name.replace(/ Grand Prix$/, '');

export function SeasonPitStops() {
  const { t } = useTranslation();
  const [year, setYear] = useYear();
  const season = useSeason(year);
  const pits = usePitStops(year);
  const stats = useMemo(
    () => (season.data && pits.data ? seasonPitStops(season.data, pits.data) : undefined),
    [season.data, pits.data],
  );
  return (
    <div className="page" data-testid="pit-season">
      <TopBar title={t('pitSeason.title')} className="mb-4">
        <Link
          to={`/teams?year=${year}`}
          className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink-1"
        >
          <ChevronLeft size={16} />
          {t('teams.all')}
        </Link>
        <YearSelect year={year} onChange={setYear} from={2012} />
      </TopBar>
      <SeasonState
        year={year}
        season={season.data}
        isLoading={season.isLoading || pits.isLoading}
        error={season.error ?? pits.error}
        onYear={setYear}
      />
      {season.data?.drivers.length && stats ? (
        stats.count ? (
          <Body season={season.data} stats={stats} />
        ) : (
          <p className="text-ink-2" data-testid="pit-season-empty">
            {t('pitSeason.none', { year })}
          </p>
        )
      ) : null}
    </div>
  );
}

function Body({ season, stats }: { season: SeasonResponse; stats: ReturnType<typeof seasonPitStops> }) {
  const { t } = useTranslation();
  const drivers = new Map(season.drivers.map((d) => [d.id, d]));
  const colorOf = (team: string) => season.teams.find((x) => x.id === team)?.color ?? 'var(--accent)';
  const driverName = (id: string) => drivers.get(id)?.name ?? id;
  const code = (id: string) => drivers.get(id)?.code ?? id;
  const fastest = stats.fastest[0]!;
  const standing = stats.stationary;
  const quickest = stats.teams[0];
  const steadiest = [...stats.teams].filter((x) => x.stops >= 5).sort((a, b) => a.spread - b.spread)[0];
  // The bars run either way from the median, scaled to the widest.
  const widest = Math.max(0.01, ...stats.teams.map((x) => Math.abs(x.delta)));

  return (
    <div className="flex flex-col gap-4">
      <StatTiles testId="pit-season-figures">
        <StatTile
          label={t('pitSeason.fastest')}
          value={signed(fastest.delta)}
          sub={`${secs(fastest.duration)} · ${code(fastest.driver)} · ${shortName(fastest.name)}`}
          color={colorOf(fastest.team)}
        />
        {quickest ? (
          <StatTile
            label={t('pitSeason.quickest')}
            value={teamName(season, quickest.id)}
            sub={t('pitSeason.vsMedian', { delta: signed(quickest.delta) })}
            color={colorOf(quickest.id)}
          />
        ) : null}
        {steadiest ? (
          <StatTile
            label={t('pitSeason.steadiest')}
            value={teamName(season, steadiest.id)}
            sub={t('pitSeason.spreadOf', { spread: steadiest.spread.toFixed(2) })}
            color={colorOf(steadiest.id)}
          />
        ) : null}
        {standing ? (
          <StatTile
            label={t('pitSeason.quickestStanding')}
            value={`${standing.fastest[0]!.stationary!.toFixed(1)} s`}
            sub={`${code(standing.fastest[0]!.driver)} · ${shortName(standing.fastest[0]!.name)}`}
            color={colorOf(standing.fastest[0]!.team)}
          />
        ) : null}
        <StatTile
          label={t('pitSeason.counted')}
          value={stats.count}
          sub={t('pitSeason.excluded', { count: stats.excluded })}
        />
      </StatTiles>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Card title={t('pitSeason.teams')} note={t('pitSeason.teamsNote')}>
          <ul className="flex flex-col gap-2" data-testid="pit-season-teams">
            {stats.teams.map((x) => {
              const color = colorOf(x.id);
              const width = `${(Math.abs(x.delta) / widest) * 50}%`;
              return (
                <li
                  key={x.id}
                  className="grid grid-cols-[8rem_1fr_4.5rem] items-center gap-2 text-sm sm:grid-cols-[10rem_1fr_4.5rem_5.5rem]"
                >
                  <Link
                    to={`/teams/${x.id}?year=${season.year}`}
                    className="flex min-w-0 items-center gap-1.5 font-semibold hover:underline"
                  >
                    <span className="h-3.5 w-1 shrink-0 rounded-sm" style={{ background: color }} />
                    <span className="truncate">{teamName(season, x.id)}</span>
                  </Link>
                  <div className="relative h-4 rounded-sm bg-surface-2" aria-hidden>
                    <span className="absolute inset-y-0 left-1/2 w-px bg-ink-3" />
                    <span
                      className="absolute inset-y-0.5 rounded-sm"
                      style={{
                        width,
                        background: color,
                        ...(x.delta < 0 ? { right: '50%' } : { left: '50%' }),
                      }}
                    />
                  </div>
                  <span className="text-right font-display font-bold tabular">{signed(x.delta)}</span>
                  <span className="text-right text-xs text-ink-3 tabular max-sm:hidden">
                    ±{x.spread.toFixed(2)} · {x.stops}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title={t('pitSeason.top')}>
          <div className="overflow-x-auto">
            <table className="f1-table w-full text-sm whitespace-nowrap tabular" data-testid="pit-season-top">
              <thead>
                <tr>
                  <th className="pr-2 text-left">#</th>
                  <th className="px-2 text-left">{t('pitSeason.driver')}</th>
                  <th className="px-2 text-left">{t('season.gp')}</th>
                  <th className="px-2 text-right">{t('pitSeason.lap')}</th>
                  <th className="px-2 text-right">{t('pitSeason.time')}</th>
                  <th className="pl-2 text-right">{t('pitSeason.delta')}</th>
                </tr>
              </thead>
              <tbody>
                {stats.fastest.map((s, i) => (
                  <tr key={`${s.round}-${s.driver}-${s.lap}`} className="border-t border-line/50">
                    <td className="pr-2 text-ink-3">{i + 1}</td>
                    <td className="px-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-3.5 w-1 rounded-sm" style={{ background: colorOf(s.team) }} />
                        <span className="font-semibold">{driverName(s.driver)}</span>
                      </span>
                    </td>
                    <td className="px-2">
                      <Link
                        to={`/results/${season.year}/${s.round}`}
                        className="underline-offset-2 hover:underline"
                      >
                        {shortName(s.name)}
                      </Link>
                    </td>
                    <td className="px-2 text-right text-ink-2">{s.lap}</td>
                    <td className="px-2 text-right text-ink-2">{s.duration.toFixed(3)}</td>
                    <td className="pl-2 text-right font-display font-bold">{signed(s.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {standing ? <Standing season={season} standing={standing} /> : null}

      <Card title={t('pitSeason.byRace')} note={t('pitSeason.note')}>
        <div className="overflow-x-auto">
          <table
            className="f1-table w-full text-sm whitespace-nowrap tabular"
            data-testid="pit-season-rounds"
          >
            <thead>
              <tr>
                <th className="pr-2 text-left">{t('season.gp')}</th>
                <th className="px-2 text-right">{t('pitSeason.stops')}</th>
                <th className="px-2 text-right">{t('pitSeason.median')}</th>
                <th className="px-2 text-left">{t('pitSeason.fastestStop')}</th>
                <th className="pl-2 text-right">{t('pitSeason.time')}</th>
              </tr>
            </thead>
            <tbody>
              {stats.rounds.map((r) => (
                <tr key={r.round} className="border-t border-line/50">
                  <td className="pr-2">
                    <Link
                      to={`/results/${season.year}/${r.round}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {shortName(r.name)}
                    </Link>
                  </td>
                  <td className="px-2 text-right text-ink-2">{r.stops}</td>
                  <td className="px-2 text-right text-ink-2">{r.median.toFixed(1)}</td>
                  <td className="px-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-3.5 w-1 rounded-sm"
                        style={{ background: colorOf(r.fastest.team) }}
                      />
                      {driverName(r.fastest.driver)}
                    </span>
                  </td>
                  <td className="pl-2 text-right font-semibold">{r.fastest.duration.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** Time standing in the box, the same on every track: each team's median and the quickest stops. */
function Standing({
  season,
  standing,
}: {
  season: SeasonResponse;
  standing: NonNullable<ReturnType<typeof seasonPitStops>['stationary']>;
}) {
  const { t } = useTranslation();
  const drivers = new Map(season.drivers.map((d) => [d.id, d]));
  const colorOf = (team: string) => season.teams.find((x) => x.id === team)?.color ?? 'var(--accent)';
  // The bars start a little under the quickest, so tenths of a second show.
  const slowest = Math.max(...standing.teams.map((x) => x.mean));
  const floor = Math.max(0, Math.min(...standing.teams.map((x) => x.mean)) - 0.3);
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2" data-testid="pit-season-standing">
      <Card title={t('pitSeason.standingTeams')} note={t('pitSeason.standingNote')}>
        <ul className="flex flex-col gap-2" data-testid="pit-standing-teams">
          {standing.teams.map((x) => (
            <li
              key={x.id}
              className="grid grid-cols-[8rem_1fr_3.5rem] items-center gap-2 text-sm sm:grid-cols-[10rem_1fr_3.5rem_6.5rem]"
            >
              <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                <span className="h-3.5 w-1 shrink-0 rounded-sm" style={{ background: colorOf(x.id) }} />
                <span className="truncate">{teamName(season, x.id)}</span>
              </span>
              <div className="h-4 rounded-sm bg-surface-2" aria-hidden>
                <div
                  className="h-full rounded-sm"
                  style={{
                    width: `${((x.mean - floor) / (slowest - floor || 1)) * 100}%`,
                    background: colorOf(x.id),
                  }}
                />
              </div>
              <span className="text-right font-display font-bold tabular">{x.mean.toFixed(2)}</span>
              <span className="text-right text-xs text-ink-3 tabular max-sm:hidden">
                {t('pitSeason.bestSlow', { best: x.best.stationary!.toFixed(1), count: x.slow })}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t('pitSeason.standingTop')}>
        <div className="overflow-x-auto">
          <table className="f1-table w-full text-sm whitespace-nowrap tabular" data-testid="pit-standing-top">
            <thead>
              <tr>
                <th className="pr-2 text-left">#</th>
                <th className="px-2 text-left">{t('pitSeason.driver')}</th>
                <th className="px-2 text-left">{t('season.gp')}</th>
                <th className="px-2 text-right">{t('pitSeason.lap')}</th>
                <th className="pl-2 text-right">{t('pitSeason.standing')}</th>
              </tr>
            </thead>
            <tbody>
              {standing.fastest.map((s, i) => (
                <tr key={`${s.round}-${s.driver}-${s.lap}`} className="border-t border-line/50">
                  <td className="pr-2 text-ink-3">{i + 1}</td>
                  <td className="px-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3.5 w-1 rounded-sm" style={{ background: colorOf(s.team) }} />
                      <span className="font-semibold">{drivers.get(s.driver)?.name ?? s.driver}</span>
                    </span>
                  </td>
                  <td className="px-2">
                    <Link
                      to={`/results/${season.year}/${s.round}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {shortName(s.name)}
                    </Link>
                  </td>
                  <td className="px-2 text-right text-ink-2">{s.lap}</td>
                  <td className="pl-2 text-right font-display font-bold">{s.stationary!.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
