// Race-pace runs in practice: every steady stint of five laps or more, with pace and degradation,
// filterable by compound, and the lap times over the run.

import { formatLapTime, selectDriverRows, selectLongRuns, type LongRun } from '@f1dash/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { LineChart } from './LineChart';
import { Chip, Empty, markScrolled } from './Panel';
import { TyreBadge } from './TyreBadge';

type Sort = 'pace' | 'deg' | 'laps';
const COMPOUNDS = ['SOFT', 'MEDIUM', 'HARD'];

export function LongRuns() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const select = useUi((s) => s.select);
  const selected = useUi((s) => s.selected);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const runs = useMemo(() => selectLongRuns(state), [state]);
  const [compound, setCompound] = useState<string>();
  const [sort, setSort] = useState<Sort>('pace');

  const shown = useMemo(() => {
    const list = runs.filter((r) => !compound || r.compound === compound);
    const key = (r: LongRun) => (sort === 'pace' ? r.medianMs : sort === 'deg' ? r.degMs : -r.laps.length);
    return [...list].sort((a, b) => key(a) - key(b));
  }, [runs, compound, sort]);

  if (!runs.length) return <Empty>{t('longRuns.none')}</Empty>;
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const fastest = shown[0]?.medianMs;
  // The chart shows the fastest runs of the list, and the selected driver's.
  const charted = shown.filter((r, i) => i < 6 || r.num === selected);
  // A second run in the same team colour is drawn dashed.
  const colours = new Set<string>();
  const series = charted.map((r) => {
    const color = byNum.get(r.num)?.color ?? 'var(--ink-2)';
    const dashed = colours.has(color);
    colours.add(color);
    return {
      id: `${r.num}-${r.fromLap}`,
      label: `${byNum.get(r.num)?.tla ?? r.num} ${r.compound?.[0] ?? ''}`,
      color,
      dashed,
      points: r.laps.map((l, i) => ({ x: i + 1, y: l.ms / 1000 })),
    };
  });

  return (
    <div className="flex h-full flex-col text-[0.8125rem]" data-testid="long-runs">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5 text-xs">
        <Chip active={!compound} onClick={() => setCompound(undefined)}>
          {t('longRuns.all')}
        </Chip>
        {COMPOUNDS.filter((c) => runs.some((r) => r.compound === c)).map((c) => (
          <Chip key={c} active={compound === c} onClick={() => setCompound(c)}>
            <span className="inline-flex items-center gap-1">
              <TyreBadge compound={c} size={13} />
              {t(`tyre.${c.toLowerCase()}`)}
            </span>
          </Chip>
        ))}
        <span className="ml-auto text-ink-3">{t('longRuns.sort')}</span>
        {(['pace', 'deg', 'laps'] as const).map((s) => (
          <Chip key={s} active={sort === s} onClick={() => setSort(s)}>
            {t(`longRuns.by.${s}`)}
          </Chip>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto" onScroll={markScrolled}>
        <table className="w-full tabular">
          <thead className="panel-sticky sticky top-0 bg-surface-1 text-[0.625rem] tracking-wide text-ink-3 uppercase">
            <tr>
              <th className="py-1 pl-2 text-left font-semibold">{t('longRuns.driver')}</th>
              <th className="text-left font-semibold">{t('longRuns.tyre')}</th>
              <th className="text-right font-semibold">{t('longRuns.laps')}</th>
              <th className="text-right font-semibold">{t('longRuns.pace')}</th>
              <th className="text-right font-semibold">{t('longRuns.gap')}</th>
              <th className="pr-2 text-right font-semibold">{t('longRuns.deg')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const row = byNum.get(r.num);
              return (
                <tr
                  key={`${r.num}-${r.fromLap}`}
                  onClick={() => select(r.num)}
                  className={`cursor-pointer border-t border-line/50 hover:bg-surface-2 ${r.num === selected ? 'bg-surface-2' : ''}`}
                  data-testid="long-run"
                >
                  <td className="py-1 pl-2">
                    <span className="font-semibold" style={{ color: row?.color }}>
                      {row?.tla ?? r.num}
                    </span>
                    <span className="ml-1.5 text-[0.6875rem] text-ink-3">{row?.team}</span>
                  </td>
                  <td>
                    <span className="inline-flex items-center gap-1">
                      <TyreBadge compound={r.compound} size={14} />
                      <span className="text-xs text-ink-2">{r.startAge ?? '–'}</span>
                    </span>
                  </td>
                  <td className="text-right text-ink-2">
                    {r.laps.length}
                    <span className="ml-1 text-[0.6875rem] text-ink-3">
                      L{r.fromLap}–{r.toLap}
                    </span>
                  </td>
                  <td className="text-right font-semibold">{formatLapTime(r.medianMs)}</td>
                  <td className="text-right text-ink-2">
                    {fastest !== undefined && r.medianMs > fastest
                      ? `+${((r.medianMs - fastest) / 1000).toFixed(3)}`
                      : ''}
                  </td>
                  <td className="pr-2 text-right">
                    {r.degMs >= 0 ? '+' : '−'}
                    {(Math.abs(r.degMs) / 1000).toFixed(3)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="px-2 pt-2">
          <LineChart
            height={170}
            ariaLabel={t('longRuns.chart')}
            xTitle={t('longRuns.lapOfRun')}
            series={series}
            yFormat={(v) => formatLapTime(v * 1000, 1)}
          />
        </div>
        <p className="px-2 py-1 text-[0.6875rem] text-ink-3">{t('longRuns.note')}</p>
      </div>
    </div>
  );
}
