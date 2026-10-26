import { selectDriverRows, selectStints, type StintView } from '@f1dash/core';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useElementWidth } from '../lib/hooks';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Empty } from './Panel';
import { compoundColor, compoundLetter } from './TyreBadge';

const ROW = 20;
const LABEL = 44;

/** One row per driver, stints as bars along the lap axis. */
export function TyreStrategy() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const select = useUi((s) => s.select);
  const selected = useUi((s) => s.selected);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const stints = useMemo(() => selectStints(state), [state]);
  // The tooltip goes to the end of its document's body (the panel's own window when popped out):
  // inside a glass panel, `fixed` would be relative to the panel.
  const [hover, setHover] = useState<{
    num: string;
    stint: StintView;
    x: number;
    y: number;
    doc: Document;
  }>();
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const totalLaps = state.topics.LapCount?.TotalLaps;
  const maxLap = Math.max(
    totalLaps ?? 0,
    state.topics.LapCount?.CurrentLap ?? 0,
    ...Object.values(stints).map((s) => s.at(-1)?.endLap ?? 0),
  );

  if (!rows.length || maxLap === 0) return <Empty>{t('tyres.empty')}</Empty>;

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
      {hover
        ? createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-50 glass-menu rounded-menu border border-line bg-surface-2 px-2 py-1 text-xs shadow-lg"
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
          )
        : null}
    </div>
  );
}
