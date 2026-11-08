import type { StandingRow } from '@gapline/core';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { ChampionshipCharts } from '../components/ChampionshipCharts';
import { PodiumCards } from '../components/PodiumCards';
import { TitleFight } from '../components/TitleFight';
import { TopBar } from '../components/TopBar';
import { useSchedule, useSeason, useStandings } from '../lib/api';
import { YearSelect } from './Schedule';

export function Standings() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, isLoading, error } = useStandings(year);
  // The official tables stay the authority; the charts are computed from the season's results.
  const season = useSeason(year);
  const schedule = useSchedule(year);
  // Shown together with the calendar the title fight is reckoned from: one after the other, the
  // title fight would push the tables down as it comes in.
  const shown = schedule.isPending ? undefined : data;
  return (
    <div className="page">
      <TopBar
        title={t('standings.title')}
        subtitle={data?.round ? t('standings.afterRound', { round: data.round }) : undefined}
        className="mb-4"
      >
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1950} />
      </TopBar>
      {isLoading || (data && !shown) ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {shown && schedule.data ? <TitleFight standings={shown} schedule={schedule.data} /> : null}
      {shown?.drivers.length ? (
        <PodiumCards
          rows={shown.drivers}
          link={(id) => `/drivers/${id}?year=${year}`}
          testId="standings-podium"
        />
      ) : null}
      {shown ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Table
            title={t('standings.drivers')}
            rows={shown.drivers}
            showTeam
            link={(id) => `/drivers/${id}?year=${year}`}
            testId="driver-standings"
          />
          {shown.constructors.length ? (
            <Table
              title={t('standings.constructors')}
              rows={shown.constructors}
              link={(id) => `/teams/${id}?year=${year}`}
              testId="constructor-standings"
            />
          ) : null}
        </div>
      ) : null}
      {season.data ? <ChampionshipCharts season={season.data} /> : null}
    </div>
  );
}

function Table({
  title,
  rows,
  showTeam,
  link,
  testId,
}: {
  title: string;
  rows: StandingRow[];
  showTeam?: boolean;
  /** Where a row's name leads: the driver's or team's page. */
  link: (id: string) => string;
  testId: string;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...rows.map((r) => r.points));
  return (
    <section className="rounded-panel border border-line bg-surface-1 p-4">
      <h2 className="panel-title">{title}</h2>
      <div className="overflow-x-auto">
        <table className="f1-table w-full text-sm tabular" data-testid={testId}>
          <thead>
            <tr>
              <th className="w-10 px-3 py-1.5 text-right font-semibold">{t('tower.pos')}</th>
              <th className="px-2 text-left font-semibold">{t('standings.name')}</th>
              <th className="w-12 px-2 text-right font-semibold">{t('standings.wins')}</th>
              <th className="w-16 px-3 text-right font-semibold sm:w-40">{t('standings.points')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.name}-${r.positionText}`} className="border-t border-line/50">
                <td className="px-3 text-right font-semibold">{r.positionText}</td>
                <td className="px-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-4 w-1 shrink-0 rounded-sm"
                      style={{ background: r.color ?? 'var(--ink-3)' }}
                    />
                    {/* On a phone the team goes under the name. */}
                    <span className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-2">
                      {r.id ? (
                        <Link to={link(r.id)} className="font-medium underline-offset-2 hover:underline">
                          {r.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.name}</span>
                      )}
                      {showTeam ? <span className="truncate text-xs text-ink-3">{r.team}</span> : null}
                    </span>
                  </div>
                </td>
                <td className="px-2 text-right text-ink-2">{r.wins || ''}</td>
                <td className="px-3">
                  <div className="flex items-center justify-end gap-2">
                    <span
                      className="hidden h-2 max-w-24 flex-1 overflow-hidden rounded-full sm:block"
                      aria-hidden
                    >
                      <span
                        className="block h-full rounded-r-full"
                        style={{ width: `${(r.points / max) * 100}%`, background: r.color ?? 'var(--ink-3)' }}
                      />
                    </span>
                    <span className="w-12 text-right font-semibold">{r.points}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
