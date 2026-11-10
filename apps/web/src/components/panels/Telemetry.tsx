import { CAR, drsState, selectDriverRows, type CarSample } from '@gapline/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { dashedSet } from '../../lib/session/focus';
import { formatNumber, formatSpeed, speedUnitLabel } from '../../lib/ui/format';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { LineChart, type Series } from '../charts/LineChart';
import { Empty } from '../ui/Panel';

const WINDOW_MS = 30_000;

/** Live readout and recent traces for the selected driver (and the compared one). */
export function Telemetry({ driver }: { driver?: string }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const capabilities = useSession((s) => s.capabilities);
  const telemetry = useSession((s) => s.telemetry);
  // Re-read the buffer a few times per second.
  const now = usePlaybackNow(250);
  useSession((s) => s.telemetryVersion);
  const selected = useUi((s) => s.selected);
  const compare = useUi((s) => s.compare);
  const speedUnit = useSettings((s) => s.speedUnit);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const main = rows.find((r) => r.num === (driver ?? selected)) ?? rows[0];
  const other = driver ? undefined : rows.find((r) => r.num === compare && r.num !== main?.num);

  if (capabilities && !capabilities.carData) return <Empty>{t('telemetry.unavailable')}</Empty>;
  if (!main) return <Empty>{t('telemetry.pick')}</Empty>;

  const window = (num: string) => {
    const samples = telemetry.car.get(num) ?? [];
    return samples.filter((s) => s[0] > now - WINDOW_MS && s[0] <= now);
  };
  const latest = (num: string): CarSample | undefined => {
    const w = window(num);
    return w[w.length - 1];
  };
  const drivers = [main, ...(other ? [other] : [])];
  const dashed = dashedSet(rows);
  const channel = (idx: number, scale = 1, map: (v: number) => number = (v) => v * scale): Series[] =>
    drivers.map((r) => ({
      id: r.num,
      label: r.tla,
      color: r.color,
      dashed: dashed.has(r.num),
      points: window(r.num).map((s) => ({ x: (s[0] - now) / 1000, y: map(s[idx]!) })),
    }));
  const speedScale = speedUnit === 'mph' ? 0.621371 : 1;
  const traces: { key: string; series: Series[]; fmt: (v: number) => string; domain?: [number, number] }[] = [
    {
      key: 'speed',
      series: channel(CAR.speed, speedScale),
      fmt: (v) => formatNumber(v),
      domain: [0, speedUnit === 'mph' ? 230 : 360],
    },
    { key: 'throttle', series: channel(CAR.throttle), fmt: (v) => `${formatNumber(v)}%`, domain: [0, 100] },
    // Brake is on/off (0/1 or 0/100 depending on the source).
    {
      key: 'brake',
      series: channel(CAR.brake, 1, (v) => (v > 0 ? 100 : 0)),
      fmt: (v) => `${formatNumber(v)}%`,
      domain: [0, 100],
    },
    { key: 'gear', series: channel(CAR.gear), fmt: (v) => formatNumber(v), domain: [0, 8] },
  ];
  const hasData = traces[0]!.series.some((s) => s.points.length > 1);

  return (
    <div className="flex flex-col gap-2 p-2" data-testid="telemetry">
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${drivers.length}, minmax(0, 1fr))` }}
      >
        {drivers.map((r) => {
          const s = latest(r.num);
          const drs = drsState(s?.[CAR.drs]);
          return (
            <div key={r.num} className="rounded-md bg-surface-2 p-2">
              <div className="mb-1 flex items-center gap-1.5 text-sm font-bold">
                <span className="h-3.5 w-1 rounded-sm" style={{ background: r.color }} />
                {r.tla}
                <span
                  className={`ml-auto rounded px-1 text-[0.625rem] font-bold ${
                    drs === 'open'
                      ? 'bg-t-green text-page'
                      : drs === 'eligible'
                        ? 'bg-t-green/20 text-t-green'
                        : 'bg-surface-3 text-ink-3'
                  }`}
                >
                  DRS
                </span>
              </div>
              <div className="flex items-baseline gap-3">
                <span className="text-2xl font-semibold">
                  {s ? formatSpeed(s[CAR.speed], speedUnit) : '–'}
                </span>
                <span className="text-xs text-ink-3">{speedUnitLabel(speedUnit)}</span>
                <span className="ml-auto text-xl font-semibold" title={t('telemetry.gear')}>
                  {s ? (s[CAR.gear] === 0 ? 'N' : s[CAR.gear]) : '–'}
                </span>
              </div>
              <div className="mt-1 text-xs text-ink-2 tabular">
                {s ? `${formatNumber(s[CAR.rpm])} rpm` : ''}
              </div>
              <Bar label={t('telemetry.throttle')} value={s?.[CAR.throttle] ?? 0} color="var(--t-green)" />
              <Bar label={t('telemetry.brake')} value={s?.[CAR.brake] ? 100 : 0} color="var(--s-critical)" />
            </div>
          );
        })}
      </div>
      {hasData ? (
        traces.map((tr) => (
          <div key={tr.key}>
            <div className="px-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
              {t(`telemetry.${tr.key}`)}
              {tr.key === 'speed' ? ` (${speedUnitLabel(speedUnit)})` : ''}
            </div>
            <LineChart
              ariaLabel={t(`telemetry.${tr.key}`)}
              series={tr.series}
              yFormat={tr.fmt}
              xFormat={(v) => `${Math.round(v)}s`}
              xDomain={[-WINDOW_MS / 1000, 0]}
              yDomain={tr.domain}
              height={tr.key === 'speed' ? 120 : 80}
            />
          </div>
        ))
      ) : (
        <Empty>{t('telemetry.waiting')}</Empty>
      )}
    </div>
  );
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="mt-1 flex items-center gap-2 text-[0.625rem] text-ink-3">
      <span className="w-12">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }}
        />
      </span>
    </div>
  );
}
