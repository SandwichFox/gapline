// The Wheel of Doom: the field laid out around one lap of time, and where the chosen driver would
// rejoin after a pit stop right now. The Broadcast design draws it as the TV's graphic: the wheel
// scaled to the panel, the time lost in the pits as a red wedge, the rejoin position large in the
// middle, and the summary above it.

import { predictRejoin, type DriverRow, type WheelCar } from '@gapline/core';
import { AlertTriangle, ChevronDown, RotateCcw } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useElementSize } from '../../lib/session/hooks';
import { useStrategy } from '../../lib/session/strategy';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { useUi } from '../../lib/ui/ui';
import { Chip, Empty } from '../ui/Panel';

const MODES = ['auto', 'normal', 'vsc', 'sc'] as const;

const s = (ms: number) => (ms / 1000).toFixed(1);

export function WheelOfDoom() {
  const { t } = useTranslation();
  const ctx = useStrategy();
  const { rows, cars, driver, lapMs, pitLoss, penaltyMs } = ctx;
  const { pitLossMode, pitLossOverrideMs, setStrategy, select } = useUi();
  const tv = useSettings((st) => isNewDesign(st.design));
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

  const driverSelect = (
    <select
      aria-label={t('wheel.driver')}
      value={driver.num}
      onChange={(e) => setStrategy({ strategyDriver: e.target.value })}
      className={
        tv
          ? 'h-7 cursor-pointer appearance-none bg-transparent pr-5 font-display text-[0.8125rem] font-extrabold text-ink-1 outline-none'
          : 'rounded border border-line bg-surface-2 px-1.5 py-0.5'
      }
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
  );
  const override = (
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
      className={
        tv
          ? 'w-[1.875rem] [appearance:textfield] bg-transparent text-right tabular outline-none placeholder:text-ink-1 [&::-webkit-inner-spin-button]:appearance-none'
          : 'w-14 rounded border border-line bg-surface-2 px-1 py-0.5 text-right tabular'
      }
    />
  );
  const reset =
    pitLossOverrideMs !== undefined ? (
      <button
        type="button"
        aria-label={t('wheel.reset')}
        onClick={() => setStrategy({ pitLossOverrideMs: undefined })}
      >
        <RotateCcw size={12} />
      </button>
    ) : null;
  const penaltiesChip = rivalPenalties ? (
    <Chip active={atFinish} onClick={() => setAtFinish(!atFinish)}>
      {t('wheel.penaltiesAtFinish')}
    </Chip>
  ) : null;
  const where = rejoin
    ? `${
        rejoin.ahead
          ? t('wheel.behindOf', { s: s(rejoin.ahead.ms), tla: name(rejoin.ahead.num) })
          : t('wheel.inFront')
      }${rejoin.behind ? ` · ${t('wheel.aheadOf', { s: s(rejoin.behind.ms), tla: name(rejoin.behind.num) })}` : ''}`
    : '';
  const traffic = rejoin?.traffic.length
    ? t('wheel.traffic', {
        cars: rejoin.traffic.map((c) => `${name(c.num)} (${c.ms > 0 ? '+' : ''}${s(c.ms)} s)`).join(', '),
      })
    : undefined;
  const tags: ReactNode = (
    <>
      {cheap ? (
        <span className="rounded bg-s-serious px-1.5 py-0.5 text-xs font-bold text-white uppercase">
          {t('wheel.cheapStop')}
        </span>
      ) : null}
      {myPenaltyMs ? (
        <span className="text-xs font-semibold text-s-warning" data-testid="wheel-penalty">
          {t('wheel.penaltyIncluded', { s: s(myPenaltyMs) })}
        </span>
      ) : null}
    </>
  );
  const wheel = (
    <div ref={ref} className={`relative min-h-0 flex-1 ${tv ? 'grid place-items-center' : ''}`}>
      {width > 0 ? (
        <Wheel
          size={Math.max(200, Math.min(width, height, 560))}
          tv={tv}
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
                  label: t('wheel.rejoins', { tla: driver.tla }),
                  detail: rejoin.ahead
                    ? t('wheel.behindOf', { s: s(rejoin.ahead.ms), tla: name(rejoin.ahead.num) })
                    : t('wheel.inFront'),
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );

  if (tv)
    return (
      <div className="flex h-full flex-col" data-testid="wheel-of-doom">
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2.5 text-[0.78125rem]">
          <span className="relative inline-flex items-center gap-2 rounded-full bg-surface-2 pl-3">
            <span aria-hidden className="h-4 w-1 rounded-sm" style={{ background: driver.color }} />
            {driverSelect}
            <ChevronDown size={12} aria-hidden className="pointer-events-none absolute right-2" />
          </span>
          <span className="text-ink-3">{t('wheel.pitLoss')}</span>
          <div className="seg" role="group" aria-label={t('wheel.pitLoss')}>
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={pitLossMode === m}
                onClick={() => setStrategy({ pitLossMode: m })}
              >
                {t(`wheel.mode.${m}`)}
              </button>
            ))}
          </div>
          <label className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-2 px-3 font-display font-bold">
            {override}s
          </label>
          {reset}
          <span className="text-ink-3">{t(`wheel.source.${pitLoss.source}`)}</span>
          {penaltiesChip}
        </div>
        {rejoin ? (
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 pb-1.5 text-[0.8125rem] text-ink-2"
            data-testid="wheel-rejoin"
            title={t('wheel.estimate')}
          >
            <p>
              <span className="font-semibold text-ink-1">
                {t('wheel.summary', { tla: driver.tla, pos: rejoin.position })}
              </span>{' '}
              {where} · {traffic ?? t('wheel.clearAir')}
            </p>
            {tags}
          </div>
        ) : null}
        {wheel}
      </div>
    );

  return (
    <div className="flex h-full flex-col" data-testid="wheel-of-doom">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5 text-xs">
        {driverSelect}
        <span className="ml-1 text-ink-3">{t('wheel.pitLoss')}</span>
        {MODES.map((m) => (
          <Chip key={m} active={pitLossMode === m} onClick={() => setStrategy({ pitLossMode: m })}>
            {t(`wheel.mode.${m}`)}
          </Chip>
        ))}
        {penaltiesChip}
        <label className="ml-auto flex items-center gap-1">
          {override}s{reset}
        </label>
      </div>

      {wheel}

      {rejoin ? (
        <div className="border-t border-line px-3 py-2 text-[0.8125rem]" data-testid="wheel-rejoin">
          <p>
            <span className="font-semibold">
              {t('wheel.summary', { tla: driver.tla, pos: rejoin.position })}
            </span>{' '}
            {where}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {tags}
            {traffic ? (
              <span className="inline-flex items-center gap-1 text-s-warning">
                <AlertTriangle size={13} />
                {traffic}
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
  tv,
  rows,
  cars,
  driver,
  lapMs,
  ghostMs,
  centre,
  onSelect,
}: {
  size: number;
  /** The Broadcast design's graphic: everything in proportion to the wheel, the pit loss as a wedge. */
  tv: boolean;
  rows: DriverRow[];
  cars: WheelCar[];
  driver: DriverRow;
  lapMs: number;
  ghostMs?: number;
  centre?: { title: string; sub: string; label: string; detail: string };
  onSelect: (num: string) => void;
}) {
  const c = size / 2;
  // Broadcast: the mockup's proportions (a 320 wide graphic, the ring at 112), at least legible.
  const k = tv ? size / 320 : 1;
  const textSize = (n: number) => (tv ? Math.max(9, n * k) : n);
  const R = tv ? size * 0.35 : c - 46;
  const ring = tv ? 10 * k : 10;
  const labelAt = 18 * k;
  const labelStep = tv ? 12 * k : 13;
  const font = tv ? 'var(--font-display)' : undefined;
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
      const [x, y] = at(car.gapMs, R + labelAt + l * labelStep);
      if (!placed.some(([px, py]) => Math.abs(px - x) < 30 * k && Math.abs(py - y) < 12 * k)) break;
    }
    level.set(car.num, Math.min(l, 2));
    placed.push(at(car.gapMs, R + labelAt + Math.min(l, 2) * labelStep) as [number, number]);
  }

  const ticks = [];
  for (let ms = tv ? 10_000 : 0; ms < lapMs - 2500; ms += 10_000) ticks.push(ms);

  const arc = (from: number, to: number, r: number) => {
    const [x0, y0] = at(from, r);
    const [x1, y1] = at(to, r);
    const span = to - from;
    const large = (span % lapMs) / lapMs > 0.5 ? 1 : 0;
    return `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1}`;
  };
  // The time lost in the pits, from the car to where it rejoins, as a slice of the wheel.
  const wedge = (from: number, to: number, r: number) => {
    const [x0, y0] = at(from, r);
    const [x1, y1] = at(to, r);
    const span = (((to - from) % lapMs) + lapMs) % lapMs;
    return `M${c},${c} L${x0},${y0} A${r},${r} 0 ${span / lapMs > 0.5 ? 1 : 0} 1 ${x1},${y1} Z`;
  };

  return (
    <svg width={size} height={size} className="mx-auto block" role="img" aria-label="Wheel of Doom">
      {tv && me && ghostMs !== undefined ? (
        <path
          d={wedge(me.gapMs, ghostMs, R + 14 * k)}
          fill="var(--accent)"
          fillOpacity={0.16}
          pointerEvents="none"
          data-testid="wheel-wedge"
        />
      ) : null}
      <circle cx={c} cy={c} r={R} fill="none" stroke="var(--surface-3)" strokeWidth={ring} />
      {ticks.map((ms) => {
        const [x0, y0] = at(ms, R - 9 * k);
        const [x1, y1] = at(ms, R - 15 * k);
        const [tx, ty] = at(ms, R - 26 * k);
        return (
          <g key={ms}>
            <line
              x1={x0}
              y1={y0}
              x2={x1}
              y2={y1}
              stroke={tv ? 'var(--ink-3)' : 'var(--axis)'}
              strokeWidth={tv ? Math.max(1, k) : 1}
            />
            <text
              x={tx}
              y={ty}
              fontSize={tv ? textSize(8) : 9}
              fill="var(--ink-3)"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={font}
            >
              {ms === 0 ? 'P1' : `+${ms / 1000}`}
            </text>
          </g>
        );
      })}
      {me && ghostMs !== undefined ? (
        <g pointerEvents="none">
          {tv ? null : (
            <path
              d={arc(me.gapMs, ghostMs, R)}
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth={3}
              strokeDasharray="4 4"
              opacity={0.7}
            />
          )}
          {/* ±1 s uncertainty around the rejoin point */}
          <path
            d={arc(ghostMs - 1000, ghostMs + 1000, R)}
            fill="none"
            stroke="var(--ink-1)"
            strokeWidth={ring}
            opacity={0.18}
          />
        </g>
      ) : null}
      {cars.map((car) => {
        const r = byNum.get(car.num);
        const isMe = car.num === driver.num;
        const [x, y] = at(car.gapMs, R);
        const l = level.get(car.num) ?? 0;
        const [lx, ly] = at(car.gapMs, R + labelAt + l * labelStep);
        return (
          <g
            key={car.num}
            onClick={() => onSelect(car.num)}
            className="cursor-pointer"
            opacity={car.inPit ? 0.45 : 1}
          >
            <circle cx={x} cy={y} r={14 * k} fill="transparent" />
            <circle
              cx={x}
              cy={y}
              r={tv ? (isMe ? 7 : 5) * k : isMe ? 8 : 5.5}
              fill={r?.color}
              stroke={tv ? (isMe ? 'var(--ink-1)' : 'none') : 'var(--surface-1)'}
              strokeWidth={2 * k}
            />
            <text
              x={lx}
              y={ly}
              fontSize={tv ? textSize(8.5) : isMe ? 12 : 10}
              fontWeight={tv ? (isMe ? 800 : 700) : isMe ? 800 : 600}
              fill={isMe || tv ? 'var(--ink-1)' : 'var(--ink-2)'}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={font}
            >
              {r?.tla ?? car.num}
              {car.penaltyMs ? (
                <tspan fontSize={tv ? textSize(7.5) : 9} fontWeight={700} fill="var(--s-warning)" dx={2}>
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
            return tv ? (
              <>
                <line
                  x1={c}
                  y1={c}
                  x2={x}
                  y2={y}
                  stroke="var(--accent)"
                  strokeWidth={1.5 * k}
                  strokeDasharray={`${3 * k} ${3 * k}`}
                />
                <circle
                  cx={x}
                  cy={y}
                  r={7 * k}
                  fill="none"
                  stroke="var(--ink-1)"
                  strokeWidth={2 * k}
                  strokeDasharray={`${2 * k} ${2 * k}`}
                />
              </>
            ) : (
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
      {centre && tv ? (
        <g textAnchor="middle" fontFamily={font} pointerEvents="none">
          <text x={c} y={c - 6 * k} fontSize={30 * k} fill="var(--ink-1)" fontWeight={800}>
            {centre.title}
          </text>
          <text x={c} y={c + 12 * k} fontSize={textSize(9)} fill="var(--ink-3)" letterSpacing={k}>
            {centre.label.toLocaleUpperCase()}
          </text>
          <text x={c} y={c + 26 * k} fontSize={textSize(9)} fill="var(--ink-3)">
            {centre.detail}
          </text>
        </g>
      ) : centre ? (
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
