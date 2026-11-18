// The timing tower's columns: position and driver, then those of the chosen view.

import {
  CAR,
  formatLapTime,
  type CarSample,
  type DriverRow,
  type QualiProjection,
  type TheoreticalBest,
  type TyreInfo,
} from '@gapline/core';
import type { TFunction } from 'i18next';
import type { CSSProperties, ReactNode } from 'react';
import { formatNumber, formatSpeed } from '../../lib/ui/format';
import type { ColumnId, TowerView } from '../../lib/ui/settings';
import { Gained } from '../panels/Gained';
import { TyreBadge } from '../ui/TyreBadge';
import {
  BrakeCell,
  BestLapCell,
  DriverCell,
  LastLapCell,
  PositionCell,
  DrsCell,
  GapCell,
  GearCell,
  SectorsBar,
  ThrottleCell,
  TrapCell,
  TyreCell,
} from './cells';

export interface Column {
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

export interface ColumnContext {
  t: TFunction;
  race: boolean;
  quali: boolean;
  /** Qualifying part in progress (1–3). */
  part?: number;
  /** The lap view's column toggles, with what the session can't show already switched off. */
  show: (id: ColumnId) => boolean;
  gapMode: 'gap' | 'interval';
  toggleGapMode: () => void;
  speedUnit: 'kmh' | 'mph';
  favorites: string[];
  toggleFavorite: (tla: string) => void;
  theo?: Map<string, TheoreticalBest | undefined>;
  tyres: Record<string, TyreInfo>;
  /** Latest car data sample of a driver at playback time. */
  car: (num: string) => CarSample | undefined;
  qualifying?: QualiProjection;
  /**
   * The Broadcast design: the driver's photo, code, number and status on one line (a wider column)
   * and the last lap as plain text (a narrower one).
   */
  broadcast?: boolean;
}

// Position and driver stay in view when the tower scrolls sideways on a narrow screen. The rows
// have 0.5rem padding and gaps; the shadows paint the row's background over those too.
const POS_WIDTH = '1.9rem';
const PIN_POS: CSSProperties = {
  left: '0.5rem',
  boxShadow: '-0.5rem 0 0 var(--pin-bg), 0.5rem 0 0 var(--pin-bg)',
};
const PIN_DRIVER: CSSProperties = {
  left: `calc(1rem + ${POS_WIDTH})`,
  boxShadow: '0.5rem 0 0 var(--pin-bg)',
};

const dash = <span className="text-ink-3">–</span>;
const lapTime = (ms: number | undefined, className = '') =>
  ms === undefined ? dash : <span className={className}>{formatLapTime(ms)}</span>;

function leadColumns(c: ColumnContext): Column[] {
  return [
    {
      id: 'pos',
      header: c.t('tower.pos'),
      width: POS_WIDTH,
      align: 'center',
      pin: PIN_POS,
      cell: (r) => <PositionCell row={r} />,
    },
    {
      id: 'driver',
      header: c.t('tower.driver'),
      width: c.broadcast ? '10.5rem' : '9.2rem',
      pin: PIN_DRIVER,
      cell: (r) => (
        <DriverCell
          row={r}
          favorite={c.favorites.includes(r.tla)}
          onFavorite={() => c.toggleFavorite(r.tla)}
        />
      ),
    },
  ];
}

function gapColumn(c: ColumnContext): Column {
  const { t, race, gapMode } = c;
  const label = race
    ? gapMode === 'interval'
      ? t('tower.interval')
      : t('tower.gap')
    : gapMode === 'interval'
      ? t('tower.toAhead')
      : t('tower.toFastest');
  return {
    id: 'gap',
    header: label,
    width: '4.6rem',
    align: 'right',
    title: t('tower.toggleGap'),
    onHeaderClick: c.toggleGapMode,
    cell: (r, i) => <GapCell row={r} index={i} race={race} mode={gapMode} />,
  };
}

const qualiColumn = (p: number): Column => ({
  id: `q${p + 1}`,
  header: `Q${p + 1}`,
  width: '4.6rem',
  align: 'right',
  cell: (r) => <span className={r.qualiTimes[p] ? '' : 'text-ink-3'}>{r.qualiTimes[p] ?? '–'}</span>,
});

const lastLapColumn = (c: ColumnContext): Column => ({
  id: 'last',
  header: c.t('tower.last'),
  width: c.broadcast ? '4.2rem' : '4.8rem',
  align: 'center',
  cell: (r) => <LastLapCell row={r} />,
});

const sectorColumns = (minis: boolean): Column[] => [
  {
    id: 'sectors',
    header: (
      <span className="grid grid-cols-3 gap-2 text-center">
        <span>S1</span>
        <span>S2</span>
        <span>S3</span>
      </span>
    ),
    width: '11.5rem',
    cell: (r) => <SectorsBar row={r} minis={minis} />,
  },
];

const lapsColumn = (c: ColumnContext): Column => ({
  id: 'laps',
  header: c.t('tower.laps'),
  width: '2.2rem',
  align: 'center',
  cell: (r) => <span className="text-ink-2">{r.laps || ''}</span>,
});

const gainedColumn = (c: ColumnContext): Column => ({
  id: 'gained',
  header: '+/−',
  width: '2.4rem',
  align: 'right',
  title: c.t('tower.gainedTitle'),
  cell: (r) => <Gained n={r.positionsGained} />,
});

/** Today's tower: the columns the user switched on in the settings. */
function lapView(c: ColumnContext): Column[] {
  const { t, race, quali, part, show } = c;
  const out: Column[] = [];
  if (show('gap')) out.push(gapColumn(c));
  if (quali) for (let p = 0; p < 3 && (part === undefined || p < part); p++) out.push(qualiColumn(p));
  if (show('lastLap')) out.push(lastLapColumn(c));
  if (show('bestLap') && !quali)
    out.push({
      id: 'best',
      header: t('tower.best'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => <BestLapCell row={r} />,
    });
  if (show('sectors')) out.push(...sectorColumns(show('miniSectors')));
  if (show('theoBest'))
    out.push({
      id: 'theo',
      header: t('tower.theoBest'),
      title: t('tower.theoBestTitle'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => {
        const tb = c.theo?.get(r.num);
        return tb ? (
          <span title={tb.gainMs ? t('tower.theoGain', { s: (tb.gainMs / 1000).toFixed(3) }) : undefined}>
            {formatLapTime(tb.ms)}
          </span>
        ) : (
          dash
        );
      },
    });
  if (show('speedTrap'))
    out.push({
      id: 'st',
      header: t('tower.speedTrap'),
      width: '3rem',
      align: 'right',
      cell: (r) => <TrapCell value={r.speeds.st} color={r.speeds.stColor} unit={c.speedUnit} />,
    });
  if (show('tyre'))
    out.push({
      id: 'tyre',
      header: t('tower.tyre'),
      width: '3.6rem',
      cell: (r) => <TyreCell row={r} info={c.tyres[r.num]} />,
    });
  if (show('pits') && race)
    out.push({
      id: 'pits',
      header: t('tower.pits'),
      width: '2rem',
      align: 'center',
      cell: (r) => <span className="text-ink-2">{r.pitStops || ''}</span>,
    });
  if (!race) out.push(lapsColumn(c));
  if (show('gained') && race) out.push(gainedColumn(c));
  return out;
}

/** Sector times with their mini-sectors, and the speed traps. */
function sectorView(c: ColumnContext): Column[] {
  const trap = (id: 'i1' | 'i2' | 'fl' | 'st', header: string): Column => ({
    id,
    header,
    width: '3rem',
    align: 'right',
    cell: (r) => <TrapCell value={r.speeds[id]} color={r.speeds[`${id}Color`]} unit={c.speedUnit} />,
  });
  return [
    lastLapColumn(c),
    ...sectorColumns(true),
    trap('i1', 'I1'),
    trap('i2', 'I2'),
    trap('fl', 'FL'),
    trap('st', 'ST'),
  ];
}

/** The tyres on the car and the stint so far. */
function tireView(c: ColumnContext): Column[] {
  const { t } = c;
  const num = (id: string, header: string, value: (i: TyreInfo) => ReactNode, title?: string): Column => ({
    id,
    header,
    title,
    width: '3rem',
    align: 'right',
    cell: (r) => {
      const info = c.tyres[r.num];
      return info ? value(info) : dash;
    },
  });
  return [
    {
      id: 'compound',
      header: t('tower.tyre'),
      width: '5.4rem',
      cell: (r) =>
        r.tyre.compound ? (
          <span className="inline-flex items-center gap-1.5">
            <TyreBadge compound={r.tyre.compound} size={17} />
            <span className="text-xs text-ink-2">
              {r.tyre.isNew === false ? t('tyres.used') : t('tower.newShort')}
            </span>
          </span>
        ) : (
          dash
        ),
    },
    num('age', t('tower.tyreAge'), (i) => i.age ?? '–', t('tower.tyreAgeTitle')),
    num('stint', t('tower.stint'), (i) => i.stint || '–'),
    num('stintLaps', t('tower.stintLaps'), (i) => i.stintLaps || '–'),
    num('stintStart', t('tower.stintStart'), (i) => i.stintStartLap ?? '–'),
    {
      id: 'stintBest',
      header: t('tower.stintBest'),
      title: t('tower.stintBestTitle'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => lapTime(c.tyres[r.num]?.bestStintLapMs),
    },
    num('lastPit', t('tower.lastPit'), (i) => i.lastPitLap ?? '–', t('tower.lastPitTitle')),
    num('pits', t('tower.pits'), (i) => i.pitStops || '–'),
  ];
}

/** Live car data of every driver. */
function carView(c: ColumnContext): Column[] {
  const { t } = c;
  return [
    {
      id: 'speed',
      header: t('tower.speed'),
      width: '3.4rem',
      align: 'right',
      cell: (r) => {
        const s = c.car(r.num);
        return s ? <span className="font-semibold">{formatSpeed(s[CAR.speed], c.speedUnit)}</span> : dash;
      },
    },
    {
      id: 'gear',
      header: t('tower.gear'),
      width: '2.4rem',
      align: 'center',
      cell: (r) => <GearCell sample={c.car(r.num)} />,
    },
    {
      id: 'rpm',
      header: t('tower.rpm'),
      width: '3.8rem',
      align: 'right',
      cell: (r) => {
        const s = c.car(r.num);
        return s ? <span className="text-ink-2">{formatNumber(s[CAR.rpm])}</span> : dash;
      },
    },
    {
      id: 'throttle',
      header: t('tower.throttle'),
      width: '5.6rem',
      cell: (r) => <ThrottleCell sample={c.car(r.num)} />,
    },
    {
      id: 'brake',
      header: t('tower.brake'),
      width: '3rem',
      align: 'center',
      cell: (r) => <BrakeCell sample={c.car(r.num)} />,
    },
    {
      id: 'drs',
      header: 'DRS',
      width: '2.6rem',
      align: 'center',
      cell: (r) => <DrsCell sample={c.car(r.num)} />,
    },
  ];
}

/** Where each car started and where it is now. */
function gridView(c: ColumnContext): Column[] {
  return [
    {
      id: 'grid',
      header: c.t('tower.grid'),
      width: '2.6rem',
      align: 'center',
      cell: (r) =>
        r.gridPos ? <span>{r.gridPos}</span> : <span className="text-ink-3">{c.t('grid.pit')}</span>,
    },
    gainedColumn(c),
    gapColumn(c),
    lapsColumn(c),
  ];
}

/** Times of each part and the distance to the cut-off. */
function qualiView(c: ColumnContext): Column[] {
  const q = c.qualifying;
  return [
    qualiColumn(0),
    qualiColumn(1),
    qualiColumn(2),
    {
      id: 'cutoff',
      header: c.t('tower.toCutoff'),
      title: c.t('tower.toCutoffTitle'),
      width: '4.6rem',
      align: 'right',
      cell: (r) => {
        if (r.knockedOut)
          return <span className="rounded bg-surface-3 px-1 text-[0.625rem] font-bold">KO</span>;
        const row = q?.rows.find((x) => x.num === r.num);
        if (!q?.advance || q.cutoffMs === undefined || row?.bestMs === undefined) return dash;
        const d = row.bestMs - q.cutoffMs;
        return (
          <span className={d > 0 ? 'text-s-critical' : 'text-t-green'}>
            {d > 0 ? '+' : d < 0 ? '−' : '±'}
            {(Math.abs(d) / 1000).toFixed(3)}
          </span>
        );
      },
    },
    lapsColumn(c),
  ];
}

const VIEW_COLUMNS: Record<TowerView, (c: ColumnContext) => Column[]> = {
  lap: lapView,
  sector: sectorView,
  tire: tireView,
  car: carView,
  grid: gridView,
  quali: qualiView,
};

export function towerColumns(view: TowerView, c: ColumnContext): Column[] {
  return [...leadColumns(c), ...VIEW_COLUMNS[view](c)];
}

/** Views that make sense for the session: grid in races, quali in qualifying, nothing beyond lap times when that is all there is. */
export function availableViews(s: { race: boolean; quali: boolean; lapsOnly: boolean }): TowerView[] {
  const out: TowerView[] = ['lap'];
  if (!s.lapsOnly) out.push('sector', 'tire', 'car');
  if (s.race) out.push('grid');
  if (s.quali) out.push('quali');
  return out;
}
