import { isRaceLike, kindOfInfo, selectDriverRows, startingGrid, type DriverRow } from '@gapline/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { Gained } from './Gained';
import { Empty } from '../ui/Panel';
import { LiveFace } from '../driver/LiveFace';

/** The starting grid as it is painted on the track: two staggered columns, pole on the left. */
export function StartingGrid() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const grid = useMemo(() => startingGrid(rows), [rows]);

  if (!isRaceLike(kindOfInfo(state.topics.SessionInfo))) return <Empty>{t('grid.onlyRace')}</Empty>;
  if (!grid) return <Empty>{t('grid.empty')}</Empty>;
  return (
    <div className="p-3" data-testid="starting-grid">
      <div className="grid grid-cols-2 gap-x-3">
        <ol className="flex flex-col gap-2">
          {grid.slots
            .filter((_, i) => i % 2 === 0)
            .map((r) => (
              <Slot key={r.num} row={r} />
            ))}
        </ol>
        <ol className="flex flex-col gap-2 pt-6">
          {grid.slots
            .filter((_, i) => i % 2 === 1)
            .map((r) => (
              <Slot key={r.num} row={r} />
            ))}
        </ol>
      </div>
      {grid.pitLane.length ? (
        <div className="mt-4">
          <h3 className="mb-2 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('grid.pitLane')}
          </h3>
          <ol className="grid grid-cols-2 gap-2">
            {grid.pitLane.map((r) => (
              <Slot key={r.num} row={r} />
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

function Slot({ row }: { row: DriverRow }) {
  const { t } = useTranslation();
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  const out = row.retired || row.stopped;
  return (
    <li>
      <button
        type="button"
        data-testid="grid-slot"
        data-driver={row.tla}
        onClick={() => select(selected === row.num ? undefined : row.num)}
        aria-pressed={selected === row.num}
        className={`flex w-full items-center gap-2 rounded-md border-t-2 border-ink-3/60 px-2 py-1.5 text-left text-[0.8125rem] tabular ${
          selected === row.num ? 'bg-surface-3' : 'bg-surface-2 hover:bg-surface-3'
        } ${out ? 'opacity-45' : ''}`}
      >
        <span className="w-5 text-right text-xs font-bold text-ink-3">{row.gridPos ?? t('grid.pit')}</span>
        <LiveFace row={row} className="size-6 text-[0.5rem]" />
        <span className="font-bold tracking-wide" title={`${row.name} · ${row.team}`}>
          {row.tla}
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-xs">
          {out ? (
            <span className="font-semibold text-ink-3 uppercase">{t('tower.out')}</span>
          ) : row.position ? (
            <>
              <span className="text-ink-2">P{row.position}</span>
              <Gained n={row.positionsGained} />
            </>
          ) : null}
        </span>
      </button>
    </li>
  );
}
