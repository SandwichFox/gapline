import type { StandingRow } from '@f1dash/core';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ChampionshipCharts } from '../components/ChampionshipCharts';
import { useSeason, useStandings } from '../lib/api';
import { YearSelect } from './Schedule';

export function Standings() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, isLoading, error } = useStandings(year);
  // The official tables stay the authority; the charts are computed from the season's results.
  const season = useSeason(year);
  return (
    <div className="mx-auto max-w-7xl p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t('standings.title')}</h1>
        {data?.round ? (
          <span className="text-sm text-ink-3">{t('standings.afterRound', { round: data.round })}</span>
        ) : null}
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1950} />
      </div>
      {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Table title={t('standings.drivers')} rows={data.drivers} showTeam testId="driver-standings" />
          {data.constructors.length ? (
            <Table
              title={t('standings.constructors')}
              rows={data.constructors}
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
  testId,
}: {
  title: string;
  rows: StandingRow[];
  showTeam?: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...rows.map((r) => r.points));
  return (
    <section className="glass rounded-panel border border-line bg-surface-1">
      <h2 className="border-b border-line px-3 py-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">
        {title}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular" data-testid={testId}>
          <thead className="text-[0.625rem] tracking-wide text-ink-3 uppercase">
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
                <td className="px-3 py-1.5 text-right font-semibold">{r.positionText}</td>
                <td className="px-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-4 w-1 shrink-0 rounded-sm"
                      style={{ background: r.color ?? 'var(--ink-3)' }}
                    />
                    {/* On a phone the team goes under the name. */}
                    <span className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-2">
                      <span className="font-medium">{r.name}</span>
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
