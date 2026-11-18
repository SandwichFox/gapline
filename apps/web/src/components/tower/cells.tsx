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
      className={`pos-box grid size-7 place-items-center rounded-md font-display text-sm font-black ${
        out || !pos ? 'text-ink-3' : pos === 1 ? 'bg-accent text-white' : 'bg-surface-3 text-ink-1'
      }`}
      data-pos={out ? undefined : pos}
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
      <LiveFace row={row} className="tower-face size-8 text-[0.5625rem]" />
      <span className="tower-name flex min-w-0 flex-col leading-tight">
        <span className="flex items-baseline gap-1.5">
          <span
            className="tower-code font-display text-[0.9375rem] font-extrabold tracking-wide"
            title={`${row.name} · ${row.team}`}
          >
            {row.tla}
          </span>
          <span className="font-display text-[0.625rem] font-bold text-ink-3">{row.num}</span>
          {row.player ? <YouBadge /> : null}
        </span>
        {status ? (
          <span
            data-kind={row.inPit ? 'pit' : undefined}
            className={`tower-status w-fit rounded px-1 text-[0.5625rem] leading-[1.4] font-bold uppercase ${
              row.inPit || row.pitOut ? 'bg-t-pit/20 text-t-pit' : 'bg-surface-3 text-ink-2'
            }`}
          >
            {status}
          </span>
        ) : (
          <span className="tower-team truncate text-[0.625rem] text-ink-3">{row.team}</span>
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
        <span className="tower-leader rounded bg-surface-3 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-ink-2 uppercase">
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
 * The three sectors as one slanted bar, each sector's mini-sectors slanted segments in it and its
 * time written across them. A sector the car is in fills up segment by segment, last lap's time
 * faded in it; without mini-sectors each part takes its sector's colour.
 */
export function SectorsBar({ row, minis }: { row: DriverRow; minis: boolean }) {
  return (
    <div
      className="grid h-7 grid-cols-3 gap-[5px] rounded-[3px] bg-surface-3/50 p-[2px] mx-1.5 -skew-x-[20deg]"
      data-testid="sectors-bar"
    >
      {row.sectors.map((s, i) => {
        const segments =
          minis && s.segments.length > 0 ? s.segments : [s.value ? segmentOf(s.color) : 'none'];
        return (
          <span key={i} className="relative flex gap-px">
            {segments.map((seg, j) => (
              <span
                key={j}
                className="flex-1 rounded-[1px]"
                style={{
                  background:
                    seg === 'none'
                      ? 'var(--surface-3)'
                      : `color-mix(in srgb, ${SEGMENT_BG[seg]} var(--seg-tint, 30%), var(--surface-2))`,
                  boxShadow: seg === 'none' ? undefined : `inset 0 -3px 0 ${SEGMENT_BG[seg]}`,
                }}
              />
            ))}
            <span
              className={`absolute inset-0 grid skew-x-[20deg] place-items-center pb-0.5 text-xs font-bold [text-shadow:0_1px_2px_rgb(0_0_0/0.6)] ${
                s.value ? 'text-white' : 'text-ink-3/80'
              }`}
              data-testid="sector-time"
              data-color={s.value ? s.color : undefined}
            >
              {s.value ?? s.previous ?? '–'}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** The last lap as a slanted tile in its colour, like a sector of the sector bar. */
export function LastLapCell({ row }: { row: DriverRow }) {
  const { value, color } = row.lastLap;
  const tint = value && color !== 'none' ? SEGMENT_BG[segmentOf(color)] : undefined;
  return (
    <span
      className="mx-1 grid h-7 -skew-x-[20deg] place-items-center rounded-[3px] px-1"
      style={{
        background: tint
          ? `color-mix(in srgb, ${tint} var(--seg-tint, 30%), var(--surface-2))`
          : 'var(--surface-2)',
        boxShadow: tint ? `inset 0 -3px 0 ${tint}` : undefined,
      }}
      data-testid="last-lap"
      data-color={value ? color : undefined}
    >
      <span
        className={`skew-x-[20deg] pb-0.5 text-xs font-bold ${
          value ? 'text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]' : 'text-ink-3'
        }`}
      >
        {value ?? '–'}
      </span>
    </span>
  );
}

/** The best lap and the lap it came on; purple when it is the fastest of all. */
export function BestLapCell({ row }: { row: DriverRow }) {
  const { t } = useTranslation();
  const { value, lap, overallBest } = row.bestLap;
  if (!value) return <span className="text-ink-3">–</span>;
  return (
    <span
      className="flex flex-col items-end leading-tight"
      title={lap ? t('replay.lap', { lap }) : undefined}
    >
      <span className={`font-semibold ${overallBest ? 'text-t-purple' : ''}`}>{value}</span>
      {lap ? <span className="best-lap-no text-[0.625rem] text-ink-3">L{lap}</span> : null}
    </span>
  );
}

const segmentOf = (c: CellColor): SegmentColor => (c === 'none' ? 'yellow' : c);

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
    <span className="inline-flex items-center gap-1.5" title={title}>
      <TyreBadge compound={row.tyre.compound} size={19} />
      <span className="flex flex-col leading-tight">
        <span className="text-xs font-bold">
          {row.tyre.age ?? '–'}
          <span className="tyre-l ml-0.5 text-[0.625rem] font-normal text-ink-3">L</span>
        </span>
        <span className="tyre-new text-[0.5625rem] tracking-wide text-ink-3 uppercase">
          {row.tyre.isNew === false ? t('tower.usedShort') : t('tower.newShort')}
        </span>
      </span>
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
