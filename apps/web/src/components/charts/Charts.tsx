import { formatLapTime, trackStatusSeverity } from '@gapline/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dashedSet, useFocusDrivers } from '../../lib/session/focus';
import { useUi } from '../../lib/ui/ui';
import { LineChart, type Series } from './LineChart';
import { HeadTabs, useHeadSlot } from '../ui/HeadTabs';
import { Chip, Empty, InPanelHead } from '../ui/Panel';

type Tab = 'laps' | 'positions' | 'gaps';
const TABS: Tab[] = ['laps', 'positions', 'gaps'];

export function Charts() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('laps');
  const [slow, setSlow] = useState(false);
  const head = useHeadSlot();
  const includeSlow =
    tab === 'laps' ? (
      <label className={`flex items-center gap-1 text-[0.6875rem] text-ink-2 ${head ? '' : 'ml-auto'}`}>
        <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} />
        {t('charts.includeSlow')}
      </label>
    ) : null;
  return (
    <div className="flex h-full flex-col">
      {head ? (
        <>
          <InPanelHead head={head}>
            <HeadTabs
              label={t('panels.charts')}
              items={TABS.map((x) => [x, t(`charts.${x}`)] as const)}
              value={tab}
              onChange={setTab}
            />
          </InPanelHead>
          {includeSlow ? <div className="flex px-4 pb-1">{includeSlow}</div> : null}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
          {TABS.map((x) => (
            <Chip key={x} active={tab === x} onClick={() => setTab(x)}>
              {t(`charts.${x}`)}
            </Chip>
          ))}
          {includeSlow}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {tab === 'laps' ? <LapTimes includeSlow={slow} /> : tab === 'positions' ? <Positions /> : <Gaps />}
      </div>
    </div>
  );
}

function LapTimes({ includeSlow }: { includeSlow: boolean }) {
  const { t } = useTranslation();
  const { rows, focus, state } = useFocusDrivers();
  const select = useUi((s) => s.select);
  const series = useMemo(() => {
    const dashed = dashedSet(rows);
    return focus.map((r): Series => ({
      id: r.num,
      label: r.tla,
      color: r.color,
      dashed: dashed.has(r.num),
      points: (state.derived.laps[r.num] ?? [])
        .filter(
          (l) =>
            l.time &&
            (includeSlow || (!l.pitIn && !l.pitOut && trackStatusSeverity(l.trackStatus) < 3 && l.lap > 1)),
        )
        .map((l) => ({ x: l.lap, y: l.time! / 1000 })),
    }));
  }, [rows, focus, state, includeSlow]);

  const ys = series.flatMap((s) => s.points.map((p) => p.y)).sort((a, b) => a - b);
  if (!ys.length) return <Empty>{t('charts.noLaps')}</Empty>;
  // Clip outliers so normal laps keep their resolution.
  const median = ys[ys.length >> 1]!;
  const top = includeSlow ? ys[ys.length - 1]! : Math.min(ys[ys.length - 1]!, median * 1.07);
  return (
    <LineChart
      testId="chart-laps"
      ariaLabel={t('charts.laps')}
      series={series.map((s) => ({ ...s, points: s.points.filter((p) => p.y <= top) }))}
      yFormat={(v) => formatLapTime(v * 1000, 1)}
      xTitle={t('charts.lap')}
      yDomain={[ys[0]! - 0.2, top + 0.2]}
      height={240}
      onSeriesClick={select}
    />
  );
}

function Positions() {
  const { t } = useTranslation();
  const { rows, focus, state } = useFocusDrivers();
  const select = useUi((s) => s.select);
  const focusNums = new Set(focus.map((r) => r.num));
  const dashed = dashedSet(rows);
  const series = rows.map((r): Series => ({
    id: r.num,
    label: r.tla,
    color: r.color,
    dashed: dashed.has(r.num),
    muted: !focusNums.has(r.num),
    points: [
      ...(r.gridPos ? [{ x: 0, y: r.gridPos }] : []),
      ...(state.derived.laps[r.num] ?? [])
        .filter((l) => l.position)
        .map((l) => ({ x: l.lap, y: l.position! })),
    ],
  }));
  if (!series.some((s) => s.points.length > 1)) return <Empty>{t('charts.noLaps')}</Empty>;
  return (
    <LineChart
      testId="chart-positions"
      ariaLabel={t('charts.positions')}
      series={series}
      yFormat={(v) => `P${v}`}
      xTitle={t('charts.lap')}
      invertY
      integerY
      yDomain={[1, Math.max(rows.length, 2)]}
      height={300}
      onSeriesClick={select}
    />
  );
}

function Gaps() {
  const { t } = useTranslation();
  const { rows, focus, state } = useFocusDrivers();
  const select = useUi((s) => s.select);
  const series = useMemo(() => {
    // Leader's crossing time of each lap = the earliest crossing.
    const leaderT = new Map<number, number>();
    for (const laps of Object.values(state.derived.laps)) {
      for (const l of laps) leaderT.set(l.lap, Math.min(leaderT.get(l.lap) ?? Infinity, l.t));
    }
    const dashed = dashedSet(rows);
    return focus.map((r): Series => ({
      id: r.num,
      label: r.tla,
      color: r.color,
      dashed: dashed.has(r.num),
      points: (state.derived.laps[r.num] ?? []).map((l) => ({
        x: l.lap,
        y: (l.t - leaderT.get(l.lap)!) / 1000,
      })),
    }));
  }, [rows, focus, state]);
  if (!series.some((s) => s.points.length)) return <Empty>{t('charts.noLaps')}</Empty>;
  return (
    <LineChart
      testId="chart-gaps"
      ariaLabel={t('charts.gaps')}
      series={series}
      yFormat={(v) => `+${v.toFixed(1)}`}
      xTitle={t('charts.lap')}
      invertY
      height={240}
      onSeriesClick={select}
    />
  );
}
