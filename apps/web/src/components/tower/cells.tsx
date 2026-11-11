import {
  CAR,
  drsState,
  parseGap,
  type CarSample,
  type CellColor,
  type DriverRow,
  type SegmentColor,
  type TyreInfo,
} from '@gapline/core';
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber, formatSpeed } from '../../lib/ui/format';
import { LiveFace } from '../driver/LiveFace';
import { TyreBadge } from '../ui/TyreBadge';
import { YouBadge } from '../ui/YouBadge';

export const CELL_COLOR: Record<CellColor, string> = {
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

/** The position in a small box: the leader's in the accent colour, a car that is out without one. */
export function PositionCell({ row }: { row: DriverRow }) {
  const out = row.retired || row.stopped || row.knockedOut;
  const pos = row.showPosition && row.position ? row.position : undefined;
  return (
    <span
      className={`grid size-7 place-items-center rounded-md font-display text-sm font-black ${
        out || !pos ? 'text-ink-3' : pos === 1 ? 'bg-accent text-white' : 'bg-surface-3 text-ink-1'
      }`}
    >
      {pos ?? '–'}
    </span>
  );
}

export function DriverCell({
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
    <div className="group flex items-center gap-2">
      <LiveFace row={row} className="size-8 text-[0.5625rem]" />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="flex items-baseline gap-1.5">
          <span
            className="font-display text-[0.9375rem] font-extrabold tracking-wide"
            title={`${row.name} · ${row.team}`}
          >
            {row.tla}
          </span>
          <span className="font-display text-[0.625rem] font-bold text-ink-3">{row.num}</span>
          {row.player ? <YouBadge /> : null}
        </span>
        {status ? (
          <span
            className={`w-fit rounded px-1 text-[0.5625rem] leading-[1.4] font-bold uppercase ${
              row.inPit || row.pitOut ? 'bg-t-pit/20 text-t-pit' : 'bg-surface-3 text-ink-2'
            }`}
          >
            {status}
          </span>
        ) : (
          <span className="truncate text-[0.625rem] text-ink-3">{row.team}</span>
        )}
      </span>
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

export function GapCell({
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
    if (index === 0 || row.position === 1)
      return (
        <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-ink-2 uppercase">
          {t('tower.leader')}
        </span>
      );
    const value = mode === 'interval' ? row.interval : row.gapToLeader;
    const gap = parseGap(value);
    const drs = mode === 'interval' && gap.kind === 'time' && gap.ms < 1000 && !row.inPit;
    return (
      <span
        className={`font-semibold ${drs ? 'text-t-green' : row.catching ? 'text-t-green' : ''}`}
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

/**
 * The three sectors as one slanted bar, each sector's mini-sectors slanted segments in it, the
 * sector times above their part. A sector the car is in fills up segment by segment, last lap's
 * time faded above it; without mini-sectors each part takes its sector's colour.
 */
export function SectorsBar({ row, minis }: { row: DriverRow; minis: boolean }) {
  return (
    <div className="flex flex-col gap-1" data-testid="sectors-bar">
      <div className="grid grid-cols-3 gap-2 text-center text-xs leading-none">
        {row.sectors.map((s, i) => (
          <span
            key={i}
            className={s.value ? CELL_COLOR[s.color] : 'text-ink-3/60'}
            data-testid="sector-time"
            data-color={s.value ? s.color : undefined}
          >
            {s.value ?? s.previous ?? '–'}
          </span>
        ))}
      </div>
      <div
        className="mx-1 grid -skew-x-[25deg] grid-cols-3 gap-[6px] rounded-[2px] bg-surface-3/70 p-[2px]"
        aria-hidden
      >
        {row.sectors.map((s, i) => (
          <span key={i} className="flex h-2 gap-[2px]">
            {minis && s.segments.length > 0 ? (
              s.segments.map((seg, j) => (
                <span
                  key={j}
                  className="flex-1 rounded-[1px]"
                  style={{ background: SEGMENT_BG[seg], opacity: seg === 'none' ? 0.6 : 1 }}
                />
              ))
            ) : (
              <span
                className="flex-1 rounded-[1px]"
                style={{
                  background: s.value
                    ? `var(--t-${s.color === 'none' ? 'yellow' : s.color})`
                    : 'var(--surface-3)',
                }}
              />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

export function TrapCell({ value, color, unit }: { value?: string; color: CellColor; unit: 'kmh' | 'mph' }) {
  return <span className={CELL_COLOR[color]}>{value ? formatSpeed(Number(value), unit) : '–'}</span>;
}

/** Compound and laps on the set; the stint and the last stop are in the tooltip. */
export function TyreCell({ row, info }: { row: DriverRow; info?: TyreInfo }) {
  const { t } = useTranslation();
  if (!row.tyre.compound) return null;
  const title = [
    info ? t('tower.stintN', { n: info.stint }) : undefined,
    info?.lastPitLap ? t('tower.pittedOn', { lap: info.lastPitLap }) : undefined,
    row.tyre.isNew === false ? t('tyres.used') : t('tower.newTyre'),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="inline-flex items-center gap-1" title={title}>
      <TyreBadge compound={row.tyre.compound} size={17} />
      <span className="text-xs text-ink-2">{row.tyre.age ?? ''}</span>
      {row.tyre.isNew === false ? null : <span className="sr-only">{t('tower.newTyre')}</span>}
    </span>
  );
}

export function GearCell({ sample }: { sample?: CarSample }) {
  if (!sample) return <span className="text-ink-3">–</span>;
  const gear = sample[CAR.gear];
  return <span className="font-semibold">{gear > 0 ? gear : 'N'}</span>;
}

/** Throttle as a bar with the percentage. */
export function ThrottleCell({ sample }: { sample?: CarSample }) {
  if (!sample) return <span className="text-ink-3">–</span>;
  const v = Math.max(0, Math.min(100, sample[CAR.throttle]));
  return (
    <span className="flex items-center gap-1.5" title={`${formatNumber(v)} %`}>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
        <span className="block h-full bg-t-green" style={{ width: `${v}%` }} />
      </span>
      <span className="w-7 text-right text-xs text-ink-2">{formatNumber(v)}</span>
    </span>
  );
}

export function BrakeCell({ sample }: { sample?: CarSample }) {
  const { t } = useTranslation();
  if (!sample) return <span className="text-ink-3">–</span>;
  const on = sample[CAR.brake] > 0;
  return (
    <span
      role="img"
      aria-label={on ? t('tower.brakeOn') : t('tower.brakeOff')}
      className={`inline-block size-2.5 rounded-full ${on ? 'bg-s-critical' : 'bg-surface-3'}`}
    />
  );
}

export function DrsCell({ sample }: { sample?: CarSample }) {
  if (!sample) return <span className="text-ink-3">–</span>;
  const state = drsState(sample[CAR.drs]);
  if (state === 'off') return <span className="text-ink-3">–</span>;
  return (
    <span
      className={`rounded px-1 text-[0.625rem] font-bold ${
        state === 'open' ? 'bg-t-green text-page' : 'border border-t-green text-t-green'
      }`}
    >
      DRS
    </span>
  );
}
