// Horizontal box plots, one row per entry: box from the first to the third quartile, median line,
// whiskers to the furthest values within 1.5 interquartile ranges, and outliers as dots.

import type { BoxStats } from '@gapline/core';
import { useElementWidth } from '../../lib/session/hooks';
import { niceTicks } from './LineChart';

export interface BoxRow {
  id: string;
  label: string;
  color: string;
  stats: BoxStats;
}

const ROW = 24;
const M = { left: 52, right: 14, top: 4, bottom: 22 };

export function BoxPlot({
  rows,
  format,
  ariaLabel,
}: {
  rows: BoxRow[];
  format: (v: number) => string;
  ariaLabel: string;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const lo = Math.min(...rows.map((r) => r.stats.min));
  const hi = Math.max(...rows.map((r) => r.stats.max));
  const ticks = niceTicks(lo, hi, 5);
  const x0 = Math.min(lo, ticks[0] ?? lo);
  const x1 = Math.max(hi, ticks.at(-1) ?? hi);
  const iw = Math.max(10, width - M.left - M.right);
  const sx = (v: number) => M.left + (x1 === x0 ? iw / 2 : ((v - x0) / (x1 - x0)) * iw);
  const height = M.top + rows.length * ROW + M.bottom;
  return (
    <div ref={ref} className="w-full">
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} data-testid="box-plot">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={sx(v)} x2={sx(v)} y1={M.top} y2={height - M.bottom} stroke="var(--grid)" />
              <text x={sx(v)} y={height - 6} fontSize={10} textAnchor="middle" fill="var(--ink-3)">
                {format(v)}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const y = M.top + i * ROW + ROW / 2;
            const s = r.stats;
            return (
              <g key={r.id} data-testid="box-row">
                <title>{`${r.label}: ${format(s.median)} (${s.n})`}</title>
                <text
                  x={M.left - 8}
                  y={y}
                  fontSize={11}
                  fontWeight={700}
                  textAnchor="end"
                  dominantBaseline="central"
                  fill="var(--ink-1)"
                >
                  {r.label}
                </text>
                <line
                  x1={sx(s.whiskerLo)}
                  x2={sx(s.whiskerHi)}
                  y1={y}
                  y2={y}
                  stroke={r.color}
                  strokeWidth={1.5}
                />
                <rect
                  x={sx(s.q1)}
                  y={y - 7}
                  width={Math.max(1, sx(s.q3) - sx(s.q1))}
                  height={14}
                  rx={2}
                  fill={r.color}
                  fillOpacity={0.35}
                  stroke={r.color}
                />
                <line
                  x1={sx(s.median)}
                  x2={sx(s.median)}
                  y1={y - 7}
                  y2={y + 7}
                  stroke="var(--ink-1)"
                  strokeWidth={2}
                />
                {s.outliers.map((o, k) => (
                  <circle key={k} cx={sx(o)} cy={y} r={2} fill={r.color} />
                ))}
              </g>
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}
