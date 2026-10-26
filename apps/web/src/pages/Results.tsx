import type { ResultRow } from '@f1dash/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Chip } from '../components/Panel';
import { useResults } from '../lib/api';
import { formatDate } from '../lib/format';

type Tab = 'race' | 'sprint' | 'qualifying';

export function Results() {
  const { t } = useTranslation();
  const { year = '', round = '' } = useParams();
  const { data, isLoading, error } = useResults(Number(year), Number(round));
  const [tab, setTab] = useState<Tab>('race');
  const tabs = (['race', 'sprint', 'qualifying'] as Tab[]).filter((x) => !data || data[x].length > 0);
  const active = tabs.includes(tab) ? tab : (tabs[0] ?? 'race');
  const rows = data?.[active] ?? [];

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-6">
      {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {data ? (
        <>
          <div className="mb-3">
            <div className="text-xs text-ink-3">
              {t('replays.round', { round: data.round })} · {formatDate(data.date)}
            </div>
            <h1 className="text-xl font-semibold">
              {data.name} {data.year}
            </h1>
            <p className="text-sm text-ink-2">{data.circuit}</p>
          </div>
          <div className="mb-2 flex items-center gap-1">
            {tabs.map((x) => (
              <Chip key={x} active={active === x} onClick={() => setTab(x)}>
                {t(`results.${x}`)}
              </Chip>
            ))}
            <Link
              to={`/replays?year=${data.year}`}
              className="ml-auto text-sm text-ink-2 underline-offset-2 hover:underline"
            >
              {t('results.replay')}
            </Link>
          </div>
          {rows.length === 0 ? (
            <p className="text-ink-3">{t('results.none')}</p>
          ) : (
            <div className="glass overflow-x-auto rounded-panel border border-line bg-surface-1">
              <table className="w-full text-sm tabular" data-testid="results">
                <thead className="text-[0.625rem] tracking-wide text-ink-3 uppercase">
                  <tr>
                    <th className="w-10 px-3 py-2 text-right font-semibold">{t('tower.pos')}</th>
                    <th className="px-2 text-left font-semibold">{t('tower.driver')}</th>
                    {active === 'qualifying' ? (
                      <>
                        <th className="px-2 text-right font-semibold">Q1</th>
                        <th className="px-2 text-right font-semibold">Q2</th>
                        <th className="px-3 text-right font-semibold">Q3</th>
                      </>
                    ) : (
                      <>
                        <th className="px-2 text-right font-semibold">{t('results.grid')}</th>
                        <th className="px-2 text-right font-semibold">{t('tower.laps')}</th>
                        <th className="px-2 text-right font-semibold">{t('results.time')}</th>
                        <th className="px-2 text-right font-semibold">{t('results.fastest')}</th>
                        <th className="px-3 text-right font-semibold">{t('standings.points')}</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Row key={r.number + r.position} r={r} quali={active === 'qualifying'} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

function Row({ r, quali }: { r: ResultRow; quali: boolean }) {
  const finished = r.status === 'Finished' || /^\+\d+ Laps?$/.test(r.status) || /Lapped/.test(r.status);
  return (
    <tr className="border-t border-line/50">
      <td className="px-3 py-1.5 text-right font-semibold">{r.position}</td>
      <td className="px-2">
        <div className="flex items-center gap-2">
          <span className="h-4 w-1 shrink-0 rounded-sm" style={{ background: r.color ?? 'var(--ink-3)' }} />
          <span className="w-10 font-bold">{r.code}</span>
          <span className="text-ink-2">{r.name}</span>
          <span className="truncate text-xs text-ink-3">{r.team}</span>
        </div>
      </td>
      {quali ? (
        <>
          <td className="px-2 text-right">{r.q1 ?? ''}</td>
          <td className="px-2 text-right">{r.q2 ?? ''}</td>
          <td className="px-3 text-right">{r.q3 ?? ''}</td>
        </>
      ) : (
        <>
          <td className="px-2 text-right text-ink-2">{r.grid ?? '–'}</td>
          <td className="px-2 text-right text-ink-2">{r.laps}</td>
          <td className={`px-2 text-right ${finished ? '' : 'text-ink-3'}`}>{r.time ?? r.status}</td>
          <td
            className={`px-2 text-right ${r.fastestLapRank === 1 ? 'font-semibold text-t-purple' : 'text-ink-2'}`}
          >
            {r.fastestLap ?? ''}
          </td>
          <td className="px-3 text-right font-semibold">{r.points || ''}</td>
        </>
      )}
    </tr>
  );
}
