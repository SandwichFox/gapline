import { CAR, latestCarAt, selectDriverRows, type CarSample, type DriverRow } from '@gapline/core';
import { X } from 'lucide-react';
import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSession } from '../../lib/session/store';
import { formatSpeed, speedUnitLabel } from '../../lib/ui/format';
import { useSettings, type Settings } from '../../lib/ui/settings';
import { useUi } from '../../lib/ui/ui';
import { Empty } from '../ui/Panel';

const WINDOW_MS = 30_000;

const CX = 120;
const CY = 132;
const R_SPEED = 90;
const W_SPEED = 16;
const SPEED_START = -135;
const SPEED_END = 135;
const SPEED_SWEEP = SPEED_END - SPEED_START;

const R_PEDAL = 67;
const W_PEDAL = 20;
const T_START = -128;
const T_END = -38;
const B_TOP = 38;
const B_BOTTOM = 128;

/** Polar coordinates with 0° at 12 o'clock and clockwise positive. */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

/** Clockwise SVG arc path from `startDeg` to `endDeg` (in degrees from 12 o'clock). */
export function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const span = Math.max(0.01, Math.min(359.99, endDeg - startDeg));
  const [x0, y0] = polar(cx, cy, r, startDeg);
  const [x1, y1] = polar(cx, cy, r, startDeg + span);
  const largeArc = span > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/** Contrasting tick text colour over a team-coloured arc. */
function inkOn(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return '#090d16';
  const n = parseInt(hex, 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 65 ? '#090d16' : '#ffffff';
}

function useTelemetryDriver(driver?: string) {
  const state = useSession((s) => s.state);
  const selected = useUi((s) => s.selected);
  const cleared = useUi((s) => s.telemetryCleared);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const active = driver
    ? rows.find((r) => r.num === driver)
    : cleared
      ? rows.find((r) => r.num === selected)
      : (rows.find((r) => r.num === selected) ?? rows[0]);
  return { rows, active };
}

/** Header action chip (`HAD ×`) for the dashboard Telemetry panel. */
export function TelemetryActions() {
  const { t } = useTranslation();
  const capabilities = useSession((s) => s.capabilities);
  const clearTelemetry = useUi((s) => s.clearTelemetry);
  const { active } = useTelemetryDriver();

  if ((capabilities && !capabilities.carData) || !active) return null;

  return (
    <button
      type="button"
      data-testid="telemetry-driver-chip"
      onClick={clearTelemetry}
      onMouseDown={(e) => e.stopPropagation()}
      title={t('map.focus.deselect')}
      aria-label={`${active.tla} \u2013 ${t('map.focus.deselect')}`}
      style={{ borderColor: active.color }}
      className="inline-flex items-center gap-1.5 rounded border bg-surface-2/60 px-2 py-0.5 text-xs font-bold text-ink-1 transition-colors hover:bg-surface-2"
    >
      <span>{active.tla}</span>
      <X size={12} className="text-ink-3" />
    </button>
  );
}

/** Live circular telemetry gauge for the selected driver. */
export function Telemetry({ driver }: { driver?: string }) {
  const { t } = useTranslation();
  const capabilities = useSession((s) => s.capabilities);
  const telemetry = useSession((s) => s.telemetry);
  // Re-read the buffer a few times per second.
  const now = usePlaybackNow(250);
  useSession((s) => s.telemetryVersion);
  const select = useUi((s) => s.select);
  const speedUnit = useSettings((s) => s.speedUnit);
  const { rows, active } = useTelemetryDriver(driver);

  if (capabilities && !capabilities.carData) return <Empty>{t('telemetry.unavailable')}</Empty>;
  if (rows.length === 0) return <Empty>{t('telemetry.pick')}</Empty>;

  if (!active) {
    return (
      <div className="flex h-full flex-col justify-center gap-2.5 p-3" data-testid="telemetry">
        <p className="text-center text-xs text-ink-3">{t('telemetry.pick')}</p>
        <div className="grid grid-cols-4 gap-1.5" data-testid="telemetry-picker">
          {rows.map((r) => (
            <button
              key={r.num}
              type="button"
              data-testid="telemetry-pick-driver"
              data-driver={r.tla}
              onClick={() => select(r.num)}
              className="flex items-center justify-center gap-1.5 rounded border border-line bg-surface-2/80 px-2 py-1.5 text-xs font-bold hover:bg-surface-3"
            >
              <span className="h-3 w-1 rounded-sm" style={{ background: r.color }} />
              {r.tla}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const sample = latestCarAt(telemetry.car.get(active.num), now, WINDOW_MS);

  return (
    <div
      className="flex h-full flex-col items-center justify-center p-2"
      data-testid="telemetry"
      data-driver={active.tla}
    >
      <TelemetryGauge row={active} sample={sample} speedUnit={speedUnit} />
    </div>
  );
}

function TelemetryGauge({
  row,
  sample,
  speedUnit,
}: {
  row: DriverRow;
  sample: CarSample | undefined;
  speedUnit: Settings['speedUnit'];
}) {
  const { t } = useTranslation();
  const uid = useId();
  const throttlePathId = `${uid}-throttle`;
  const brakePathId = `${uid}-brake`;

  const maxSpeed = speedUnit === 'mph' ? 240 : 360;
  const step = maxSpeed / 6;
  const rawSpeed = sample ? (speedUnit === 'mph' ? sample[CAR.speed] * 0.621371 : sample[CAR.speed]) : 0;
  const clampedSpeed = Math.max(0, Math.min(maxSpeed, rawSpeed));
  const speedEndDeg = SPEED_START + (clampedSpeed / maxSpeed) * SPEED_SWEEP;

  const throttlePct = sample ? Math.max(0, Math.min(100, sample[CAR.throttle])) : 0;
  const rawBrake = sample?.[CAR.brake] ?? 0;
  const brakePct = Math.max(0, Math.min(100, rawBrake <= 1 ? rawBrake * 100 : rawBrake));

  const ticks = [0, 1, 2, 3, 4, 5, 6].map((i) => ({
    val: i * step,
    deg: SPEED_START + i * 45,
  }));

  return (
    <svg
      viewBox="0 0 240 240"
      className="mx-auto block h-full max-h-64 w-full max-w-64 select-none"
      role="img"
      aria-label={`${t('panels.telemetry')} \u2013 ${row.tla}`}
    >
      <defs>
        <path id={throttlePathId} d={arcPath(CX, CY, R_PEDAL - 3, T_START, T_END)} fill="none" />
        <path id={brakePathId} d={arcPath(CX, CY, R_PEDAL - 3, B_TOP, B_BOTTOM)} fill="none" />
      </defs>

      {/* Driver TLA */}
      <text
        x={CX}
        y={20}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={18}
        fontWeight={800}
        fill={row.color}
        letterSpacing="0.04em"
        data-testid="telemetry-driver"
      >
        {row.tla}
      </text>

      {/* Outer speed arc track and active fill */}
      <path
        d={arcPath(CX, CY, R_SPEED, SPEED_START, SPEED_END)}
        fill="none"
        stroke="var(--surface-2)"
        strokeWidth={W_SPEED}
        strokeLinecap="round"
      />
      {sample && clampedSpeed > 0 ? (
        <path
          d={arcPath(CX, CY, R_SPEED, SPEED_START, speedEndDeg)}
          fill="none"
          stroke={row.color}
          strokeWidth={W_SPEED}
          strokeLinecap="round"
          data-testid="telemetry-speed-arc"
        />
      ) : null}

      {/* Speed scale numbers along the outer arc */}
      {ticks.map(({ val, deg }) => {
        const [tx, ty] = polar(CX, CY, R_SPEED, deg);
        const covered = sample !== undefined && val <= clampedSpeed;
        return (
          <text
            key={val}
            x={tx}
            y={ty}
            transform={`rotate(${deg} ${tx.toFixed(2)} ${ty.toFixed(2)})`}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={8.5}
            fontWeight={700}
            fill={covered ? inkOn(row.color) : 'var(--ink-2)'}
            className="tabular"
          >
            {val}
          </text>
        );
      })}

      {/* Inner left: Throttle arc */}
      <path
        d={arcPath(CX, CY, R_PEDAL, T_START, T_END)}
        fill="none"
        stroke="var(--surface-2)"
        strokeWidth={W_PEDAL}
        strokeLinecap="round"
      />
      {throttlePct > 0 ? (
        <path
          d={arcPath(CX, CY, R_PEDAL, T_START, T_START + (throttlePct / 100) * (T_END - T_START))}
          fill="none"
          stroke="var(--t-green)"
          strokeWidth={W_PEDAL}
          strokeLinecap="round"
          data-testid="telemetry-throttle-arc"
        />
      ) : null}
      <text fontSize={8.5} fontWeight={800} letterSpacing="0.08em" fill="var(--ink-1)">
        <textPath href={`#${throttlePathId}`} startOffset="50%" textAnchor="middle">
          {t('telemetry.throttle').toUpperCase()}
        </textPath>
      </text>

      {/* Inner right: Brake arc */}
      <path
        d={arcPath(CX, CY, R_PEDAL, B_TOP, B_BOTTOM)}
        fill="none"
        stroke="var(--surface-2)"
        strokeWidth={W_PEDAL}
        strokeLinecap="round"
      />
      {brakePct > 0 ? (
        <path
          d={arcPath(CX, CY, R_PEDAL, B_BOTTOM - (brakePct / 100) * (B_BOTTOM - B_TOP), B_BOTTOM)}
          fill="none"
          stroke="var(--s-critical)"
          strokeWidth={W_PEDAL}
          strokeLinecap="round"
          data-testid="telemetry-brake-arc"
        />
      ) : null}
      <text fontSize={8.5} fontWeight={800} letterSpacing="0.08em" fill="var(--ink-1)">
        <textPath href={`#${brakePathId}`} startOffset="50%" textAnchor="middle">
          {t('telemetry.brake').toUpperCase()}
        </textPath>
      </text>

      {/* Center: Speed */}
      <text
        x={CX}
        y={CY - 12}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={38}
        fontWeight={800}
        fill="var(--ink-1)"
        className="tabular"
        data-testid="telemetry-speed"
      >
        {sample ? formatSpeed(sample[CAR.speed], speedUnit) : '\u2013'}
      </text>
      <text
        x={CX}
        y={CY + 13}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={10.5}
        fontWeight={700}
        fill="var(--ink-3)"
        letterSpacing="0.05em"
      >
        {speedUnitLabel(speedUnit).toUpperCase()}
      </text>

      {/* Center: RPM */}
      <text
        x={CX}
        y={CY + 42}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={21}
        fontWeight={800}
        fill="var(--ink-1)"
        className="tabular"
        data-testid="telemetry-rpm"
      >
        {sample ? Math.round(sample[CAR.rpm]) : '\u2013'}
      </text>
      <text
        x={CX}
        y={CY + 59}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={9.5}
        fontWeight={700}
        fill="var(--ink-3)"
        letterSpacing="0.05em"
      >
        {t('tower.rpm')}
      </text>

      {/* Bottom: Gear */}
      <text x={CX} y={CY + 92} textAnchor="middle">
        <tspan fontSize={11} fontWeight={700} fill="var(--ink-3)" letterSpacing="0.04em">
          {t('telemetry.gear').toUpperCase()}{' '}
        </tspan>
        <tspan
          fontSize={22}
          fontWeight={800}
          fill="var(--ink-1)"
          className="tabular"
          data-testid="telemetry-gear"
        >
          {sample ? (sample[CAR.gear] === 0 ? 'N' : sample[CAR.gear]) : '\u2013'}
        </tspan>
      </text>
    </svg>
  );
}
