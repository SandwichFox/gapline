// The Wheel of Doom: the field laid out around one lap of time, and where the chosen driver would
// rejoin after a pit stop right now.

import { predictRejoin, type DriverRow, type WheelCar } from '@gapline/core';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useElementSize } from '../../lib/session/hooks';
import { useStrategy } from '../../lib/session/strategy';
import { useUi } from '../../lib/ui/ui';
import { Chip, Empty } from '../ui/Panel';

const s = (ms: number) => (ms / 1000).toFixed(1);

export function WheelOfDoom() {
  const { t } = useTranslation();
  const ctx = useStrategy();
  const { rows, cars, driver, lapMs, pitLoss, penaltyMs } = ctx;
  const { pitLossMode, pitLossOverrideMs, setStrategy, select } = useUi();
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  // With "at the finish", rivals' open time penalties count as if they were added to their race time.
  const [atFinish, setAtFinish] = useState(false);
  const myPenaltyMs = driver ? penaltyMs(driver.num) : 0;
  const wheelCars = useMemo(
    () =>
      atFinish
        ? cars.map((c) => (c.num === driver?.num ? c : { ...c, gapMs: c.gapMs + (c.penaltyMs ?? 0) }))
        : cars,
    [cars, driver, atFinish],
  );
  const rejoin = useMemo(
    () => (driver ? predictRejoin(wheelCars, driver.num, pitLoss.ms + myPenaltyMs, lapMs) : undefined),
    [wheelCars, driver, pitLoss.ms, myPenaltyMs, lapMs],
  );
  const rivalPenalties = cars.some((c) => c.num !== driver?.num && c.penaltyMs);

  if (!driver || cars.length < 2) return <Empty>{t('wheel.waiting')}</Empty>;
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const name = (num?: string) => (num ? (byNum.get(num)?.tla ?? num) : '');
  const cheap = pitLoss.mode !== 'normal';

  return (
    <div className="flex h-full flex-col" data-testid="wheel-of-doom">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5 text-xs">
        <select
          aria-label={t('wheel.driver')}
          value={driver.num}
          onChange={(e) => setStrategy({ strategyDriver: e.target.value })}
          className="rounded border border-line bg-surface-2 px-1.5 py-0.5"
          data-testid="wheel-driver"
        >
          {rows
            .filter((r) => !r.retired)
            .map((r) => (
              <option key={r.num} value={r.num}>
                {r.position ? `P${r.position} ` : ''}
                {r.tla}
              </option>
            ))}
        </select>
        <span className="ml-1 text-ink-3">{t('wheel.pitLoss')}</span>
        {(['auto', 'normal', 'vsc', 'sc'] as const).map((m) => (
          <Chip key={m} active={pitLossMode === m} onClick={() => setStrategy({ pitLossMode: m })}>
            {t(`wheel.mode.${m}`)}
          </Chip>
        ))}
        {rivalPenalties ? (
          <Chip active={atFinish} onClick={() => setAtFinish(!atFinish)}>
            {t('wheel.penaltiesAtFinish')}
          </Chip>
        ) : null}
        <label className="ml-auto flex items-center gap-1">
          <input
            type="number"
            step={0.1}
            min={5}
            max={60}
            aria-label={t('wheel.override')}
            value={pitLossOverrideMs !== undefined ? pitLossOverrideMs / 1000 : ''}
            placeholder={s(pitLoss.ms)}
            onChange={(e) =>
              setStrategy({
                pitLossOverrideMs: e.target.value === '' ? undefined : Number(e.target.value) * 1000,
              })
            }
            className="w-14 rounded border border-line bg-surface-2 px-1 py-0.5 text-right tabular"
          />
          s
          {pitLossOverrideMs !== undefined ? (
            <button
              type="button"
              aria-label={t('wheel.reset')}
              onClick={() => setStrategy({ pitLossOverrideMs: undefined })}
            >
              <RotateCcw size={12} />
            </button>
          ) : null}
        </label>
      </div>

      <div ref={ref} className="relative min-h-0 flex-1">
        {width > 0 ? (
          <Wheel
            size={Math.max(200, Math.min(width, height, 560))}
            rows={rows}
            cars={wheelCars}
            driver={driver}
            lapMs={lapMs}
            ghostMs={rejoin?.ghostGapMs}
            onSelect={(num) => {
              select(num);
              setStrategy({ strategyDriver: num });
            }}
            centre={
              rejoin
                ? {
                    title: t('wheel.rejoinsAt', { pos: rejoin.position }),
                    sub: `${s(pitLoss.ms)} s${myPenaltyMs ? ` + ${s(myPenaltyMs)} s` : ''} · ${t(`wheel.source.${pitLoss.source}`)}`,
                  }
                : undefined
            }
          />
        ) : null}
      </div>

      {rejoin ? (
        <div className="border-t border-line px-3 py-2 text-[0.8125rem]" data-testid="wheel-rejoin">
          <p>
            <span className="font-semibold">
              {t('wheel.summary', { tla: driver.tla, pos: rejoin.position })}
            </span>{' '}
            {rejoin.ahead
              ? t('wheel.behindOf', { s: s(rejoin.ahead.ms), tla: name(rejoin.ahead.num) })
              : t('wheel.inFront')}
            {rejoin.behind
              ? ` · ${t('wheel.aheadOf', { s: s(rejoin.behind.ms), tla: name(rejoin.behind.num) })}`
              : ''}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {cheap ? (
              <span className="rounded bg-s-serious px-1.5 py-0.5 font-bold text-white uppercase">
                {t('wheel.cheapStop')}
              </span>
            ) : null}
            {myPenaltyMs ? (
              <span className="font-semibold text-s-warning" data-testid="wheel-penalty">
                {t('wheel.penaltyIncluded', { s: s(myPenaltyMs) })}
              </span>
            ) : null}
            {rejoin.traffic.length ? (
              <span className="inline-flex items-center gap-1 text-s-warning">
                <AlertTriangle size={13} />
                {t('wheel.traffic', {
                  cars: rejoin.traffic
                    .map((c) => `${name(c.num)} (${c.ms > 0 ? '+' : ''}${s(c.ms)} s)`)
                    .join(', '),
                })}
              </span>
            ) : (
              <span className="text-ink-3">{t('wheel.clearAir')}</span>
            )}
            <span className="ml-auto text-ink-3">{t('wheel.estimate')}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Wheel({
  size,
  rows,
  cars,
  driver,
  lapMs,
  ghostMs,
  centre,
  onSelect,
}: {
  size: number;
  rows: DriverRow[];
  cars: WheelCar[];
  driver: DriverRow;
  lapMs: number;
  ghostMs?: number;
  centre?: { title: string; sub: string };
  onSelect: (num: string) => void;
}) {
  const c = size / 2;
  const R = c - 46;
  const byNum = new Map(rows.map((r) => [r.num, r]));
  // Leader at 12 o'clock; time behind runs clockwise.
  const angle = (ms: number) => ((((ms % lapMs) + lapMs) % lapMs) / lapMs) * 2 * Math.PI - Math.PI / 2;
  const at = (ms: number, r: number) => [c + r * Math.cos(angle(ms)), c + r * Math.sin(angle(ms))] as const;
  const me = cars.find((x) => x.num === driver.num);

  // Labels that would overlap on screen step outwards so they stay readable.
  const level = new Map<string, number>();
  const placed: [number, number][] = [];
  for (const car of [...cars].sort((a, b) => a.gapMs - b.gapMs)) {
    let l = 0;
    for (; l < 3; l++) {
      const [x, y] = at(car.gapMs, R + 18 + l * 13);
      if (!placed.some(([px, py]) => Math.abs(px - x) < 30 && Math.abs(py - y) < 12)) break;
    }
    level.set(car.num, Math.min(l, 2));
    placed.push(at(car.gapMs, R + 18 + Math.min(l, 2) * 13) as [number, number]);
  }

  const ticks = [];
  for (let ms = 0; ms < lapMs - 2500; ms += 10_000) ticks.push(ms);

  const arc = (from: number, to: number, r: number) => {
    const [x0, y0] = at(from, r);
    const [x1, y1] = at(to, r);
    const span = to - from;
    const large = (span % lapMs) / lapMs > 0.5 ? 1 : 0;
    return `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1}`;
  };

  return (
    <svg width={size} height={size} className="mx-auto block" role="img" aria-label="Wheel of Doom">
      <circle cx={c} cy={c} r={R} fill="none" stroke="var(--surface-3)" strokeWidth={10} />
      {ticks.map((ms) => {
        const [x0, y0] = at(ms, R - 9);
        const [x1, y1] = at(ms, R - 15);
        const [tx, ty] = at(ms, R - 26);
        return (
          <g key={ms}>
            <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--axis)" strokeWidth={1} />
            <text
              x={tx}
              y={ty}
              fontSize={9}
              fill="var(--ink-3)"
              textAnchor="middle"
              dominantBaseline="central"
            >
              {ms === 0 ? 'P1' : `+${ms / 1000}`}
            </text>
          </g>
        );
      })}
      {me && ghostMs !== undefined ? (
        <g pointerEvents="none">
          <path
            d={arc(me.gapMs, ghostMs, R)}
            fill="none"
            stroke="var(--ink-2)"
            strokeWidth={3}
            strokeDasharray="4 4"
            opacity={0.7}
          />
          {/* ±1 s uncertainty around the rejoin point */}
          <path
            d={arc(ghostMs - 1000, ghostMs + 1000, R)}
            fill="none"
            stroke="var(--ink-1)"
            strokeWidth={10}
            opacity={0.18}
          />
        </g>
      ) : null}
      {cars.map((car) => {
        const r = byNum.get(car.num);
        const isMe = car.num === driver.num;
        const [x, y] = at(car.gapMs, R);
        const l = level.get(car.num) ?? 0;
        const [lx, ly] = at(car.gapMs, R + 18 + l * 13);
        return (
          <g
            key={car.num}
            onClick={() => onSelect(car.num)}
            className="cursor-pointer"
            opacity={car.inPit ? 0.45 : 1}
          >
            <circle cx={x} cy={y} r={14} fill="transparent" />
            <circle
              cx={x}
              cy={y}
              r={isMe ? 8 : 5.5}
              fill={r?.color}
              stroke="var(--surface-1)"
              strokeWidth={2}
            />
            <text
              x={lx}
              y={ly}
              fontSize={isMe ? 12 : 10}
              fontWeight={isMe ? 800 : 600}
              fill={isMe ? 'var(--ink-1)' : 'var(--ink-2)'}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {r?.tla ?? car.num}
              {car.penaltyMs ? (
                <tspan fontSize={9} fontWeight={700} fill="var(--s-warning)" dx={2}>
                  +{car.penaltyMs / 1000}
                </tspan>
              ) : null}
            </text>
          </g>
        );
      })}
      {ghostMs !== undefined ? (
        <g pointerEvents="none" data-testid="wheel-ghost">
          {(() => {
            const [x, y] = at(ghostMs, R);
            return (
              <circle
                cx={x}
                cy={y}
                r={9}
                fill="var(--surface-1)"
                stroke={driver.color}
                strokeWidth={2.5}
                strokeDasharray="3 2"
              />
            );
          })()}
        </g>
      ) : null}
      {centre ? (
        <g textAnchor="middle">
          <text x={c} y={c - 14} fontSize={13} fill="var(--ink-2)" fontWeight={700}>
            {driver.tla}
          </text>
          <text x={c} y={c + 8} fontSize={20} fill="var(--ink-1)" fontWeight={700}>
            {centre.title}
          </text>
          <text x={c} y={c + 28} fontSize={11} fill="var(--ink-3)">
            {centre.sub}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
