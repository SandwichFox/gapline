import { boxStats, fastestLaps, filterLaps, formatLapTime, type SessionLaps } from '@gapline/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BoxPlot, type BoxRow } from '../../components/charts/BoxPlot';
import { Card } from '../../components/ui/Card';
import { LineChart, type Series } from '../../components/charts/LineChart';
import { Chip } from '../../components/ui/Panel';
import { Headshot, largeHeadshot } from '../../components/profile/parts';
import { StatTile, StatTiles } from '../../components/ui/StatTiles';
import { useHeadshots } from '../../lib/data/api';
import { dashedAmong } from '../../lib/session/focus';
import { QualiProgression } from './QualiProgression';

const CUTOFFS = [0, 1.05, 1.07, 1.1];

/** Lap time evolution, consistency and the fastest laps of a session. */
export function LapTimes({ data }: { data: SessionLaps }) {
  const { t } = useTranslation();
  const shots = useHeadshots(data.meta.year).data;
  const drivers = useMemo(
    () => data.drivers.filter((d) => (data.laps[d.num] ?? []).some((l) => l.time !== undefined)),
    [data],
  );
  const [picked, setPicked] = useState<string[]>(() => drivers.slice(0, 5).map((d) => d.num));
  const [includePit, setIncludePit] = useState(false);
  const [includeNeutral, setIncludeNeutral] = useState(false);
  const [cutoff, setCutoff] = useState(1.07);
  const [clock, setClock] = useState(true);

  // The cut-off is measured from the session's fastest lap.
  const sessionBest = useMemo(
    () =>
      Math.min(
        ...drivers.flatMap((d) =>
          filterLaps(data.laps[d.num] ?? [], { includeNeutralised: true }).map((l) => l.time),
        ),
      ),
    [data, drivers],
  );
  const filtered = useMemo(
    () =>
      new Map(
        drivers.map((d) => [
          d.num,
          filterLaps(data.laps[d.num] ?? [], {
            includePit,
            includeNeutralised: includeNeutral,
            cutoffRatio: cutoff || undefined,
            referenceMs: sessionBest,
          }),
        ]),
      ),
    [data, drivers, includePit, includeNeutral, cutoff, sessionBest],
  );
  const shown = drivers.filter((d) => picked.includes(d.num));
  // Look-alike colours (team-mates, similar liveries) are told apart by dashes.
  const dashed = dashedAmong(shown.map((d) => ({ id: d.num, color: d.color })));
  const fmt = (ms: number, digits = 3) => (clock ? formatLapTime(ms, digits) : (ms / 1000).toFixed(digits));

  const series: Series[] = shown.map((d) => ({
    id: d.num,
    label: d.tla,
    color: d.color,
    dashed: dashed.has(d.num),
    points: (filtered.get(d.num) ?? []).map((l) => ({ x: l.lap, y: l.time / 1000 })),
  }));
  const boxes: BoxRow[] = shown
    .map((d) => {
      const stats = boxStats((filtered.get(d.num) ?? []).map((l) => l.time / 1000));
      return stats ? { id: d.num, label: d.tla, color: d.color, stats } : undefined;
    })
    .filter((b): b is BoxRow => Boolean(b))
    .sort((a, b) => a.stats.median - b.stats.median);
  const fastest = fastestLaps(data.laps, 30);
  const byNum = new Map(drivers.map((d) => [d.num, d]));
  const toggle = (num: string) =>
    setPicked(picked.includes(num) ? picked.filter((n) => n !== num) : [...picked, num]);

  // The figures of the drivers chosen: the session's fastest lap, then the best and steadiest pace.
  const top = fastest[0];
  const topDriver = top ? byNum.get(top.num) : undefined;
  const steadiest = [...boxes].sort((a, b) => a.stats.q3 - a.stats.q1 - (b.stats.q3 - b.stats.q1))[0];
  const lapCount = shown.reduce((n, d) => n + (filtered.get(d.num)?.length ?? 0), 0);

  if (!drivers.length)
    return (
      <div className="flex flex-col gap-4" data-testid="lap-analysis">
        <QualiProgression data={data} />
        <p className="text-ink-3">{t('analysis.noLaps')}</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-4" data-testid="lap-analysis">
      <QualiProgression data={data} />
      <StatTiles testId="lap-figures">
        {top ? (
          <StatTile
            label={t('analysis.fastestLap')}
            value={<span className="text-t-purple">{fmt(top.ms)}</span>}
            sub={`${topDriver?.tla ?? top.num} · ${t('summary.onLap', { lap: top.lap })}`}
            color={topDriver?.color}
          />
        ) : null}
        {boxes[0] ? (
          <StatTile
            label={t('analysis.bestPace')}
            value={fmt(boxes[0].stats.median * 1000)}
            sub={`${boxes[0].label} · ${t('analysis.median')}`}
            color={boxes[0].color}
          />
        ) : null}
        {steadiest ? (
          <StatTile
            label={t('analysis.steadiest')}
            value={`±${((steadiest.stats.q3 - steadiest.stats.q1) / 2).toFixed(3)}`}
            sub={`${steadiest.label} · ${t('analysis.spread')}`}
            color={steadiest.color}
          />
        ) : null}
        <StatTile
          label={t('analysis.lapsShown')}
          value={lapCount}
          sub={t('analysis.ofDrivers', { count: shown.length })}
        />
      </StatTiles>

      <div
        className="flex flex-col gap-3 rounded-panel border border-line bg-surface-1 p-3"
        data-testid="lap-filters"
      >
        <div className="flex flex-wrap items-center gap-1">
          {drivers.map((d) => (
            <button
              key={d.num}
              type="button"
              aria-pressed={picked.includes(d.num)}
              onClick={() => toggle(d.num)}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                picked.includes(d.num) ? 'bg-surface-3 text-ink-1' : 'text-ink-3 hover:bg-surface-2'
              }`}
            >
              <span className="h-3 w-1 rounded-sm" style={{ background: d.color }} />
              {d.tla}
            </button>
          ))}
          <span className="ml-2 flex gap-1">
            <Chip onClick={() => setPicked(drivers.slice(0, 5).map((d) => d.num))}>{t('analysis.top5')}</Chip>
            <Chip onClick={() => setPicked(drivers.map((d) => d.num))}>{t('analysis.all')}</Chip>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={includePit} onChange={() => setIncludePit(!includePit)} />
            {t('analysis.includePit')}
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={includeNeutral}
              onChange={() => setIncludeNeutral(!includeNeutral)}
            />
            {t('analysis.includeNeutral')}
          </label>
          <label className="flex items-center gap-1.5">
            {t('analysis.cutoff')}
            <select
              value={cutoff}
              onChange={(e) => setCutoff(Number(e.target.value))}
              className="pill-select rounded-full px-2.5 py-0.5"
            >
              {CUTOFFS.map((c) => (
                <option key={c} value={c}>
                  {c ? `${Math.round(c * 100)} %` : t('analysis.cutoffOff')}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={!clock} onChange={() => setClock(!clock)} />
            {t('analysis.seconds')}
          </label>
        </div>
      </div>

      <Card title={t('analysis.evolution')}>
        {series.some((s) => s.points.length) ? (
          <LineChart
            series={series}
            height={300}
            yFormat={(v) => fmt(v * 1000, 1)}
            xTitle={t('charts.lap')}
            integerY={false}
            ariaLabel={t('analysis.evolution')}
            testId="lap-evolution"
          />
        ) : (
          <p className="text-sm text-ink-3">{t('analysis.noneSelected')}</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('analysis.consistency')} note={t('analysis.consistencyNote')}>
          {boxes.length ? (
            <BoxPlot rows={boxes} format={(v) => fmt(v * 1000, 1)} ariaLabel={t('analysis.consistency')} />
          ) : (
            <p className="text-sm text-ink-3">{t('analysis.noneSelected')}</p>
          )}
        </Card>
        <Card title={t('analysis.fastest')}>
          <div className="overflow-x-auto">
            <table className="f1-table w-full text-sm tabular" data-testid="fastest-laps">
              <thead>
                <tr>
                  <th className="text-right">{t('tower.pos')}</th>
                  <th className="px-2 text-left">{t('tower.driver')}</th>
                  <th className="text-right">{t('charts.lap')}</th>
                  <th className="px-2 text-right">{t('analysis.time')}</th>
                  <th className="text-right">{t('analysis.gap')}</th>
                </tr>
              </thead>
              <tbody>
                {fastest.map((f, i) => {
                  const d = byNum.get(f.num);
                  return (
                    <tr key={f.num} className="hover:bg-surface-2/60">
                      <td className="text-right font-display text-base font-bold">{i + 1}</td>
                      <td className="px-2">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Headshot
                            urls={[d && shots?.[d.tla] ? largeHeadshot(shots[d.tla]!) : undefined]}
                            name={d?.name ?? d?.tla ?? f.num}
                            color={d?.color}
                            className="size-8 text-[0.625rem]"
                          />
                          <span className="flex min-w-0 flex-col leading-tight">
                            <b className="font-display font-bold">{d?.tla ?? f.num}</b>
                            {d?.team ? (
                              <span className="truncate text-xs text-ink-3 max-sm:hidden">{d.team}</span>
                            ) : null}
                          </span>
                        </span>
                      </td>
                      <td className="text-right text-ink-2">{f.lap}</td>
                      <td className={`px-2 text-right ${i === 0 ? 'text-t-purple' : ''}`}>{fmt(f.ms)}</td>
                      <td className="text-right text-ink-2">
                        {i === 0 ? '' : `+${((f.ms - fastest[0]!.ms) / 1000).toFixed(3)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
