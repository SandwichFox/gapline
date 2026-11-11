import { formatLapTime, referencePace, selectDriverRows, type DriverRow } from '@gapline/core';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { dashedSet } from '../../lib/session/focus';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { LineChart } from '../charts/LineChart';
import { Empty } from '../ui/Panel';
import { TyreBadge } from '../ui/TyreBadge';
import { LiveFace } from '../driver/LiveFace';

export function HeadToHead() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const { selected, compare, select, setCompare } = useUi();
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const a = rows.find((r) => r.num === selected) ?? rows[0];
  const b = rows.find((r) => r.num === compare && r.num !== a?.num) ?? rows.find((r) => r.num !== a?.num);
  if (!a || !b) return <Empty>{t('h2h.pick')}</Empty>;

  const laps = state.derived.laps;
  const dashed = dashedSet(rows);
  const lapsOf = (r: DriverRow) =>
    (laps[r.num] ?? [])
      .filter((l) => l.time && !l.pitIn && !l.pitOut && l.lap > 1)
      .map((l) => ({ x: l.lap, y: l.time! / 1000 }));
  // Gap between the two at each line crossing (positive: A behind B).
  const bByLap = new Map((laps[b.num] ?? []).map((l) => [l.lap, l.t]));
  const delta = (laps[a.num] ?? [])
    .filter((l) => bByLap.has(l.lap))
    .map((l) => ({ x: l.lap, y: (l.t - bByLap.get(l.lap)!) / 1000 }));
  const stats = state.topics.TimingStats?.Lines ?? {};
  const best = (r: DriverRow, i: number) => stats[r.num]?.BestSectors?.[i]?.Value || '–';
  const topSpeed = (r: DriverRow) => stats[r.num]?.BestSpeeds?.ST?.Value || '–';
  const pace = (r: DriverRow) => {
    const p = referencePace(laps[r.num] ?? [], 5);
    return p ? formatLapTime(p) : '–';
  };

  const Picker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-xs"
    >
      {rows.map((r) => (
        <option key={r.num} value={r.num}>
          {r.tla}
        </option>
      ))}
    </select>
  );

  const Row = ({ label, av, bv }: { label: string; av: ReactNode; bv: ReactNode }) => (
    <tr className="border-t border-line/50">
      <td className="py-1 text-right font-semibold">{av}</td>
      <td className="px-2 text-center text-[0.6875rem] text-ink-3">{label}</td>
      <td className="py-1 font-semibold">{bv}</td>
    </tr>
  );

  return (
    <div className="flex flex-col gap-2 p-2" data-testid="head-to-head">
      <div className="flex items-center justify-center gap-2 text-sm">
        <LiveFace row={a} className="size-9 text-[0.625rem]" />
        <Picker value={a.num} onChange={(v) => select(v)} />
        <span className="text-ink-3">vs</span>
        <Picker value={b.num} onChange={(v) => setCompare(v)} />
        <LiveFace row={b} className="size-9 text-[0.625rem]" />
      </div>
      <table className="w-full text-[0.8125rem] tabular">
        <tbody>
          <Row label={t('drawer.position')} av={a.position ?? '–'} bv={b.position ?? '–'} />
          <Row label={t('tower.best')} av={a.bestLap.value ?? '–'} bv={b.bestLap.value ?? '–'} />
          <Row label={t('h2h.pace')} av={pace(a)} bv={pace(b)} />
          {[0, 1, 2].map((i) => (
            <Row key={i} label={t('h2h.bestSector', { n: i + 1 })} av={best(a, i)} bv={best(b, i)} />
          ))}
          <Row label={t('h2h.topSpeed')} av={topSpeed(a)} bv={topSpeed(b)} />
          <Row
            label={t('tower.tyre')}
            av={
              <span className="inline-flex items-center gap-1">
                {a.tyre.age ?? ''} <TyreBadge compound={a.tyre.compound} size={15} />
              </span>
            }
            bv={
              <span className="inline-flex items-center gap-1">
                <TyreBadge compound={b.tyre.compound} size={15} /> {b.tyre.age ?? ''}
              </span>
            }
          />
          <Row label={t('tower.pits')} av={a.pitStops} bv={b.pitStops} />
        </tbody>
      </table>
      {delta.length > 1 ? (
        <div>
          <div className="px-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('h2h.gap', { a: a.tla, b: b.tla })}
          </div>
          <LineChart
            ariaLabel={t('h2h.gap', { a: a.tla, b: b.tla })}
            series={[{ id: 'delta', label: `${a.tla} − ${b.tla}`, color: a.color, points: delta }]}
            yFormat={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`}
            xTitle={t('charts.lap')}
            height={140}
          />
        </div>
      ) : null}
      {lapsOf(a).length > 1 ? (
        <div>
          <div className="px-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('charts.laps')}
          </div>
          <LineChart
            ariaLabel={t('charts.laps')}
            series={[
              {
                id: a.num,
                label: a.tla,
                color: a.color,
                dashed: dashed.has(a.num) && a.color === b.color,
                points: lapsOf(a),
              },
              { id: b.num, label: b.tla, color: b.color, dashed: a.color === b.color, points: lapsOf(b) },
            ]}
            yFormat={(v) => formatLapTime(v * 1000, 1)}
            xTitle={t('charts.lap')}
            height={160}
          />
        </div>
      ) : null}
    </div>
  );
}
