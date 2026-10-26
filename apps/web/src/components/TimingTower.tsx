import {
  formatLapTime,
  isQualiLike,
  isRaceLike,
  kindOfInfo,
  parseGap,
  selectDriverRows,
  theoreticalBest,
  type CellColor,
  type DriverRow,
  type SegmentColor,
} from '@f1dash/core';
import { Star } from 'lucide-react';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatSpeed } from '../lib/format';
import { useSettings, type ColumnId } from '../lib/settings';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Empty } from './Panel';
import { TyreBadge } from './TyreBadge';

const CELL_COLOR: Record<CellColor, string> = {
  purple: 'text-t-purple',
  green: 'text-t-green',
  yellow: 'text-t-yellow',
  none: 'text-ink-3',
};

const SEGMENT_BG: Record<SegmentColor, string> = {
  purple: 'var(--t-purple)',
  green: 'var(--t-green)',
  yellow: 'var(--t-yellow)',
  pit: 'var(--t-pit)',
  none: 'var(--surface-3)',
};

// Position and driver stay in view when the tower scrolls sideways on a narrow screen. The rows
// have 0.5rem padding and gaps; the shadows paint the row's background over those too.
const POS_WIDTH = '2.1rem';
const PIN_POS: CSSProperties = {
  left: '0.5rem',
  boxShadow: '-0.5rem 0 0 var(--row-bg), 0.5rem 0 0 var(--row-bg)',
};
const PIN_DRIVER: CSSProperties = {
  left: `calc(1rem + ${POS_WIDTH})`,
  boxShadow: '0.5rem 0 0 var(--row-bg)',
};
const PINNED = 'sticky z-[1] flex items-center self-stretch bg-(--row-bg)';

interface Column {
  id: string;
  header: ReactNode;
  width: string;
  align?: 'right' | 'center';
  title?: string;
  /** Stays at the left edge when the tower scrolls sideways. */
  pin?: CSSProperties;
  onHeaderClick?: () => void;
  cell: (row: DriverRow, index: number) => ReactNode;
}

export function TimingTower() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const kind = kindOfInfo(state.topics.SessionInfo);
  const part = state.topics.TimingData?.SessionPart;
  const noEntries = state.topics.TimingData?.NoEntries;
  const { columns: visible, gapMode, favorites, speedUnit, set, toggleFavorite } = useSettings();
  const lapsOnly = useSession((s) => s.capabilities?.lapsOnly ?? false);
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  const openDrawer = useUi((s) => s.openDrawer);

  const race = isRaceLike(kind);
  const quali = isQualiLike(kind);
  // Lap-by-lap sessions have no sector, tyre or speed data.
  const show = (id: ColumnId) =>
    visible[id] &&
    !(
      lapsOnly &&
      (id === 'sectors' || id === 'miniSectors' || id === 'tyre' || id === 'speedTrap' || id === 'theoBest')
    );
  const theo = useMemo(
    () => (visible.theoBest ? new Map(rows.map((r) => [r.num, theoreticalBest(state, r.num)])) : undefined),
    [visible.theoBest, rows, state],
  );

  const columns: Column[] = [
    {
      id: 'pos',
      header: t('tower.pos'),
      width: POS_WIDTH,
      align: 'center',
      pin: PIN_POS,
      cell: (r) => <span className="font-bold">{r.showPosition && r.position ? r.position : '–'}</span>,
    },
    {
      id: 'driver',
      header: t('tower.driver'),
      width: '7.2rem',
      pin: PIN_DRIVER,
      cell: (r) => (
        <DriverCell row={r} favorite={favorites.includes(r.tla)} onFavorite={() => toggleFavorite(r.tla)} />
      ),
    },
  ];

  if (show('gap')) {
    const label = race
      ? gapMode === 'interval'
        ? t('tower.interval')
        : t('tower.gap')
      : gapMode === 'interval'
        ? t('tower.toAhead')
        : t('tower.toFastest');
    columns.push({
      id: 'gap',
      header: label,
      width: '4.6rem',
      align: 'right',
      title: t('tower.toggleGap'),
      onHeaderClick: () => set({ gapMode: gapMode === 'interval' ? 'gap' : 'interval' }),
      cell: (r, i) => <GapCell row={r} index={i} race={race} mode={gapMode} />,
    });
  }

  if (quali) {
    for (let p = 0; p < 3; p++) {
      if (part !== undefined && p >= part) break;
      columns.push({
        id: `q${p + 1}`,
        header: `Q${p + 1}`,
        width: '4.6rem',
        align: 'right',
        cell: (r) => <span className={r.qualiTimes[p] ? '' : 'text-ink-3'}>{r.qualiTimes[p] ?? '–'}</span>,
      });
    }
  }

  if (show('lastLap')) {
    columns.push({
      id: 'last',
      header: t('tower.last'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => <span className={CELL_COLOR[r.lastLap.color]}>{r.lastLap.value ?? '–'}</span>,
    });
  }

  if (show('bestLap') && !quali) {
    columns.push({
      id: 'best',
      header: t('tower.best'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => (
        <span className={r.bestLap.overallBest ? 'text-t-purple' : ''}>{r.bestLap.value ?? '–'}</span>
      ),
    });
  }

  if (show('sectors')) {
    for (let s = 0; s < 3; s++) {
      columns.push({
        id: `s${s + 1}`,
        header: `S${s + 1}`,
        width: '3.7rem',
        align: 'right',
        cell: (r) => <SectorCell row={r} index={s} minis={show('miniSectors')} />,
      });
    }
  }

  if (show('theoBest')) {
    columns.push({
      id: 'theo',
      header: t('tower.theoBest'),
      title: t('tower.theoBestTitle'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => {
        const tb = theo?.get(r.num);
        return tb ? (
          <span title={tb.gainMs ? t('tower.theoGain', { s: (tb.gainMs / 1000).toFixed(3) }) : undefined}>
            {formatLapTime(tb.ms)}
          </span>
        ) : (
          <span className="text-ink-3">–</span>
        );
      },
    });
  }

  if (show('speedTrap')) {
    columns.push({
      id: 'st',
      header: t('tower.speedTrap'),
      width: '3rem',
      align: 'right',
      cell: (r) => (
        <span className={CELL_COLOR[r.speeds.stColor]}>
          {r.speeds.st ? formatSpeed(Number(r.speeds.st), speedUnit) : '–'}
        </span>
      ),
    });
  }

  if (show('tyre')) {
    columns.push({
      id: 'tyre',
      header: t('tower.tyre'),
      width: '3.4rem',
      cell: (r) =>
        r.tyre.compound ? (
          <span className="inline-flex items-center gap-1">
            <TyreBadge compound={r.tyre.compound} size={17} />
            <span className="text-xs text-ink-2">{r.tyre.age ?? ''}</span>
            {r.tyre.isNew === false ? null : <span className="sr-only">{t('tower.newTyre')}</span>}
          </span>
        ) : null,
    });
  }

  if (show('pits') && race) {
    columns.push({
      id: 'pits',
      header: t('tower.pits'),
      width: '2rem',
      align: 'center',
      cell: (r) => <span className="text-ink-2">{r.pitStops || ''}</span>,
    });
  }

  if (!race) {
    columns.push({
      id: 'laps',
      header: t('tower.laps'),
      width: '2.2rem',
      align: 'center',
      cell: (r) => <span className="text-ink-2">{r.laps || ''}</span>,
    });
  }

  if (show('gained') && race) {
    columns.push({
      id: 'gained',
      header: '+/−',
      width: '2.4rem',
      align: 'right',
      title: t('tower.gainedTitle'),
      cell: (r) => <Gained n={r.positionsGained} />,
    });
  }

  if (rows.length === 0) return <Empty>{t('tower.empty')}</Empty>;

  const template = columns.map((c) => c.width).join(' ');
  // Elimination line in qualifying: cars below the next part's entry count drop out.
  const dropAfter = quali && part && noEntries?.[part] ? noEntries[part] : undefined;

  return (
    <div className="min-w-max text-[13px] tabular" role="table" aria-label={t('panels.timing')}>
      <div
        role="row"
        className="sticky top-0 z-10 grid h-7 grid-rows-[100%] items-center gap-x-2 border-b border-line bg-(--row-bg) px-2 text-[10px] font-semibold tracking-wide text-ink-3 uppercase [--row-bg:var(--surface-1)]"
        style={{ gridTemplateColumns: template }}
      >
        {columns.map((c) => (
          <div
            key={c.id}
            role="columnheader"
            title={c.title}
            onClick={c.onHeaderClick}
            className={`${alignClass(c.align, c.pin)} ${c.pin ? PINNED : ''} ${c.onHeaderClick ? 'cursor-pointer select-none hover:text-ink-1' : ''}`}
            style={c.pin}
          >
            {c.header}
          </div>
        ))}
      </div>
      {rows.map((r, i) => {
        const out = r.retired || r.stopped || r.knockedOut;
        const isSelected = selected === r.num;
        const style: CSSProperties = { gridTemplateColumns: template };
        return (
          <div
            key={r.num}
            role="row"
            data-testid="tower-row"
            data-driver={r.tla}
            aria-selected={isSelected}
            onClick={() => select(isSelected ? undefined : r.num)}
            onDoubleClick={() => openDrawer(r.num)}
            className={`grid h-[30px] cursor-pointer items-center select-none gap-x-2 bg-(--row-bg) px-2 ${
              isSelected
                ? '[--row-bg:var(--surface-3)]'
                : favorites.includes(r.tla)
                  ? '[--row-bg:var(--surface-2)]'
                  : '[--row-bg:var(--surface-1)] hover:[--row-bg:var(--surface-2)]'
            } ${out ? 'opacity-45' : ''} ${dropAfter && i === dropAfter - 1 ? 'border-b border-dashed border-s-critical' : 'border-b border-line/40'}`}
            style={style}
          >
            {columns.map((c) => (
              <div
                key={c.id}
                role="cell"
                className={`min-w-0 truncate ${alignClass(c.align, c.pin)} ${c.pin ? PINNED : ''}`}
                style={c.pin}
              >
                {c.cell(r, i)}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function alignClass(a: Column['align'], pinned?: CSSProperties) {
  // Pinned cells are flex boxes, aligned by justify rather than text-align.
  if (pinned) return a === 'right' ? 'justify-end' : a === 'center' ? 'justify-center' : '';
  return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : '';
}

function DriverCell({
  row,
  favorite,
  onFavorite,
}: {
  row: DriverRow;
  favorite: boolean;
  onFavorite: () => void;
}) {
  const { t } = useTranslation();
  const status = row.retired
    ? t('tower.out')
    : row.stopped
      ? t('tower.stopped')
      : row.inPit
        ? t('tower.inPit')
        : row.pitOut
          ? t('tower.pitOut')
          : undefined;
  return (
    <div className="group flex items-center gap-1.5">
      <span className="h-4 w-1 shrink-0 rounded-sm" style={{ background: row.color }} aria-hidden />
      <span className="font-bold tracking-wide" title={`${row.name} · ${row.team}`}>
        {row.tla}
      </span>
      <span className="text-[10px] text-ink-3">{row.num}</span>
      {status ? (
        <span
          className={`rounded px-1 text-[9px] font-bold uppercase ${
            row.inPit || row.pitOut ? 'bg-t-pit/20 text-t-pit' : 'bg-surface-3 text-ink-2'
          }`}
        >
          {status}
        </span>
      ) : null}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onFavorite();
        }}
        aria-label={favorite ? t('tower.unfavorite') : t('tower.favorite')}
        className={`ml-auto ${favorite ? 'text-s-warning' : 'text-ink-3 opacity-0 group-hover:opacity-100 focus:opacity-100'}`}
      >
        <Star size={12} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
}

function GapCell({
  row,
  index,
  race,
  mode,
}: {
  row: DriverRow;
  index: number;
  race: boolean;
  mode: 'gap' | 'interval';
}) {
  const { t } = useTranslation();
  if (race) {
    if (index === 0 || row.position === 1) return <span className="text-ink-2">{t('tower.leader')}</span>;
    const value = mode === 'interval' ? row.interval : row.gapToLeader;
    const gap = parseGap(value);
    const drs = mode === 'interval' && gap.kind === 'time' && gap.ms < 1000 && !row.inPit;
    return (
      <span
        className={drs ? 'font-semibold text-t-green' : row.catching ? 'text-t-green' : ''}
        title={drs ? t('tower.drsRange') : undefined}
      >
        {value || '–'}
      </span>
    );
  }
  const value = mode === 'interval' ? row.timeDiffToAhead : row.timeDiffToFastest;
  if (index === 0)
    return <span className="text-ink-2">{row.bestLap.value || row.qualiTimes.at(-1) || '–'}</span>;
  return <span>{value || '–'}</span>;
}

function SectorCell({ row, index, minis }: { row: DriverRow; index: number; minis: boolean }) {
  const s = row.sectors[index]!;
  return (
    <div className="flex flex-col items-end leading-none">
      <span className={s.value ? CELL_COLOR[s.color] : 'text-ink-3/60'}>{s.value ?? s.previous ?? '–'}</span>
      {minis && s.segments.length ? (
        <span className="mt-1 flex w-full gap-[2px]" aria-hidden>
          {s.segments.map((seg, i) => (
            <span key={i} className="h-[3px] flex-1 rounded-[1px]" style={{ background: SEGMENT_BG[seg] }} />
          ))}
        </span>
      ) : null}
    </div>
  );
}

function Gained({ n }: { n?: number }) {
  if (!n) return <span className="text-ink-3">–</span>;
  return n > 0 ? (
    <span className="text-t-green">▲{n}</span>
  ) : (
    <span className="text-s-critical">▼{Math.abs(n)}</span>
  );
}
