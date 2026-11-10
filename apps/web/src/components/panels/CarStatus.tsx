// Game sessions: what the car itself reports, for the selected car (the player's by default): fuel,
// battery, tyres and brakes corner by corner, damage and power unit wear.

import { selectDriverRows, type GameCar } from '@gapline/core';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTemp } from '../../lib/ui/format';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { Empty } from '../ui/Panel';
import { TyreBadge } from '../ui/TyreBadge';
import { YouBadge } from '../ui/YouBadge';

const FUEL_MIX = ['lean', 'standard', 'rich', 'max'] as const;
const ERS_MODE = ['none', 'medium', 'hotlap', 'overtake'] as const;
/** Screen order of the corners and their index in the game's wheel arrays (RL, RR, FL, FR). */
const CORNERS = [
  ['fl', 2],
  ['fr', 3],
  ['rl', 0],
  ['rr', 1],
] as const;

type Level = 'cold' | 'ok' | 'warm' | 'hot';
const LEVEL_COLOR: Record<Level, string> = {
  cold: 'var(--t-pit)',
  ok: 'var(--t-green)',
  warm: 'var(--s-warning)',
  hot: 'var(--s-critical)',
};

/** Rough working windows (°C) of slick tyres and brakes in the game. */
const level = (c: number | undefined, [cold, warm, hot]: [number, number, number]): Level | undefined =>
  c === undefined ? undefined : c < cold ? 'cold' : c < warm ? 'ok' : c < hot ? 'warm' : 'hot';
const SURFACE: [number, number, number] = [80, 105, 115];
const INNER: [number, number, number] = [85, 110, 120];
const BRAKES: [number, number, number] = [300, 950, 1100];
const WEAR: [number, number, number] = [0, 40, 65];

export function CarStatus() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const cars = state.topics.GameCarStatus?.Cars;

  if (!state.topics.SessionInfo?.Game) return <Empty>{t('game.carStatus.onlyGame')}</Empty>;
  const row = rows.find((r) => r.num === selected) ?? rows.find((r) => r.player) ?? rows[0];
  if (!row) return <Empty>{t('tower.empty')}</Empty>;
  const car = cars?.[row.num];

  return (
    <div className="flex flex-col gap-3 p-3 text-sm" data-testid="car-status">
      <div className="flex items-center gap-2">
        <span className="h-4 w-1 rounded-full" style={{ background: row.color }} />
        <span className="font-semibold">{row.tla}</span>
        {row.player ? <YouBadge /> : null}
        <span className="truncate text-xs text-ink-3">{row.team}</span>
        <select
          value={row.num}
          onChange={(e) => select(e.target.value)}
          aria-label={t('drawer.pick')}
          className="ml-auto rounded-md border border-line bg-surface-2 px-1.5 py-1 text-xs"
        >
          {rows.map((r) => (
            <option key={r.num} value={r.num}>
              {r.player ? `${r.tla} · ${t('game.you')}` : r.tla}
            </option>
          ))}
        </select>
      </div>
      {!car ? (
        <Empty>{t('game.carStatus.waiting')}</Empty>
      ) : car.Restricted ? (
        <Empty>{t('game.carStatus.restricted')}</Empty>
      ) : (
        <Details car={car} />
      )}
    </div>
  );
}

function Details({ car }: { car: GameCar }) {
  const { t } = useTranslation();
  const unit = useSettings((s) => s.tempUnit);
  const fuel = car.Fuel;
  const ers = car.Ers;
  const tyres = car.Tyres;
  const damage = car.Damage;
  const parts = damage
    ? (
        [
          ['frontLeftWing', damage.FrontLeftWing],
          ['frontRightWing', damage.FrontRightWing],
          ['rearWing', damage.RearWing],
          ['floor', damage.Floor],
          ['diffuser', damage.Diffuser],
          ['sidepod', damage.Sidepod],
          ['gearbox', damage.Gearbox],
          ['engine', damage.Engine],
        ] as const
      ).filter(([, v]) => v > 0)
    : [];
  const wear = car.Wear;

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Stat label={t('game.carStatus.fuel')} testid="fuel">
          {fuel ? (
            <>
              <span className="font-mono text-base font-semibold">{fuel.Kg.toFixed(1)} kg</span>
              <span
                className="font-mono text-xs"
                style={{ color: fuel.Laps < 0 ? 'var(--s-critical)' : 'var(--ink-2)' }}
                title={t('game.carStatus.fuelLapsTitle')}
              >
                {t('game.carStatus.fuelLaps', {
                  laps: `${fuel.Laps >= 0 ? '+' : '−'}${Math.abs(fuel.Laps).toFixed(1)}`,
                })}
              </span>
              <span className="text-xs text-ink-3">
                {t(`game.carStatus.mix.${FUEL_MIX[fuel.Mix] ?? 'standard'}`)}
              </span>
            </>
          ) : (
            '–'
          )}
        </Stat>
        <Stat label={t('game.carStatus.ers')} testid="ers">
          {ers ? (
            <>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-surface-3"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(ers.Store * 100)}
                aria-label={t('game.carStatus.ers')}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${ers.Store * 100}%`, background: 'var(--t-green)' }}
                />
              </div>
              <span className="font-mono text-xs">
                {Math.round(ers.Store * 100)}% · {t(`game.carStatus.ersMode.${ERS_MODE[ers.Mode] ?? 'none'}`)}
              </span>
              <span className="text-xs text-ink-3">
                {t('game.carStatus.ersLap', {
                  harvested: ers.Harvested.toFixed(1),
                  deployed: ers.Deployed.toFixed(1),
                })}
              </span>
            </>
          ) : (
            '–'
          )}
        </Stat>
      </div>

      {tyres ? (
        <div data-testid="tyres">
          <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-2">
            <TyreBadge compound={tyres.Visual} size={18} />
            <span>
              {tyres.Compound} · {t('game.carStatus.age', { count: tyres.Age })}
            </span>
            {car.Drs?.Fault ? (
              <span style={{ color: 'var(--s-critical)' }}>{t('game.carStatus.drsFault')}</span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {CORNERS.map(([corner, i]) => {
              const surface = tyres.Surface[i];
              const inner = tyres.Inner[i];
              const brake = car.Brakes?.Temp[i];
              const w = tyres.Wear[i];
              return (
                <div
                  key={corner}
                  className="rounded-md border border-line bg-surface-2 p-1.5"
                  style={{ borderLeft: `3px solid ${LEVEL_COLOR[level(surface, SURFACE) ?? 'ok']}` }}
                >
                  <div className="flex items-baseline justify-between text-[0.6875rem] text-ink-3">
                    <span className="font-semibold uppercase">{t(`game.carStatus.corner.${corner}`)}</span>
                    <span style={{ color: LEVEL_COLOR[level(w, WEAR) ?? 'ok'] }} className="font-mono">
                      {t('game.carStatus.wear', { pct: w?.toFixed(0) ?? '–' })}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 font-mono text-xs">
                    <Temp
                      label={t('game.carStatus.surface')}
                      c={surface}
                      lvl={level(surface, SURFACE)}
                      unit={unit}
                    />
                    <Temp label={t('game.carStatus.inner')} c={inner} lvl={level(inner, INNER)} unit={unit} />
                    <Temp
                      label={t('game.carStatus.brake')}
                      c={brake}
                      lvl={level(brake, BRAKES)}
                      unit={unit}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div data-testid="damage">
        <div className="mb-1 text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
          {t('game.carStatus.damage')}
        </div>
        {damage?.EngineBlown || damage?.EngineSeized ? (
          <p style={{ color: 'var(--s-critical)' }}>
            {t(damage.EngineBlown ? 'game.carStatus.engineBlown' : 'game.carStatus.engineSeized')}
          </p>
        ) : null}
        {parts.length ? (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
            {parts.map(([part, v]) => (
              <li key={part} className="flex justify-between">
                <span className="text-ink-2">{t(`game.carStatus.part.${part}`)}</span>
                <span
                  className="font-mono"
                  style={{ color: LEVEL_COLOR[v >= 50 ? 'hot' : v >= 20 ? 'warm' : 'ok'] }}
                >
                  {v}%
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-ink-3">{t('game.carStatus.noDamage')}</p>
        )}
      </div>

      {wear ? (
        <div>
          <div className="mb-1 text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('game.carStatus.puWear')}
          </div>
          <ul className="grid grid-cols-3 gap-x-3 gap-y-0.5 text-xs">
            {(['ICE', 'MGUH', 'MGUK', 'ES', 'CE', 'TC'] as const).map((k) => (
              <li key={k} className="flex justify-between">
                <span className="text-ink-2">{t(`game.carStatus.pu.${k}`)}</span>
                <span className="font-mono">{wear[k]}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function Stat({ label, testid, children }: { label: string; testid: string; children: ReactNode }) {
  return (
    <div
      className="flex flex-col gap-0.5 rounded-md border border-line bg-surface-2 p-2"
      data-testid={testid}
    >
      <span className="text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">{label}</span>
      {children}
    </div>
  );
}

function Temp({ label, c, lvl, unit }: { label: string; c?: number; lvl?: Level; unit: 'c' | 'f' }) {
  return (
    <span className="flex flex-col" title={label}>
      <span className="font-sans text-[0.625rem] text-ink-3">{label}</span>
      <span style={{ color: lvl ? LEVEL_COLOR[lvl] : undefined }}>
        {formatTemp(c === undefined ? undefined : Math.round(c), unit)}
      </span>
    </span>
  );
}
