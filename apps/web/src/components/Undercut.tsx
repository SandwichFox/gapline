// Undercut / overcut calculator against a rival, with every model input visible and editable.

import {
  DEFAULT_FRESH_GAIN,
  fitDegradation,
  observedFreshGain,
  referencePace,
  simulateExchange,
  type CarModel,
  type DriverRow,
  type Exchange,
} from '@f1dash/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStrategy } from '../lib/strategy';
import { useSession } from '../lib/store';
import { Empty } from './Panel';
import { TyreBadge } from './TyreBadge';

type Field = 'myPace' | 'rivalPace' | 'myDeg' | 'rivalDeg' | 'freshGain' | 'freshDeg' | 'warmup';

const NEXT_COMPOUND: Record<string, string> = { SOFT: 'MEDIUM', MEDIUM: 'HARD', HARD: 'MEDIUM' };

export function Undercut() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const { rows, gaps, driver, pitLoss } = useStrategy();
  const [rivalNum, setRivalNum] = useState<string>();
  const [compound, setCompound] = useState<string>();
  const [overrides, setOverrides] = useState<Partial<Record<Field, number>>>({});

  const live = rows.filter((r) => !r.retired);
  const idx = driver ? live.findIndex((r) => r.num === driver.num) : -1;
  const ahead = idx > 0 ? live[idx - 1] : undefined;
  const behind = idx >= 0 ? live[idx + 1] : undefined;
  const rival = live.find((r) => r.num === rivalNum && r.num !== driver?.num) ?? ahead ?? behind;
  const next = compound ?? NEXT_COMPOUND[driver?.tyre.compound ?? ''] ?? 'HARD';

  const model = useMemo(() => {
    if (!driver || !rival) return undefined;
    const laps = state.derived.laps;
    const auto = {
      myPace: referencePace(laps[driver.num] ?? []),
      rivalPace: referencePace(laps[rival.num] ?? []),
      myDeg: fitDegradation(laps[driver.num] ?? [])?.slopeMs,
      rivalDeg: fitDegradation(laps[rival.num] ?? [])?.slopeMs,
      freshGain: observedFreshGain(laps, next),
      freshDeg: undefined as number | undefined,
      warmup: undefined as number | undefined,
    };
    const defaults: Record<Field, number> = {
      myPace: auto.myPace ?? 90_000,
      rivalPace: auto.rivalPace ?? auto.myPace ?? 90_000,
      myDeg: 50,
      rivalDeg: 50,
      freshGain: DEFAULT_FRESH_GAIN[next] ?? 1000,
      freshDeg: 40,
      warmup: 300,
    };
    const value = (f: Field) => overrides[f] ?? auto[f] ?? defaults[f];
    const source = (f: Field): 'manual' | 'measured' | 'default' =>
      overrides[f] !== undefined ? 'manual' : auto[f] !== undefined ? 'measured' : 'default';
    return { value, source };
  }, [driver, rival, state, next, overrides]);

  if (!driver || !rival || !model) return <Empty>{t('undercut.waiting')}</Empty>;

  const gapTo = (a: DriverRow, b: DriverRow) => {
    const ga = gaps.get(a.num);
    const gb = gaps.get(b.num);
    return ga !== undefined && gb !== undefined ? gb - ga : undefined;
  };
  // Positive: the attacker is behind.
  const rivalAhead = (gaps.get(rival.num) ?? 0) < (gaps.get(driver.num) ?? 0);
  const me: CarModel = {
    paceMs: model.value('myPace'),
    degMs: model.value('myDeg'),
    freshGainMs: model.value('freshGain'),
    freshDegMs: model.value('freshDeg'),
    warmupMs: model.value('warmup'),
  };
  const them: CarModel = {
    paceMs: model.value('rivalPace'),
    degMs: model.value('rivalDeg'),
    freshGainMs: model.value('freshGain'),
    freshDegMs: model.value('freshDeg'),
    warmupMs: model.value('warmup'),
  };
  const gap = rivalAhead ? gapTo(rival, driver) : gapTo(driver, rival);
  const attacker = rivalAhead ? me : them;
  const defender = rivalAhead ? them : me;

  const run = (kind: 'undercut' | 'overcut') =>
    gap === undefined
      ? []
      : [1, 2, 3].map((k) =>
          simulateExchange({ attacker, defender, gapMs: gap, pitLossMs: pitLoss.ms, k, kind }),
        );
  const undercut = run('undercut');
  const overcut = run('overcut');
  // Threat: the car behind undercutting this driver with an immediate response.
  const threat =
    behind && gapTo(driver, behind) !== undefined
      ? simulateExchange({
          attacker: {
            ...them,
            paceMs: referencePace(state.derived.laps[behind.num] ?? []) ?? me.paceMs,
            degMs: fitDegradation(state.derived.laps[behind.num] ?? [])?.slopeMs ?? me.degMs,
          },
          defender: me,
          gapMs: gapTo(driver, behind)!,
          pitLossMs: pitLoss.ms,
          k: 1,
          kind: 'undercut',
        })
      : undefined;

  const fields: { f: Field; label: string; unit: string; scale: number }[] = [
    { f: 'myPace', label: t('undercut.pace', { tla: driver.tla }), unit: 's', scale: 1000 },
    { f: 'rivalPace', label: t('undercut.pace', { tla: rival.tla }), unit: 's', scale: 1000 },
    { f: 'myDeg', label: t('undercut.deg', { tla: driver.tla }), unit: 's/lap', scale: 1000 },
    { f: 'rivalDeg', label: t('undercut.deg', { tla: rival.tla }), unit: 's/lap', scale: 1000 },
    { f: 'freshGain', label: t('undercut.freshGain'), unit: 's', scale: 1000 },
    { f: 'freshDeg', label: t('undercut.freshDeg'), unit: 's/lap', scale: 1000 },
    { f: 'warmup', label: t('undercut.warmup'), unit: 's', scale: 1000 },
  ];

  return (
    <div className="flex flex-col gap-2 p-2 text-[13px]" data-testid="undercut">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold">{driver.tla}</span>
        <span className="text-ink-3">{t('undercut.vs')}</span>
        <select
          aria-label={t('undercut.rival')}
          value={rival.num}
          onChange={(e) => setRivalNum(e.target.value)}
          className="rounded border border-line bg-surface-2 px-1.5 py-0.5"
        >
          {live
            .filter((r) => r.num !== driver.num)
            .map((r) => (
              <option key={r.num} value={r.num}>
                {r.position ? `P${r.position} ` : ''}
                {r.tla}
              </option>
            ))}
        </select>
        <span className="text-ink-3">{t('undercut.onto')}</span>
        <select
          aria-label={t('undercut.compound')}
          value={next}
          onChange={(e) => setCompound(e.target.value)}
          className="rounded border border-line bg-surface-2 px-1.5 py-0.5"
        >
          {['SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE', 'WET'].map((c) => (
            <option key={c} value={c}>
              {t(`tyre.${c.toLowerCase()}`)}
            </option>
          ))}
        </select>
        <TyreBadge compound={next} size={16} />
        <span className="ml-auto text-ink-3 tabular">
          {gap !== undefined
            ? t(rivalAhead ? 'undercut.gapBehind' : 'undercut.gapAhead', {
                s: (Math.abs(gap) / 1000).toFixed(1),
              })
            : '–'}
        </span>
      </div>

      <table className="w-full tabular">
        <thead className="text-[10px] tracking-wide text-ink-3 uppercase">
          <tr>
            <th className="text-left font-semibold">{t('undercut.rivalStops')}</th>
            <th className="text-right font-semibold">
              {rivalAhead ? t('undercut.iPitFirst') : t('undercut.rivalPitsFirst', { tla: rival.tla })}
            </th>
            <th className="text-right font-semibold">
              {rivalAhead ? t('undercut.rivalPitsFirst', { tla: rival.tla }) : t('undercut.iPitFirst')}
            </th>
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2].map((i) => (
            <tr key={i} className="border-t border-line/50">
              <td className="py-1 text-ink-2">{t('undercut.lapsLater', { count: i + 1 })}</td>
              <td className="text-right">
                <Verdict ex={undercut[i]} invert={!rivalAhead} />
              </td>
              <td className="text-right">
                <Verdict ex={overcut[i]} invert={!rivalAhead} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {threat && behind ? (
        <p className="text-xs">
          <span className="text-ink-3">{t('undercut.threat', { tla: behind.tla })}</span>{' '}
          <Verdict
            ex={threat}
            label={
              threat.verdict === 'yes'
                ? t('undercut.threatHigh')
                : threat.verdict === 'close'
                  ? t('undercut.threatClose')
                  : t('undercut.threatLow')
            }
          />
        </p>
      ) : null}

      <details className="rounded-md bg-surface-2 px-2 py-1">
        <summary className="cursor-pointer text-xs text-ink-2">{t('undercut.inputs')}</summary>
        <div className="mt-1 grid grid-cols-[1fr_auto_auto] items-center gap-x-2 gap-y-1 text-xs">
          {fields.map(({ f, label, unit, scale }) => (
            <label key={f} className="contents">
              <span className="text-ink-2">{label}</span>
              <input
                type="number"
                step={unit === 's/lap' ? 0.01 : 0.1}
                value={overrides[f] !== undefined ? overrides[f]! / scale : ''}
                placeholder={(model.value(f) / scale).toFixed(unit === 's/lap' ? 2 : 3)}
                onChange={(e) =>
                  setOverrides((o) => ({
                    ...o,
                    [f]: e.target.value === '' ? undefined : Number(e.target.value) * scale,
                  }))
                }
                className="w-20 rounded border border-line bg-surface-1 px-1 text-right tabular"
              />
              <span className="w-16 text-[10px] text-ink-3">
                {unit} · {t(`undercut.source.${model.source(f)}`)}
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-ink-3">
          {t('undercut.model', { loss: (pitLoss.ms / 1000).toFixed(1) })}
        </p>
      </details>
    </div>
  );
}

function Verdict({ ex, invert, label }: { ex?: Exchange; invert?: boolean; label?: string }) {
  const { t } = useTranslation();
  if (!ex) return <span className="text-ink-3">–</span>;
  // From the chosen driver's point of view when they are the defender.
  const margin = invert ? -ex.marginMs : ex.marginMs;
  const verdict = margin > 500 ? 'yes' : margin < -500 ? 'no' : 'close';
  const icon = verdict === 'yes' ? '✓' : verdict === 'close' ? '≈' : '✗';
  const cls = verdict === 'yes' ? 'text-t-green' : verdict === 'close' ? 'text-s-warning' : 'text-ink-3';
  return (
    <span className={`font-semibold ${cls}`} title={t(`undercut.verdict.${verdict}`)}>
      {label ?? `${icon} ${margin > 0 ? '+' : ''}${(margin / 1000).toFixed(1)} s`}
    </span>
  );
}
