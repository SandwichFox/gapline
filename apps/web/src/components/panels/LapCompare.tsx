// Two laps side by side over the lap distance: the running time difference, speed, throttle,
// brake and gear, and a map coloured by who was faster through each stretch.

import {
  compareLaps,
  formatLapTime,
  lapTrace,
  selectDriverRows,
  type DriverRow,
  type LapComparison,
  type LapRecord,
} from '@gapline/core';
import { ArrowLeftRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLapTelemetry } from '../../lib/data/api';
import { buildGeometry, useSessionCircuit } from '../../lib/data/circuit';
import { similarColor } from '../../lib/session/focus';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { LineChart, type Series } from '../charts/LineChart';
import { Empty } from '../ui/Panel';

interface Pick {
  num?: string;
  lap?: number;
}

const timedLaps = (laps: LapRecord[] | undefined) =>
  (laps ?? []).filter((l): l is LapRecord & { time: number } => l.time !== undefined);

function fastest(laps: LapRecord[] | undefined): number | undefined {
  let best: (LapRecord & { time: number }) | undefined;
  for (const l of timedLaps(laps)) if (!l.pitIn && !l.pitOut && (!best || l.time < best.time)) best = l;
  return best?.lap;
}

const km = (m: number) => (m / 1000).toFixed(1);
const sec = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : '±'}${(Math.abs(ms) / 1000).toFixed(3)}`;

export function LapCompare() {
  const request = useUi((s) => s.lapCompare);
  // A new request (from the driver panel) starts over with its drivers.
  return <LapCompareView key={request.nonce} initialA={request.a} initialB={request.b} />;
}

function LapCompareView({ initialA, initialB }: { initialA?: string; initialB?: string }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const mode = useSession((s) => s.mode);
  const session = useSession((s) => s.session);
  const capabilities = useSession((s) => s.capabilities);
  const selected = useUi((s) => s.selected);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const laps = state.derived.laps;
  const compareWith = useUi((s) => s.compare);
  const [pickA, setPickA] = useState<Pick>({ num: initialA });
  const [pickB, setPickB] = useState<Pick>({ num: initialB });
  const [hoverD, setHoverD] = useState<number>();

  // Defaults: the selected driver's fastest lap against the fastest lap of the session (or of the
  // car next to them when that is the same driver).
  const byFastest = useMemo(
    () =>
      rows
        .map((r) => ({ r, lap: fastest(laps[r.num]) }))
        .filter((x): x is { r: DriverRow; lap: number } => x.lap !== undefined)
        .sort(
          (x, y) =>
            laps[x.r.num]!.find((l) => l.lap === x.lap)!.time! -
            laps[y.r.num]!.find((l) => l.lap === y.lap)!.time!,
        ),
    [rows, laps],
  );
  const aNum = pickA.num ?? selected ?? byFastest[0]?.r.num;
  const aLap = pickA.lap ?? fastest(laps[aNum ?? '']);
  const fallbackB = byFastest.find((x) => x.r.num !== aNum)?.r.num;
  const bNum = pickB.num ?? (compareWith !== aNum ? compareWith : undefined) ?? fallbackB;
  const bLap = pickB.lap ?? fastest(laps[bNum ?? '']);

  const sessionKey = mode === 'live' ? 'live' : session?.id;
  const ta = useLapTelemetry(sessionKey, aNum, aLap);
  const tb = useLapTelemetry(sessionKey, bNum, bLap);

  const circuit = useSessionCircuit(state.topics.SessionInfo, state.topics.GameTrack);

  const cmp = useMemo(() => {
    if (!ta.data || !tb.data) return undefined;
    const a = lapTrace(ta.data, ta.data.car, ta.data.pos);
    const b = lapTrace(tb.data, tb.data.car, tb.data.pos);
    return a && b ? compareLaps(a, b) : undefined;
  }, [ta.data, tb.data]);

  if (capabilities?.lapsOnly || capabilities?.carData === false)
    return <Empty>{t('compare.noTelemetry')}</Empty>;
  if (!aNum || !bNum) return <Empty>{t('compare.waiting')}</Empty>;

  const rowA = rows.find((r) => r.num === aNum);
  const rowB = rows.find((r) => r.num === bNum);
  const colorA = rowA?.color ?? 'var(--ink-1)';
  // Team-mates share a colour; the second car is then drawn dashed.
  const sameColour = similarColor(colorA, rowB?.color ?? '');
  const colorB = rowB?.color ?? 'var(--ink-2)';
  const lapA = laps[aNum]?.find((l) => l.lap === aLap);
  const lapB = laps[bNum]?.find((l) => l.lap === bLap);
  const loading = ta.isLoading || tb.isLoading;
  const failed = ta.isError || tb.isError;

  const picker = (
    pick: Pick,
    num: string | undefined,
    lap: number | undefined,
    set: (p: Pick) => void,
    label: string,
  ) => (
    <div className="flex items-center gap-1">
      <select
        aria-label={t('compare.driver', { which: label })}
        value={num ?? ''}
        onChange={(e) => set({ num: e.target.value, lap: undefined })}
        className="rounded border border-line bg-surface-2 px-1.5 py-0.5"
        data-testid={`compare-driver-${label}`}
      >
        {rows.map((r) => (
          <option key={r.num} value={r.num}>
            {r.tla}
          </option>
        ))}
      </select>
      <select
        aria-label={t('compare.lap', { which: label })}
        value={lap ?? ''}
        onChange={(e) => set({ ...pick, num, lap: Number(e.target.value) })}
        className="rounded border border-line bg-surface-2 px-1.5 py-0.5 tabular"
        data-testid={`compare-lap-${label}`}
      >
        {timedLaps(laps[num ?? ''])
          .slice()
          .reverse()
          .map((l) => (
            <option key={l.lap} value={l.lap}>
              {t('compare.lapOption', { lap: l.lap, time: formatLapTime(l.time) })}
              {l.lap === fastest(laps[num ?? '']) ? ' ★' : ''}
            </option>
          ))}
      </select>
    </div>
  );

  return (
    <div className="flex h-full flex-col text-[0.8125rem]" data-testid="lap-compare">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-1.5 text-xs">
        {picker(pickA, aNum, aLap, setPickA, 'A')}
        <button
          type="button"
          aria-label={t('compare.swap')}
          onClick={() => {
            setPickA({ num: bNum, lap: bLap });
            setPickB({ num: aNum, lap: aLap });
          }}
          className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
        >
          <ArrowLeftRight size={14} />
        </button>
        {picker(pickB, bNum, bLap, setPickB, 'B')}
        {lapA?.time !== undefined && lapB?.time !== undefined ? (
          <span className="ml-auto tabular" data-testid="compare-summary">
            <span className="font-semibold" style={{ color: colorA }}>
              {rowA?.tla} {formatLapTime(lapA.time)}
            </span>
            <span className="text-ink-3"> · </span>
            <span className="font-semibold" style={{ color: colorB }}>
              {rowB?.tla} {formatLapTime(lapB.time)}
            </span>
            <span className="text-ink-3"> · {sec(lapB.time - lapA.time)} s</span>
          </span>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1 py-1">
        {failed ? (
          <Empty>{t('compare.unavailable')}</Empty>
        ) : loading || !cmp ? (
          <Empty>{t('common.loading')}</Empty>
        ) : (
          <Charts
            cmp={cmp}
            a={{ tla: rowA?.tla ?? aNum, color: colorA }}
            b={{ tla: rowB?.tla ?? bNum, color: colorB, dashed: sameColour }}
            hoverD={hoverD}
            setHoverD={setHoverD}
            circuit={circuit.data}
            sectors={[lapA?.sectors ?? [], lapB?.sectors ?? []]}
          />
        )}
      </div>
    </div>
  );
}

function Charts({
  cmp,
  a,
  b,
  hoverD,
  setHoverD,
  circuit,
  sectors,
}: {
  cmp: LapComparison;
  a: { tla: string; color: string };
  b: { tla: string; color: string; dashed?: boolean };
  hoverD?: number;
  setHoverD: (d: number | undefined) => void;
  circuit?: Parameters<typeof buildGeometry>[0];
  sectors: [(number | undefined)[], (number | undefined)[]];
}) {
  const { t } = useTranslation();
  const series = (pick: (p: LapComparison['points'][number]['a']) => number): Series[] => [
    { id: 'a', label: a.tla, color: a.color, points: cmp.points.map((p) => ({ x: p.d, y: pick(p.a) })) },
    {
      id: 'b',
      label: b.tla,
      color: b.color,
      dashed: b.dashed,
      points: cmp.points.map((p) => ({ x: p.d, y: pick(p.b) })),
    },
  ];
  const common = {
    xFormat: km,
    hoverX: hoverD,
    onHoverX: setHoverD,
    noTooltip: true,
    xDomain: [0, cmp.lengthM] as [number, number],
  };
  const at = hoverD !== undefined ? cmp.points.find((p) => p.d === hoverD) : undefined;
  const corners = circuit?.corners ?? [];
  const cornerAt = (px?: number, py?: number) => {
    if (px === undefined || py === undefined || !corners.length) return undefined;
    // Game positions are in the game's frame; the corners in the circuit's.
    const [x, y] = circuit?.toCircuit ? circuit.toCircuit(px, py) : [px, py];
    let best = corners[0]!;
    for (const c of corners)
      if (
        (c.trackPosition.x - x) ** 2 + (c.trackPosition.y - y) ** 2 <
        (best.trackPosition.x - x) ** 2 + (best.trackPosition.y - y) ** 2
      )
        best = c;
    return `T${best.number}${best.letter ?? ''}`;
  };
  const zone = (z: LapComparison['zonesA'][number]) =>
    `${cornerAt(z.x, z.y) ?? `${km(z.fromM)}–${km(z.toM)} km`} ${(z.gainMs / 1000).toFixed(2)} s`;
  const sectorDelta = [0, 1, 2].map((i) => {
    const x = sectors[0][i];
    const y = sectors[1][i];
    return x !== undefined && y !== undefined ? y - x : undefined;
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2 lg:grid-cols-[1fr_minmax(180px,30%)]">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap gap-x-4 px-1 text-xs tabular" data-testid="compare-readout">
            {at ? (
              <>
                <span className="text-ink-3">{km(at.d)} km</span>
                <span style={{ color: a.color }}>
                  {a.tla} {Math.round(at.a.speed)} km/h · G{at.a.gear}
                </span>
                <span style={{ color: b.color }}>
                  {b.tla} {Math.round(at.b.speed)} km/h · G{at.b.gear}
                </span>
                <span className="font-semibold">Δ {sec(at.deltaMs)} s</span>
              </>
            ) : (
              <span className="text-ink-3">{t('compare.hint', { a: a.tla, b: b.tla })}</span>
            )}
          </div>
          <Label>{t('compare.delta', { a: a.tla, b: b.tla })}</Label>
          <LineChart
            {...common}
            height={110}
            series={[
              {
                id: 'delta',
                label: 'Δ',
                color: 'var(--ink-1)',
                points: cmp.points.map((p) => ({ x: p.d, y: p.deltaMs / 1000 })),
              },
            ]}
            yFormat={(v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`}
            ariaLabel={t('compare.delta', { a: a.tla, b: b.tla })}
            testId="compare-delta"
          />
          <Label>{t('compare.speed')}</Label>
          <LineChart
            {...common}
            height={150}
            series={series((p) => p.speed)}
            yFormat={(v) => String(Math.round(v))}
            ariaLabel={t('compare.speed')}
            testId="compare-speed"
          />
          <Label>{t('compare.throttle')}</Label>
          <LineChart
            {...common}
            height={80}
            series={series((p) => Math.min(100, p.throttle))}
            yDomain={[0, 100]}
            yTicks={[0, 50, 100]}
            yFormat={(v) => `${Math.round(v)}`}
            ariaLabel={t('compare.throttle')}
          />
          <Label>{t('compare.brake')}</Label>
          <LineChart
            {...common}
            height={60}
            series={series((p) => (p.brake > 0 ? 1 : 0))}
            yDomain={[0, 1]}
            yTicks={[0, 1]}
            yFormat={(v) => (v === 1 ? t('compare.on') : '')}
            ariaLabel={t('compare.brake')}
          />
          <Label>{t('compare.gear')}</Label>
          <LineChart
            {...common}
            height={80}
            series={series((p) => p.gear)}
            yDomain={[0, 8]}
            yTicks={[2, 4, 6, 8]}
            yFormat={(v) => String(v)}
            ariaLabel={t('compare.gear')}
          />
          <Label>{t('compare.rpm')}</Label>
          <LineChart
            {...common}
            height={90}
            series={series((p) => p.rpm)}
            yFormat={(v) => `${Math.round(v / 100) / 10}k`}
            ariaLabel={t('compare.rpm')}
          />
        </div>
        <div className="flex flex-col gap-2 text-xs">
          <MiniMap cmp={cmp} a={a} b={b} hoverD={hoverD} circuit={circuit} />
          <table className="w-full tabular">
            <tbody>
              {sectorDelta.map((d, i) => (
                <tr key={i} className="border-t border-line/50">
                  <td className="py-0.5 text-ink-3">S{i + 1}</td>
                  <td className="text-right font-semibold">{d === undefined ? '–' : `${sec(d)} s`}</td>
                </tr>
              ))}
              <tr className="border-t border-line/50">
                <td className="py-0.5 text-ink-3">{t('compare.topSpeed')}</td>
                <td className="text-right">
                  <span style={{ color: a.color }}>
                    {Math.round(Math.max(...cmp.points.map((p) => p.a.speed)))}
                  </span>
                  {' / '}
                  <span style={{ color: b.color }}>
                    {Math.round(Math.max(...cmp.points.map((p) => p.b.speed)))}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
          {[
            { who: a, zones: cmp.zonesA },
            { who: b, zones: cmp.zonesB },
          ].map(({ who, zones }) =>
            zones.length ? (
              <div key={who.tla} data-testid="compare-zones">
                <div className="font-semibold" style={{ color: who.color }}>
                  {t('compare.gains', { tla: who.tla })}
                </div>
                <ul className="text-ink-2">
                  {zones.map((z) => (
                    <li key={z.fromM}>{zone(z)}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          <p className="text-[0.6875rem] text-ink-3">{t('compare.note')}</p>
        </div>
      </div>
    </div>
  );
}

function Label({ children }: { children: string }) {
  return (
    <div className="px-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">{children}</div>
  );
}

/** The lap on the map, each stretch in the colour of the car that was faster through it. */
function MiniMap({
  cmp,
  a,
  b,
  hoverD,
  circuit,
}: {
  cmp: LapComparison;
  a: { color: string };
  b: { color: string };
  hoverD?: number;
  circuit?: Parameters<typeof buildGeometry>[0];
}) {
  const geometry = useMemo(() => (circuit ? buildGeometry(circuit) : undefined), [circuit]);
  const project = geometry?.project ?? ((x: number, y: number): [number, number] => [x, -y]);
  const pts = cmp.points.filter((p) => p.a.x !== undefined && p.a.y !== undefined);
  if (pts.length < 10) return null;
  const xy = pts.map((p) => ({ d: p.d, xy: project(p.a.x!, p.a.y!) }));
  const xs = xy.map((p) => p.xy[0]);
  const ys = xy.map((p) => p.xy[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(maxX - minX, maxY - minY);
  const pad = size * 0.06;
  const colour = (d: number) => {
    const s = cmp.segments.find((seg) => d >= seg.fromM && d < seg.toM);
    return s?.faster === 'a' ? a.color : s?.faster === 'b' ? b.color : 'var(--surface-3)';
  };
  const hover =
    hoverD !== undefined
      ? xy.reduce((p, q) => (Math.abs(q.d - hoverD) < Math.abs(p.d - hoverD) ? q : p))
      : undefined;
  return (
    <svg
      viewBox={`${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`}
      className="aspect-square w-full"
      role="img"
      aria-label="map"
      data-testid="compare-map"
    >
      {xy.slice(1).map((p, i) => (
        <line
          key={p.d}
          x1={xy[i]!.xy[0]}
          y1={xy[i]!.xy[1]}
          x2={p.xy[0]}
          y2={p.xy[1]}
          stroke={colour(p.d)}
          strokeWidth={size * 0.018}
          strokeLinecap="round"
        />
      ))}
      <circle cx={xy[0]!.xy[0]} cy={xy[0]!.xy[1]} r={size * 0.015} fill="var(--ink-1)" />
      {hover ? (
        <circle
          cx={hover.xy[0]}
          cy={hover.xy[1]}
          r={size * 0.025}
          fill="var(--surface-1)"
          stroke="var(--ink-1)"
          strokeWidth={size * 0.008}
        />
      ) : null}
    </svg>
  );
}
