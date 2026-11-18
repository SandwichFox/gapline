// The enlarged track map's overlay: tiles in the map's corners with the selected driver's data,
// like a TV graphic. Top left who it is, their place, lap, gaps and lap times; bottom right the
// live car (speed, gear, revs, pedals, DRS) and tyres. With nobody selected, the drivers to pick.

import { CAR, drsState, latestCarAt, type DriverRow } from '@gapline/core';
import { X } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, formatSpeed, speedUnitLabel } from '../../lib/ui/format';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { largeHeadshot } from '../profile/parts';
import { TyreBadge } from '../ui/TyreBadge';

/**
 * A tile over the map in the broadcast's style: dark glass whatever the theme, so that it reads the
 * same over a bright map and a dark one; the map stays usable around (and under) it.
 */
const TILE =
  'map-tile pointer-events-auto overflow-hidden rounded-panel border border-white/12 bg-[rgb(14_14_20/0.8)] text-white shadow-xl backdrop-blur-md';
/** A label over a figure in the tiles. */
const LABEL = 'text-[0.5625rem] font-semibold tracking-[0.08em] text-white/50 uppercase';
/** Revs at which the shift lights are all lit. */
const MAX_RPM = 12_500;
/** The shift lights: green, then red, then blue, as on a steering wheel. */
const LIGHTS = [
  ...Array(5).fill('#22c55e'),
  ...Array(5).fill('#ef4444'),
  ...Array(5).fill('#3b82f6'),
] as string[];

export function MapDriverOverlay({
  rows,
  selected,
  onSelect,
}: {
  rows: DriverRow[];
  selected: string | undefined;
  onSelect: (num: string | undefined) => void;
}) {
  const row = rows.find((r) => r.num === selected);
  return (
    // Below the map's own legends (top left) and above its controls and attribution (bottom).
    <div data-testid="map-driver-overlay" className="pointer-events-none absolute inset-0 z-[5]">
      {row ? (
        <DriverTiles row={row} rows={rows} onClose={() => onSelect(undefined)} />
      ) : (
        <Picker rows={rows} onSelect={onSelect} />
      )}
    </div>
  );
}

function Picker({ rows, onSelect }: { rows: DriverRow[]; onSelect: (num: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className={`${TILE} absolute top-12 left-2 w-72 max-w-[calc(100%-1rem)] p-3`}>
      <p className="mb-2.5 text-xs text-white/70">{t('map.focus.pickDriver')}</p>
      <div className="grid grid-cols-4 gap-1.5">
        {rows
          .filter((r) => !r.retired)
          .map((r) => (
            <button
              key={r.num}
              type="button"
              data-testid="map-driver-pick"
              onClick={() => onSelect(r.num)}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/6 py-1 pr-2 pl-1 font-display text-xs font-bold tracking-wide transition-colors hover:bg-white/15"
            >
              <span className="h-3 w-1 rounded-sm" style={{ background: r.color }} />
              {r.tla}
            </button>
          ))}
      </div>
    </div>
  );
}

function DriverTiles({ row, rows, onClose }: { row: DriverRow; rows: DriverRow[]; onClose: () => void }) {
  const { t } = useTranslation();
  const speedUnit = useSettings((s) => s.speedUnit);
  // Re-read the car data a few times a second.
  const now = usePlaybackNow(250);
  useSession((s) => s.telemetryVersion);
  const telemetry = useSession((s) => s.telemetry);
  const totalLaps = useSession((s) => s.state.topics.LapCount?.TotalLaps);
  const car = latestCarAt(telemetry.car.get(row.num), now);
  const drs = drsState(car?.[CAR.drs]);
  const leader = rows[0]?.num === row.num;

  const rpm = car?.[CAR.rpm] ?? 0;
  const lit = Math.round((Math.min(rpm, MAX_RPM) / MAX_RPM) * LIGHTS.length);
  const lastColour =
    row.lastLap.color === 'purple'
      ? 'text-t-purple'
      : row.lastLap.color === 'green'
        ? 'text-t-green'
        : undefined;

  return (
    <>
      {/* Top left: who, where in the race, and their times. */}
      <section
        data-testid="map-driver-card"
        className={`${TILE} absolute top-12 left-2 w-64 max-w-[calc(100%-1rem)]`}
      >
        <header
          className="podium-card relative flex min-h-20 items-end gap-3 px-3 pt-3 pb-2.5"
          style={{ '--team': row.color } as CSSProperties}
        >
          {row.headshot ? (
            <img
              src={largeHeadshot(row.headshot)}
              alt=""
              className="pointer-events-none absolute right-6 bottom-0 h-20 object-contain object-bottom drop-shadow-lg"
            />
          ) : null}
          <div className="relative min-w-0">
            <div className="flex items-baseline gap-2 font-display leading-none">
              {row.position ? (
                <span className="text-2xl font-extrabold text-white/80" data-testid="map-driver-position">
                  P{row.position}
                </span>
              ) : null}
              <span className="text-2xl font-extrabold">{row.tla}</span>
            </div>
            <div className="mt-1 max-w-36 truncate text-[0.6875rem] text-white/80">
              {row.name}
              {row.team ? ` · ${row.team}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('map.focus.deselect')}
            title={t('map.focus.deselect')}
            className="absolute top-2 right-2 rounded-full bg-black/25 p-1 text-white/80 hover:bg-black/40 hover:text-white"
          >
            <X size={12} />
          </button>
        </header>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 p-3 text-sm">
          <Stat label={t('map.focus.lap')}>
            {totalLaps ? `${Math.min(row.laps + 1, totalLaps)} / ${totalLaps}` : row.laps + 1}
          </Stat>
          <Stat label={t('map.focus.pits')}>
            {row.inPit ? <span className="text-t-pit">{t('map.focus.inPit')}</span> : row.pitStops}
          </Stat>
          <Stat label={t('map.focus.gap')}>{leader ? t('map.focus.leader') : (row.gapToLeader ?? '–')}</Stat>
          <Stat label={t('map.focus.interval')}>{leader ? '–' : (row.interval ?? '–')}</Stat>
          <Stat label={t('map.focus.lastLap')}>
            <span className={lastColour}>{row.lastLap.value ?? '–'}</span>
          </Stat>
          <Stat label={t('map.focus.bestLap')}>
            <span className={row.bestLap.overallBest ? 'text-t-purple' : undefined}>
              {row.bestLap.value ?? '–'}
            </span>
          </Stat>
        </dl>
      </section>

      {/* Bottom right: the car right now, and its tyres. */}
      <section
        data-testid="map-driver-live"
        className={`${TILE} absolute right-2 bottom-12 w-60 max-w-[calc(100%-1rem)] p-3`}
      >
        {car ? (
          <>
            <div className="flex gap-0.5" aria-hidden>
              {LIGHTS.map((c, i) => (
                <span
                  key={i}
                  className="h-1.5 flex-1 rounded-full transition-colors duration-150"
                  style={{ background: i < lit ? c : 'rgb(255 255 255 / 0.1)' }}
                />
              ))}
            </div>
            <div className="mt-2.5 flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-display text-4xl leading-none font-extrabold tabular"
                    data-testid="map-driver-speed"
                  >
                    {formatSpeed(car[CAR.speed], speedUnit)}
                  </span>
                  <span className="text-xs text-white/50">{speedUnitLabel(speedUnit)}</span>
                </div>
                <div className="mt-1 text-[0.6875rem] text-white/50 tabular">{formatNumber(rpm)} rpm</div>
              </div>
              <div
                className="flex size-12 shrink-0 flex-col items-center justify-center rounded-lg border-2 bg-white/5"
                style={{ borderColor: row.color }}
                title={t('telemetry.gear')}
              >
                <span className="font-display text-2xl leading-none font-extrabold">
                  {car[CAR.gear] === 0 ? 'N' : car[CAR.gear]}
                </span>
              </div>
            </div>
            <div className="mt-2.5 space-y-1.5">
              <Pedal label={t('telemetry.throttle')} value={car[CAR.throttle]} color="var(--t-green)" />
              <Pedal
                label={t('telemetry.brake')}
                value={car[CAR.brake] ? 100 : 0}
                color="var(--s-critical)"
              />
            </div>
          </>
        ) : (
          <p className="text-xs text-white/60">{t('map.focus.noCarData')}</p>
        )}
        <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-2.5 text-xs">
          {row.tyre.compound ? (
            <div className="flex min-w-0 items-center gap-1.5" data-testid="map-driver-tyre">
              <TyreBadge compound={row.tyre.compound} size={18} />
              <span className="font-semibold">{t('map.focus.tyre')}</span>
              {row.tyre.age !== undefined ? (
                <span className="text-white/80">{t('map.focus.tyreAge', { count: row.tyre.age })}</span>
              ) : null}
              {row.tyre.isNew === undefined ? null : (
                <span className="text-white/50">
                  {row.tyre.isNew ? t('map.focus.new') : t('map.focus.used')}
                </span>
              )}
            </div>
          ) : null}
          {car ? (
            <span
              className={`ml-auto rounded-full px-2 py-0.5 font-display text-[0.625rem] font-bold tracking-wide ${
                drs === 'open'
                  ? 'bg-t-green text-black'
                  : drs === 'eligible'
                    ? 'bg-t-green/20 text-t-green'
                    : 'bg-white/10 text-white/50'
              }`}
            >
              DRS
            </span>
          ) : null}
        </div>
      </section>
    </>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={LABEL}>{label}</dt>
      <dd className="mt-0.5 truncate font-display font-bold tabular">{children}</dd>
    </div>
  );
}

function Pedal({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2 text-[0.625rem] text-white/50">
      <span className="w-14 truncate">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <span
          className="block h-full rounded-full transition-[width] duration-200"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }}
        />
      </span>
    </div>
  );
}
