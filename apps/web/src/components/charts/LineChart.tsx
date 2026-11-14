// A small SVG line chart: one y axis, hairline grid, 2px lines, a snapping crosshair with a
// tooltip listing every highlighted series, and a legend when more than one series is highlighted.

import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useElementWidth } from '../../lib/session/hooks';

export interface Series {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  /** Drawn in the background, without legend or tooltip entry. */
  muted?: boolean;
  points: { x: number; y: number }[];
}

interface Props {
  series: Series[];
  height?: number;
  yFormat: (v: number) => string;
  xFormat?: (v: number) => string;
  xTitle?: string;
  invertY?: boolean;
  yDomain?: [number, number];
  xDomain?: [number, number];
  integerY?: boolean;
  onSeriesClick?: (id: string) => void;
  testId?: string;
  ariaLabel: string;
  /** Controlled crosshair, to keep several charts in sync. */
  hoverX?: number;
  onHoverX?: (x: number | undefined) => void;
  /** Hide the floating tooltip (for charts that show values elsewhere). */
  noTooltip?: boolean;
  /** Fixed y-axis ticks, for small charts. */
  yTicks?: number[];
}

const M = { top: 8, right: 14, bottom: 24, left: 50 };

export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step)
    ticks.push(Number(v.toFixed(10)));
  return ticks;
}

export function LineChart({
  series,
  height = 220,
  yFormat,
  xFormat = (v) => String(v),
  xTitle,
  invertY,
  yDomain,
  xDomain,
  integerY,
  onSeriesClick,
  testId,
  ariaLabel,
  hoverX: controlledHoverX,
  onHoverX,
  noTooltip,
  yTicks: fixedYTicks,
}: Props) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [ownHoverX, setOwnHoverX] = useState<number>();
  const hoverX = onHoverX ? controlledHoverX : ownHoverX;
  const setHoverX = onHoverX ?? setOwnHoverX;
  const highlighted = series.filter((s) => !s.muted);

  const { xs, x0, x1, y0, y1 } = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    const xsSet = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
    const ys = all.map((p) => p.y);
    return {
      xs: xsSet,
      x0: xDomain?.[0] ?? Math.min(...xsSet),
      x1: xDomain?.[1] ?? Math.max(...xsSet),
      y0: yDomain?.[0] ?? Math.min(...ys),
      y1: yDomain?.[1] ?? Math.max(...ys),
    };
  }, [series, xDomain, yDomain]);

  const w = Math.max(200, width);
  const iw = w - M.left - M.right;
  const ih = height - M.top - M.bottom;
  const sx = (x: number) => M.left + (x1 === x0 ? iw / 2 : ((x - x0) / (x1 - x0)) * iw);
  const sy = (y: number) => {
    const f = y1 === y0 ? 0.5 : (y - y0) / (y1 - y0);
    return M.top + (invertY ? f : 1 - f) * ih;
  };
  const yTicks =
    fixedYTicks ??
    (integerY && y1 - y0 <= 25
      ? range(Math.ceil(y0), Math.floor(y1), y1 - y0 > 12 ? 2 : 1)
      : niceTicks(y0, y1, 5));
  // Whole-number data (laps) keeps whole-number ticks.
  const integerX = xs.every((x) => Number.isInteger(x));
  const xTicks = niceTicks(x0, x1, Math.max(2, Math.floor(iw / 70))).filter(
    (v) => !integerX || Number.isInteger(v),
  );

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best: number | undefined;
    let bestD = Infinity;
    for (const x of xs) {
      const d = Math.abs(sx(x) - px);
      if (d < bestD) [best, bestD] = [x, d];
    }
    setHoverX(best);
  };

  const rows =
    hoverX === undefined
      ? []
      : highlighted
          .map((s) => ({ s, p: s.points.find((p) => p.x === hoverX) }))
          .filter((r): r is { s: Series; p: { x: number; y: number } } => Boolean(r.p))
          .sort((a, b) => (invertY ? a.p.y - b.p.y : b.p.y - a.p.y));

  if (!xs.length) return null;

  return (
    <div ref={ref} className="relative w-full" data-testid={testId}>
      {highlighted.length > 1 ? (
        <ul
          className="mb-1 flex flex-wrap gap-x-3 gap-y-0.5 px-1 text-[0.6875rem] text-ink-2"
          aria-label="Legend"
        >
          {highlighted.map((s) => (
            <li key={s.id} className="flex items-center gap-1">
              <LineKey color={s.color} dashed={s.dashed} />
              <button
                type="button"
                onClick={() => onSeriesClick?.(s.id)}
                className="min-h-6 min-w-6 hover:text-ink-1"
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <svg
        width={w}
        height={height}
        role="img"
        aria-label={ariaLabel}
        onPointerMove={onMove}
        onPointerLeave={() => setHoverX(undefined)}
        className="block touch-none"
      >
        {yTicks.map((v) => (
          <g key={`y${v}`}>
            <line x1={M.left} x2={w - M.right} y1={sy(v)} y2={sy(v)} stroke="var(--grid)" strokeWidth={1} />
            <text
              x={M.left - 6}
              y={sy(v)}
              textAnchor="end"
              dominantBaseline="central"
              fontSize={10}
              fill="var(--ink-3)"
              className="tabular"
            >
              {yFormat(v)}
            </text>
          </g>
        ))}
        <line
          x1={M.left}
          x2={w - M.right}
          y1={M.top + ih}
          y2={M.top + ih}
          stroke="var(--axis)"
          strokeWidth={1}
        />
        {xTicks.map((v) => (
          <text
            key={`x${v}`}
            x={sx(v)}
            y={height - 8}
            textAnchor="middle"
            fontSize={10}
            fill="var(--ink-3)"
            className="tabular"
          >
            {xFormat(v)}
          </text>
        ))}
        {xTitle ? (
          <text
            x={w - M.right}
            y={height - 8}
            textAnchor="end"
            fontSize={10}
            fill="var(--ink-3)"
            dx={-2}
            dy={-12}
          >
            {xTitle}
          </text>
        ) : null}
        {[...series.filter((s) => s.muted), ...highlighted].map((s) => (
          <path
            key={s.id}
            d={s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('')}
            fill="none"
            stroke={s.muted ? 'var(--surface-3)' : s.color}
            strokeWidth={s.muted ? 1.5 : 2}
            strokeDasharray={s.dashed ? '5 3' : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
            onClick={() => onSeriesClick?.(s.id)}
            className={onSeriesClick ? 'cursor-pointer' : undefined}
          />
        ))}
        {hoverX !== undefined ? (
          <g pointerEvents="none">
            <line
              x1={sx(hoverX)}
              x2={sx(hoverX)}
              y1={M.top}
              y2={M.top + ih}
              stroke="var(--ink-3)"
              strokeWidth={1}
            />
            {rows.map(({ s, p }) => (
              <circle
                key={s.id}
                cx={sx(p.x)}
                cy={sy(p.y)}
                r={4}
                fill={s.color}
                stroke="var(--surface-1)"
                strokeWidth={2}
              />
            ))}
          </g>
        ) : null}
      </svg>
      {hoverX !== undefined && rows.length && !noTooltip ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-6 z-10 min-w-28 rounded-menu border border-line bg-surface-2 px-2 py-1.5 text-xs shadow-lg"
          style={sx(hoverX) > w / 2 ? { right: w - sx(hoverX) + 10 } : { left: sx(hoverX) + 10 }}
        >
          <div className="mb-1 text-ink-3">{xTitle ? `${xTitle} ${xFormat(hoverX)}` : xFormat(hoverX)}</div>
          {rows.slice(0, 12).map(({ s, p }) => (
            <div key={s.id} className="flex items-center gap-2">
              <LineKey color={s.color} dashed={s.dashed} />
              <span className="font-semibold tabular">{yFormat(p.y)}</span>
              <span className="text-ink-2">{s.label}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function LineKey({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width={14} height={6} aria-hidden className="shrink-0">
      <line
        x1={1}
        x2={13}
        y1={3}
        y2={3}
        stroke={color}
        strokeWidth={2}
        strokeDasharray={dashed ? '4 2' : undefined}
        strokeLinecap="round"
      />
    </svg>
  );
}

function range(a: number, b: number, step: number): number[] {
  const out: number[] = [];
  for (let v = a; v <= b; v += step) out.push(v);
  return out;
}
