// The enlarged track map's overlay: tiles in the map's corners with the selected driver's data,
// like a TV graphic. Top left who it is, their place, lap, gaps and lap times; bottom right the
// live car (speed, gear, revs, pedals, DRS) and tyres. With nobody selected, the drivers to pick.

import { CAR, drsState, latestCarAt, type DriverRow } from '@gapline/core';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, formatSpeed, speedUnitLabel } from '../../lib/ui/format';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { TyreBadge } from '../ui/TyreBadge';

/** A see-through tile over the map; the map stays usable around (and under) it. */
const TILE =
  'pointer-events-auto rounded-lg border border-line/60 bg-surface-1/80 p-2.5 shadow-lg backdrop-blur-sm';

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
    <div className={`${TILE} absolute top-12 left-2 w-64 max-w-[calc(100%-1rem)]`}>
      <p className="mb-2 text-xs text-ink-2">{t('map.focus.pickDriver')}</p>
      <div className="grid grid-cols-4 gap-1">
        {rows
          .filter((r) => !r.retired)
          .map((r) => (
            <button
              key={r.num}
              type="button"
              data-testid="map-driver-pick"
              onClick={() => onSelect(r.num)}
              className="flex items-center gap-1 rounded bg-surface-2/80 px-1.5 py-1 text-xs font-bold hover:bg-surface-3"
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

  return (
    <>
      {/* Top left: who, where in the race, and their times. */}
      <section
        data-testid="map-driver-card"
        className={`${TILE} absolute top-12 left-2 w-60 max-w-[calc(100%-1rem)]`}
      >
        <header className="flex items-center gap-2">
          <span className="h-8 w-1.5 rounded-sm" style={{ background: row.color }} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              {row.position ? (
                <span className="text-base font-bold text-ink-2" data-testid="map-driver-position">
                  P{row.position}
                </span>
              ) : null}
              <span className="text-base font-bold">{row.tla}</span>
            </div>
            <div className="truncate text-[0.6875rem] text-ink-3">
              {row.name}
              {row.team ? ` · ${row.team}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('map.focus.deselect')}
            title={t('map.focus.deselect')}
            className="ml-auto self-start rounded p-0.5 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
          >
            <X size={14} />
          </button>
        </header>
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
          <Stat label={t('map.focus.lap')}>
            {totalLaps ? `${Math.min(row.laps + 1, totalLaps)} / ${totalLaps}` : row.laps + 1}
          </Stat>
          <Stat label={t('map.focus.pits')}>
            {row.inPit ? <span className="text-t-pit">{t('map.focus.inPit')}</span> : row.pitStops}
          </Stat>
          <Stat label={t('map.focus.gap')}>{leader ? t('map.focus.leader') : (row.gapToLeader ?? '–')}</Stat>
          <Stat label={t('map.focus.interval')}>{leader ? '–' : (row.interval ?? '–')}</Stat>
          <Stat label={t('map.focus.lastLap')}>
            <span
              className={
                row.lastLap.color === 'purple'
                  ? 'text-t-purple'
                  : row.lastLap.color === 'green'
                    ? 'text-t-green'
                    : undefined
              }
            >
              {row.lastLap.value ?? '–'}
            </span>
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
        className={`${TILE} absolute right-2 bottom-12 w-56 max-w-[calc(100%-1rem)]`}
      >
        {car ? (
          <>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl leading-none font-semibold tabular" data-testid="map-driver-speed">
                {formatSpeed(car[CAR.speed], speedUnit)}
              </span>
              <span className="text-xs text-ink-3">{speedUnitLabel(speedUnit)}</span>
              <span className="ml-auto text-2xl leading-none font-semibold" title={t('telemetry.gear')}>
                {car[CAR.gear] === 0 ? 'N' : car[CAR.gear]}
              </span>
            </div>
            <div className="mt-1 flex items-center text-[0.6875rem] text-ink-3 tabular">
              {formatNumber(car[CAR.rpm])} rpm
              <span
                className={`ml-auto rounded px-1 text-[0.625rem] font-bold ${
                  drs === 'open'
                    ? 'bg-t-green text-page'
                    : drs === 'eligible'
                      ? 'bg-t-green/20 text-t-green'
                      : 'bg-surface-3 text-ink-3'
                }`}
              >
                DRS
              </span>
            </div>
            <Pedal label={t('telemetry.throttle')} value={car[CAR.throttle]} color="var(--t-green)" />
            <Pedal label={t('telemetry.brake')} value={car[CAR.brake] ? 100 : 0} color="var(--s-critical)" />
          </>
        ) : (
          <p className="text-xs text-ink-3">{t('map.focus.noCarData')}</p>
        )}
        {row.tyre.compound ? (
          <div
            className="mt-2 flex items-center gap-1.5 border-t border-line/60 pt-2 text-xs"
            data-testid="map-driver-tyre"
          >
            <TyreBadge compound={row.tyre.compound} size={18} />
            <span className="font-semibold">{t('map.focus.tyre')}</span>
            {row.tyre.age !== undefined ? (
              <span>{t('map.focus.tyreAge', { count: row.tyre.age })}</span>
            ) : null}
            {row.tyre.isNew === undefined ? null : (
              <span className="text-ink-3">{row.tyre.isNew ? t('map.focus.new') : t('map.focus.used')}</span>
            )}
          </div>
        ) : null}
      </section>
    </>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.5625rem] font-semibold tracking-wide text-ink-3 uppercase">{label}</dt>
      <dd className="truncate font-semibold tabular">{children}</dd>
    </div>
  );
}

function Pedal({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="mt-1.5 flex items-center gap-2 text-[0.625rem] text-ink-3">
      <span className="w-14">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
        <span
          className="block h-full rounded-full transition-[width] duration-200"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }}
        />
      </span>
    </div>
  );
}
