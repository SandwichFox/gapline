import {
  accelerations,
  compareLapsN,
  fastestLaps,
  filterLaps,
  formatLapTime,
  lapTrace,
  type AnalysisDriver,
  type LapTrace,
  type MultiComparison,
  type SessionLaps,
} from '@gapline/core';
import { Download, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LineChart, type Series } from '../../components/charts/LineChart';
import { telemetryCsvUrl, useLapTelemetries } from '../../lib/data/api';
import { dashedAmong } from '../../lib/session/focus';

const MAX_LAPS = 6;
const STEP_M = 5;

interface Pick {
  driver: string;
  lap?: number;
}

const km = (m: number) => (m / 1000).toFixed(1);

function fastestLapOf(data: SessionLaps, num: string): number | undefined {
  const laps = filterLaps(data.laps[num] ?? []);
  return laps.reduce<(typeof laps)[number] | undefined>((b, l) => (!b || l.time < b.time ? l : b), undefined)
    ?.lap;
}

/** Up to six laps compared over the lap distance: delta, speed, pedals, gear, RPM, g-forces, elevation. */
export function TelemetryAnalysis({ data, session }: { data: SessionLaps; session: string }) {
  const { t } = useTranslation();
  const drivers = data.drivers.filter((d) => (data.laps[d.num] ?? []).some((l) => l.time !== undefined));
  const [picks, setPicks] = useState<Pick[]>(() =>
    fastestLaps(data.laps, 2).map((f) => ({ driver: f.num, lap: f.lap })),
  );
  const resolved = picks.map((p) => ({ driver: p.driver, lap: p.lap ?? fastestLapOf(data, p.driver) }));
  const queries = useLapTelemetries(session, resolved);

  if (!data.telemetry) return <p className="mt-4 text-ink-3">{t('analysis.noTelemetry')}</p>;
  // Without a timed lap there is nothing to pick or fetch; don't wait for telemetry forever.
  if (!drivers.length) return <p className="mt-4 text-ink-3">{t('analysis.noLaps')}</p>;
  const byNum = new Map(drivers.map((d) => [d.num, d]));
  const traces = queries.map((q) => (q.data ? lapTrace(q.data, q.data.car, q.data.pos) : undefined));
  const ready = traces.length > 0 && traces.every((x): x is LapTrace => Boolean(x));
  const failed = queries.some((q) => q.isError);
  // Look-alike colours (team-mates, similar liveries) are told apart by dashes.
  const colors = resolved.map((p) => byNum.get(p.driver)?.color ?? 'var(--ink-1)');
  const dashed = dashedAmong(colors.map((color, i) => ({ id: String(i), color })));
  const style = resolved.map((p, i) => ({
    color: colors[i]!,
    dashed: dashed.has(String(i)),
    tla: byNum.get(p.driver)?.tla ?? p.driver,
  }));
  const set = (i: number, p: Pick) => setPicks(picks.map((x, k) => (k === i ? p : x)));
  // Each lap's time, its gap to the reference (the first) and its top speed once its trace is in.
  const times = resolved.map((p) => data.laps[p.driver]?.find((l) => l.lap === p.lap)?.time);
  const top = traces.map((tr) => (tr ? Math.max(...tr.points.map((x) => x.speed)) : undefined));

  return (
    <div className="flex flex-col gap-4" data-testid="telemetry-analysis">
      <div className="flex flex-col gap-2 rounded-panel border border-line bg-surface-1 p-3">
        {picks.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm" data-testid="telemetry-pick">
            <span
              className="h-1 w-5 rounded"
              style={{
                background: style[i]!.dashed
                  ? `repeating-linear-gradient(90deg, ${style[i]!.color} 0 4px, transparent 4px 7px)`
                  : style[i]!.color,
              }}
            />
            <select
              value={p.driver}
              aria-label={t('analysis.driverN', { n: i + 1 })}
              onChange={(e) => set(i, { driver: e.target.value })}
              className="pill-select rounded-full px-3 py-1 font-bold"
            >
              {drivers.map((d) => (
                <option key={d.num} value={d.num}>
                  {d.tla}
                </option>
              ))}
            </select>
            <LapSelect
              data={data}
              driver={byNum.get(p.driver)}
              lap={resolved[i]!.lap}
              onChange={(lap) => set(i, { ...p, lap })}
            />
            <span className="flex items-baseline gap-3 tabular" data-testid="telemetry-lap-info">
              {times[i] !== undefined ? <span className="font-bold">{formatLapTime(times[i])}</span> : null}
              {i === 0 ? (
                <span className="text-xs text-ink-3">{t('analysis.reference')}</span>
              ) : times[i] !== undefined && times[0] !== undefined ? (
                <span className={times[i]! <= times[0]! ? 'text-t-green' : 'text-ink-2'}>
                  {`${times[i]! - times[0]! >= 0 ? '+' : '−'}${(Math.abs(times[i]! - times[0]!) / 1000).toFixed(3)}`}
                </span>
              ) : null}
              {top[i] !== undefined ? (
                <span className="text-xs text-ink-3">
                  {t('analysis.topSpeed', { v: Math.round(top[i]!) })}
                </span>
              ) : null}
            </span>
            {resolved[i]!.lap !== undefined ? (
              <a
                href={telemetryCsvUrl(session, p.driver, resolved[i]!.lap!)}
                download
                data-testid="telemetry-csv"
                title={t('analysis.exportTelemetry', { tla: style[i]!.tla, lap: resolved[i]!.lap })}
                aria-label={t('analysis.exportTelemetry', { tla: style[i]!.tla, lap: resolved[i]!.lap })}
                className="rounded p-0.5 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
              >
                <Download size={14} />
              </a>
            ) : null}
            {picks.length > 1 ? (
              <button
                type="button"
                aria-label={t('analysis.remove')}
                onClick={() => setPicks(picks.filter((_, k) => k !== i))}
                className="rounded p-0.5 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
        ))}
        {picks.length < MAX_LAPS ? (
          <button
            type="button"
            onClick={() => {
              const next = drivers.find((d) => !picks.some((p) => p.driver === d.num)) ?? drivers[0];
              if (next) setPicks([...picks, { driver: next.num }]);
            }}
            className="inline-flex w-fit items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-sm font-semibold text-ink-2 hover:text-ink-1"
          >
            <Plus size={14} />
            {t('analysis.addLap')}
          </button>
        ) : null}
      </div>
      {failed ? (
        <p className="text-sm text-ink-3">{t('compare.unavailable')}</p>
      ) : !ready ? (
        <p className="text-sm text-ink-3">{t('common.loading')}</p>
      ) : (
        <Charts cmp={compareLapsN(traces as LapTrace[], 0, STEP_M)} style={style} />
      )}
    </div>
  );
}

function LapSelect({
  data,
  driver,
  lap,
  onChange,
}: {
  data: SessionLaps;
  driver?: AnalysisDriver;
  lap?: number;
  onChange: (lap: number) => void;
}) {
  const { t } = useTranslation();
  if (!driver) return null;
  const best = fastestLapOf(data, driver.num);
  const laps = (data.laps[driver.num] ?? []).filter((l) => l.time !== undefined).reverse();
  return (
    <select
      value={lap ?? ''}
      aria-label={t('analysis.lapOf', { tla: driver.tla })}
      onChange={(e) => onChange(Number(e.target.value))}
      className="pill-select rounded-full px-3 py-1 tabular"
    >
      {laps.map((l) => (
        <option key={l.lap} value={l.lap}>
          {t('compare.lapOption', { lap: l.lap, time: formatLapTime(l.time) })}
          {l.lap === best ? ' ★' : ''}
          {l.pitIn || l.pitOut ? ` (${t('tower.pits')})` : ''}
        </option>
      ))}
    </select>
  );
}

function Charts({
  cmp,
  style,
}: {
  cmp: MultiComparison;
  style: { color: string; dashed: boolean; tla: string }[];
}) {
  const { t } = useTranslation();
  const [hoverX, setHoverX] = useState<number>();
  const acc = cmp.laps.map((l) => accelerations(l.points, STEP_M));
  const series = (value: (lap: number, i: number) => number): Series[] =>
    cmp.laps.map((_, lap) => ({
      id: String(lap),
      label: style[lap]!.tla,
      color: style[lap]!.color,
      dashed: style[lap]!.dashed,
      points: cmp.d.map((d, i) => ({ x: d, y: value(lap, i) })),
    }));
  const common = {
    xFormat: km,
    xTitle: 'km',
    hoverX,
    onHoverX: setHoverX,
    xDomain: [0, cmp.lengthM] as [number, number],
  };
  const hasLat = acc.every((a) => a.gLat);
  // Heights come with the positions; the demo track and some feeds have none.
  const z = cmp.laps.map((l) => l.points.map((p) => p.z));
  const hasZ = z.every((lap) => lap.every((v) => v !== undefined)) && z.flat().some((v) => v !== z[0]![0]);
  const zMin = hasZ ? Math.min(...z.flat().map((v) => v!)) : 0;
  const charts: {
    key: string;
    height: number;
    series: Series[];
    yFormat: (v: number) => string;
    yDomain?: [number, number];
  }[] = [
    {
      key: 'delta',
      height: 120,
      series: series((lap, i) => cmp.laps[lap]!.deltaMs[i]! / 1000),
      yFormat: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`,
    },
    {
      key: 'speed',
      height: 160,
      series: series((lap, i) => cmp.laps[lap]!.points[i]!.speed),
      yFormat: (v) => String(Math.round(v)),
    },
    {
      key: 'throttle',
      height: 90,
      series: series((lap, i) => Math.min(100, cmp.laps[lap]!.points[i]!.throttle)),
      yFormat: (v) => `${Math.round(v)}`,
      yDomain: [0, 100],
    },
    {
      key: 'brake',
      height: 70,
      series: series((lap, i) => (cmp.laps[lap]!.points[i]!.brake > 0 ? 1 : 0)),
      yFormat: (v) => (v === 1 ? t('compare.on') : ''),
      yDomain: [0, 1],
    },
    {
      key: 'gear',
      height: 90,
      series: series((lap, i) => cmp.laps[lap]!.points[i]!.gear),
      yFormat: (v) => String(v),
      yDomain: [0, 8],
    },
    {
      key: 'rpm',
      height: 110,
      series: series((lap, i) => cmp.laps[lap]!.points[i]!.rpm),
      yFormat: (v) => `${Math.round(v / 100) / 10}k`,
    },
    {
      key: 'gLong',
      height: 110,
      series: series((lap, i) => acc[lap]!.gLong[i]!),
      yFormat: (v) => v.toFixed(1),
    },
    ...(hasLat
      ? [
          {
            key: 'gLat',
            height: 110,
            series: series((lap, i) => acc[lap]!.gLat![i]!),
            yFormat: (v: number) => v.toFixed(1),
          },
        ]
      : []),
    ...(hasZ
      ? [
          {
            key: 'elevation',
            height: 100,
            series: series((lap, i) => (z[lap]![i]! - zMin) / 10),
            yFormat: (v: number) => `${Math.round(v)} m`,
          },
        ]
      : []),
  ];
  // One panel, the channels one under the other on the same distance, so a corner lines up down it.
  return (
    <section className="rounded-panel border border-line bg-surface-1 p-4">
      {charts.map((c, i) => (
        <div key={c.key} className={i ? 'mt-3 border-t border-line pt-3' : ''}>
          <h3 className="mb-1 font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t(`analysis.channel.${c.key}`)}
          </h3>
          <LineChart
            {...common}
            height={c.height}
            series={c.series}
            yFormat={c.yFormat}
            yDomain={c.yDomain}
            ariaLabel={t(`analysis.channel.${c.key}`)}
            testId={`telemetry-${c.key}`}
          />
        </div>
      ))}
    </section>
  );
}
