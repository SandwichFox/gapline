import { selectDriverRows, selectStints, type DriverRow, type StintView } from '@gapline/core';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useElementWidth } from '../../lib/session/hooks';
import { useSession } from '../../lib/session/store';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { useUi } from '../../lib/ui/ui';
import { useHeadSlot } from '../ui/HeadTabs';
import { Empty, InPanelHead } from '../ui/Panel';
import { compoundColor, compoundLetter } from '../ui/TyreBadge';

const ROW = 20;
const LABEL = 44;
// The Broadcast design's lanes, after its mockup: the team's colour and code, a lane over the race
// distance with the laps to come hatched, the stints labelled with their laps, and the stops at the
// end of the row.
const TV = { row: 21, lane: 13, label: 58, stops: 58 };

/** One row per driver, stints as bars along the lap axis. */
export function TyreStrategy() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const select = useUi((s) => s.select);
  const selected = useUi((s) => s.selected);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const stints = useMemo(() => selectStints(state), [state]);
  // The tooltip goes to the end of its document's body (the panel's own window when popped out),
  // clear of the panel's overflow.
  const [hover, setHover] = useState<Hover>();
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const tv = useSettings((st) => isNewDesign(st.design));
  const head = useHeadSlot();
  const totalLaps = state.topics.LapCount?.TotalLaps;
  const currentLap = state.topics.LapCount?.CurrentLap;
  const maxLap = Math.max(
    totalLaps ?? 0,
    state.topics.LapCount?.CurrentLap ?? 0,
    ...Object.values(stints).map((s) => s.at(-1)?.endLap ?? 0),
  );

  if (!rows.length || maxLap === 0) return <Empty>{t('tyres.empty')}</Empty>;
  if (tv)
    return (
      <div ref={ref} className="relative px-4 pt-0.5 pb-3" data-testid="tyre-strategy">
        {head && currentLap ? (
          <InPanelHead head={head}>
            <span className="text-xs text-ink-3 tabular" data-testid="tyre-strategy-lap">
              {t('replay.lap', { lap: currentLap })}
              {totalLaps ? ` / ${totalLaps}` : ''}
            </span>
          </InPanelHead>
        ) : null}
        <Lanes
          width={Math.max(320, measured - 32)}
          rows={rows}
          stints={stints}
          maxLap={maxLap}
          now={currentLap}
          selected={selected}
          onSelect={(num) => select(selected === num ? undefined : num)}
          onHover={setHover}
        />
        {hover ? <StintTip hover={hover} /> : null}
      </div>
    );

  const width = Math.max(320, measured);
  const plot = width - LABEL - 8;
  const x = (lap: number) => LABEL + (lap / maxLap) * plot;
  const height = rows.length * ROW + 18;
  const ticks = [];
  const step = maxLap > 40 ? 10 : 5;
  for (let l = step; l < maxLap; l += step) ticks.push(l);

  return (
    <div ref={ref} className="relative px-2 py-1" data-testid="tyre-strategy">
      <svg width={width} height={height} className="block" role="img" aria-label={t('panels.tyres')}>
        {ticks.map((l) => (
          <g key={l}>
            <line x1={x(l)} x2={x(l)} y1={0} y2={height - 16} stroke="var(--grid)" strokeWidth={1} />
            <text x={x(l)} y={height - 4} textAnchor="middle" fontSize={10} fill="var(--ink-3)">
              {l}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = i * ROW;
          const list = stints[r.num] ?? [];
          return (
            <g
              key={r.num}
              onClick={() => select(selected === r.num ? undefined : r.num)}
              className="cursor-pointer"
              opacity={selected && selected !== r.num ? 0.45 : 1}
            >
              <text x={0} y={y + ROW / 2 + 4} fontSize={11} fontWeight={700} fill="var(--ink-1)">
                {r.tla}
              </text>
              {list.map((s, k) => {
                const last = k === list.length - 1;
                // The current stint runs to the driver's latest lap.
                const end = last ? Math.max(s.endLap, r.laps) : s.endLap;
                const x0 = x(s.startLap - 1);
                const x1 = Math.max(x0 + 4, x(end));
                return (
                  <g
                    key={k}
                    onMouseEnter={(e) =>
                      setHover({
                        num: r.num,
                        stint: { ...s, endLap: end },
                        x: e.clientX,
                        y: e.clientY,
                        doc: e.currentTarget.ownerDocument,
                      })
                    }
                    onMouseLeave={() => setHover(undefined)}
                  >
                    <rect
                      x={x0 + 1}
                      y={y + 3}
                      width={x1 - x0 - 2}
                      height={ROW - 6}
                      rx={4}
                      fill={compoundColor(s.compound)}
                      fillOpacity={s.isNew ? 0.9 : 0.55}
                    />
                    {x1 - x0 > 18 ? (
                      <text x={x0 + 6} y={y + ROW / 2 + 3.5} fontSize={10} fontWeight={700} fill="#0b0b0b">
                        {compoundLetter(s.compound)}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {hover ? <StintTip hover={hover} /> : null}
    </div>
  );
}

interface Hover {
  num: string;
  stint: StintView;
  x: number;
  y: number;
  doc: Document;
}

function StintTip({ hover }: { hover: Hover }) {
  const { t } = useTranslation();
  return createPortal(
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 rounded-menu border border-line bg-surface-2 px-2 py-1 text-xs shadow-lg"
      style={{ left: hover.x + 12, top: hover.y + 12 }}
    >
      <div className="font-semibold">
        {t(`tyre.${hover.stint.compound.toLowerCase()}`, { defaultValue: hover.stint.compound })}
        {hover.stint.isNew ? '' : ` · ${t('tyres.used')}`}
      </div>
      <div className="text-ink-2 tabular">
        {t('tyres.laps', { from: hover.stint.startLap, to: hover.stint.endLap })}
        {hover.stint.startAge ? ` · ${t('tyres.startAge', { n: hover.stint.startAge })}` : ''}
      </div>
    </div>,
    hover.doc.body,
  );
}

/** The Broadcast design's drawing (see TV). */
function Lanes({
  width,
  rows,
  stints,
  maxLap,
  now,
  selected,
  onSelect,
  onHover,
}: {
  width: number;
  rows: DriverRow[];
  stints: Record<string, StintView[]>;
  maxLap: number;
  now?: number;
  selected?: string;
  onSelect: (num: string) => void;
  onHover: (hover: Hover | undefined) => void;
}) {
  const { t } = useTranslation();
  const plot = width - TV.label - TV.stops;
  const x = (lap: number) => TV.label + (lap / maxLap) * plot;
  const height = rows.length * TV.row + 18;
  const top = (TV.row - TV.lane) / 2;
  const nowX = now ? x(Math.min(now, maxLap)) : undefined;
  const ticks = [1];
  const step = maxLap > 40 ? 10 : 5;
  for (let l = step; l < maxLap; l += step) ticks.push(l);
  ticks.push(maxLap);
  return (
    <svg width={width} height={height} className="block" role="img" aria-label={t('panels.tyres')}>
      <defs>
        <pattern
          id="tyre-lane-hatch"
          patternUnits="userSpaceOnUse"
          width="8"
          height="8"
          patternTransform="rotate(45)"
        >
          <rect width="4" height="8" fill="var(--ink-1)" fillOpacity={0.05} />
        </pattern>
      </defs>
      {rows.map((r, i) => {
        const y = i * TV.row;
        const list = stints[r.num] ?? [];
        return (
          <g
            key={r.num}
            onClick={() => onSelect(r.num)}
            className="cursor-pointer"
            opacity={selected && selected !== r.num ? 0.45 : 1}
            data-testid="tyre-lane"
          >
            <rect x={0} y={y + top} width={4} height={TV.lane} rx={2} fill={r.color} />
            <text
              x={11}
              y={y + TV.row / 2}
              dominantBaseline="central"
              fontSize={12}
              fontWeight={800}
              fill="var(--ink-1)"
              fontFamily="var(--font-display)"
            >
              {r.tla}
            </text>
            <rect x={x(0)} y={y + top} width={plot} height={TV.lane} rx={4} fill="var(--surface-2)" />
            {nowX !== undefined && nowX < x(maxLap) ? (
              <rect
                x={nowX}
                y={y + top}
                width={x(maxLap) - nowX}
                height={TV.lane}
                rx={4}
                fill="url(#tyre-lane-hatch)"
              />
            ) : null}
            {list.map((st, k) => {
              const last = k === list.length - 1;
              // The current stint runs to the driver's latest lap.
              const end = last ? Math.max(st.endLap, r.laps) : st.endLap;
              const x0 = x(st.startLap - 1);
              const x1 = Math.max(x0 + 4, x(end));
              const laps = end - st.startLap + 1;
              return (
                <g
                  key={k}
                  onMouseEnter={(e) =>
                    onHover({
                      num: r.num,
                      stint: { ...st, endLap: end },
                      x: e.clientX,
                      y: e.clientY,
                      doc: e.currentTarget.ownerDocument,
                    })
                  }
                  onMouseLeave={() => onHover(undefined)}
                >
                  <rect
                    x={x0 + 1}
                    y={y + top}
                    width={x1 - x0 - 2}
                    height={TV.lane}
                    rx={3}
                    fill={compoundColor(st.compound)}
                    fillOpacity={st.isNew ? 1 : 0.6}
                  />
                  {x1 - x0 > 30 ? (
                    <text
                      x={x0 + 5}
                      y={y + TV.row / 2}
                      dominantBaseline="central"
                      fontSize={9}
                      fontWeight={800}
                      fill="#111"
                      fontFamily="var(--font-display)"
                    >
                      {compoundLetter(st.compound)} {laps}
                    </text>
                  ) : null}
                </g>
              );
            })}
            <text
              x={width}
              y={y + TV.row / 2}
              dominantBaseline="central"
              textAnchor="end"
              fontSize={11}
              fill="var(--ink-3)"
            >
              {t('summary.stops', { count: Math.max(0, list.length - 1) })}
            </text>
          </g>
        );
      })}
      {nowX !== undefined ? (
        <line
          x1={nowX}
          x2={nowX}
          y1={0}
          y2={rows.length * TV.row}
          stroke="var(--ink-1)"
          strokeWidth={2}
          pointerEvents="none"
          data-testid="tyre-now"
        />
      ) : null}
      {ticks.map((l) => (
        <text key={l} x={x(l - 0.5)} y={height - 4} textAnchor="middle" fontSize={10} fill="var(--ink-3)">
          {l}
        </text>
      ))}
    </svg>
  );
}
