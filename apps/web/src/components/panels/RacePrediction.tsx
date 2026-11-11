// The race prediction: each car's chance of winning, a podium and points, its expected finish and
// what the estimate rests on, and the chances of the front-runners lap by lap.

import { selectDriverRows, type DriverOdds, type DriverRow } from '@gapline/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { usePrediction } from '../../lib/session/prediction';
import { useSession } from '../../lib/session/store';
import { LineChart, type Series } from '../charts/LineChart';
import { Empty } from '../ui/Panel';

/** Cars in the chart: the likeliest winners. */
const CHART_CARS = 5;

export const pct = (p: number) => (p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`);

export function RacePrediction() {
  const { t } = useTranslation();
  const { status, current, history } = usePrediction();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const byNum = useMemo(() => new Map(rows.map((r) => [r.num, r])), [rows]);

  if (status === 'notRace') return <Empty>{t('prediction.onlyRaces')}</Empty>;
  if (!current) return <Empty>{t('prediction.waiting')}</Empty>;

  const previous = history.get(current.lap - 1);
  const top = current.odds.slice(0, CHART_CARS).filter((o) => o.win > 0);
  const laps = [...history.keys()].sort((a, b) => a - b);
  const series: Series[] = top.map((o) => {
    const r = byNum.get(o.num);
    return {
      id: o.num,
      label: r?.tla ?? o.num,
      color: r?.color ?? 'var(--ink-3)',
      points: laps.map((lap) => ({ x: lap, y: (history.get(lap)?.[o.num] ?? 0) * 100 })),
    };
  });
  const left = current.totalLaps - current.lap;

  return (
    <div className="flex h-full flex-col" data-testid="race-prediction">
      <div className="scroll-thin min-h-0 flex-1 overflow-auto">
        <table className="w-full text-[0.8125rem] tabular">
          <thead className="sticky top-0 bg-surface-1 text-left text-[0.6875rem] text-ink-3">
            <tr>
              <th className="py-1 pl-3 font-medium">{t('prediction.driver')}</th>
              <th className="px-1 text-right font-medium">{t('prediction.win')}</th>
              <th className="px-1 text-right font-medium">{t('prediction.podium')}</th>
              <th className="px-1 text-right font-medium">{t('prediction.points')}</th>
              <th className="px-1 text-right font-medium" title={t('prediction.expectedTitle')}>
                {t('prediction.expected')}
              </th>
              <th className="pr-3 pl-2 font-medium">{t('prediction.basis')}</th>
            </tr>
          </thead>
          <tbody>
            {current.odds.map((o) => (
              <Row key={o.num} o={o} r={byNum.get(o.num)} before={previous?.[o.num]} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-line px-3 pt-2 pb-1">
        {series.length && laps.length >= 2 ? (
          <LineChart
            series={series}
            height={140}
            yFormat={(v) => `${Math.round(v)}%`}
            xFormat={(v) => (Number.isInteger(v) ? String(v) : '')}
            yDomain={[0, 100]}
            xDomain={[1, Math.max(2, current.totalLaps)]}
            testId="prediction-chart"
            ariaLabel={t('prediction.chart')}
          />
        ) : null}
        <p className="text-[0.6875rem] text-ink-3">
          {t('prediction.note', { runs: current.runs, laps: left })}
        </p>
      </div>
    </div>
  );
}

function Row({ o, r, before }: { o: DriverOdds; r?: DriverRow; before?: number }) {
  const { t } = useTranslation();
  const change = before === undefined ? 0 : o.win - before;
  const out = o.dnf >= 1;
  const basis = [
    o.paceDeltaMs !== undefined && Math.abs(o.paceDeltaMs) >= 50 && o.gapMs
      ? t('prediction.pace', {
          delta: `${o.paceDeltaMs > 0 ? '+' : '−'}${(Math.abs(o.paceDeltaMs) / 1000).toFixed(1)}`,
        })
      : undefined,
    o.stops ? t('prediction.stops', { count: o.stops }) : undefined,
    o.penaltyMs ? t('prediction.penalty', { s: Math.round(o.penaltyMs / 1000) }) : undefined,
  ].filter(Boolean);
  return (
    <tr
      className={`border-t border-line/50 ${out ? 'text-ink-3' : ''}`}
      data-testid="prediction-row"
      data-num={o.num}
    >
      <td className="py-1 pl-3">
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-1 rounded-sm" style={{ background: r?.color }} />
          <span className="font-semibold">{r?.tla ?? o.num}</span>
          {Math.abs(change) >= 0.02 ? (
            <span className={`text-[0.6875rem] ${change > 0 ? 'text-t-green' : 'text-s-critical'}`}>
              {change > 0 ? '▲' : '▼'}
              {Math.round(Math.abs(change) * 100)}
            </span>
          ) : null}
        </span>
      </td>
      <td className="px-1 text-right font-bold" data-testid="prediction-win">
        {out ? '–' : pct(o.win)}
      </td>
      <td className="px-1 text-right">{out ? '–' : pct(o.podium)}</td>
      <td className="px-1 text-right">{out ? '–' : pct(o.points)}</td>
      <td className="px-1 text-right text-ink-2">{out ? t('prediction.out') : o.expected.toFixed(1)}</td>
      <td className="truncate pr-3 pl-2 text-[0.6875rem] text-ink-3">{basis.join(' · ')}</td>
    </tr>
  );
}
