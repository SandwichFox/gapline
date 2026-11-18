// Undercut / overcut calculator against a rival, with every model input visible and editable.

import {
  DEFAULT_FRESH_GAIN,
  assumptionSpread,
  exchangeRange,
  type CarSpread,
  type ExchangeRange,
  fitDegradation,
  observedFreshGain,
  optimalStop,
  referencePace,
  simulateExchange,
  type CarModel,
  type DriverRow,
  type Exchange,
  type PitWindow,
} from '@gapline/core';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { prepareReplay, useMeetingLongRuns } from '../../lib/data/api';
import { ChevronDown } from 'lucide-react';
import { useStrategy } from '../../lib/session/strategy';
import { useSession } from '../../lib/session/store';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { Empty } from '../ui/Panel';
import { TyreBadge } from '../ui/TyreBadge';

type Field =
  | 'myPace'
  | 'rivalPace'
  | 'myDeg'
  | 'rivalDeg'
  | 'freshGain'
  | 'freshDeg'
  | 'warmup'
  | 'myPenalty'
  | 'rivalPenalty';

const NEXT_COMPOUND: Record<string, string> = { SOFT: 'MEDIUM', MEDIUM: 'HARD', HARD: 'MEDIUM' };

export function Undercut() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const { rows, gaps, driver, pitLoss, penaltyMs, lapsLeft } = useStrategy();
  const session = useSession((s) => s.session);
  const [loadingPractice, setLoadingPractice] = useState(false);
  const [sensitivity, setSensitivity] = useState(1);
  const tvDesign = useSettings((st) => isNewDesign(st.design));
  const practice = useMeetingLongRuns(
    session?.kind === 'race' || session?.kind === 'sprint' ? session.meetingKey : undefined,
    session?.year,
    loadingPractice,
  );
  const practiceDeg = (compound?: string) =>
    compound ? practice.data?.byCompound[compound]?.degMs : undefined;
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
      // Open time penalties from race control, served at the next stop.
      myPenalty: penaltyMs(driver.num) || undefined,
      rivalPenalty: penaltyMs(rival.num) || undefined,
    };
    const defaults: Record<Field, number> = {
      myPace: auto.myPace ?? 90_000,
      rivalPace: auto.rivalPace ?? auto.myPace ?? 90_000,
      myDeg: 50,
      rivalDeg: 50,
      freshGain: DEFAULT_FRESH_GAIN[next] ?? 1000,
      freshDeg: 40,
      warmup: 300,
      myPenalty: 0,
      rivalPenalty: 0,
    };
    // Until a stint has enough clean laps, degradation comes from this weekend's practice long runs.
    const fromPractice: Partial<Record<Field, number>> = {
      myDeg: practiceDeg(driver.tyre.compound),
      rivalDeg: practiceDeg(rival.tyre.compound),
      freshDeg: practiceDeg(next),
    };
    const value = (f: Field) => overrides[f] ?? auto[f] ?? fromPractice[f] ?? defaults[f];
    const source = (f: Field): 'manual' | 'measured' | 'practice' | 'default' =>
      overrides[f] !== undefined
        ? 'manual'
        : auto[f] !== undefined
          ? 'measured'
          : fromPractice[f] !== undefined
            ? 'practice'
            : 'default';
    return { value, source };
    // practiceDeg reads practice.data, which is the dependency that changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driver, rival, state, next, overrides, penaltyMs, practice.data]);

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
    penaltyMs: model.value('myPenalty'),
  };
  const them: CarModel = {
    paceMs: model.value('rivalPace'),
    degMs: model.value('rivalDeg'),
    freshGainMs: model.value('freshGain'),
    freshDegMs: model.value('freshDeg'),
    warmupMs: model.value('warmup'),
    penaltyMs: model.value('rivalPenalty'),
  };
  const gap = rivalAhead ? gapTo(rival, driver) : gapTo(driver, rival);
  const attacker = rivalAhead ? me : them;
  const defender = rivalAhead ? them : me;

  const spread = (other: boolean): CarSpread => ({
    paceMs: assumptionSpread(model.source(other ? 'rivalPace' : 'myPace'), 'paceMs') * sensitivity,
    degMs: assumptionSpread(model.source(other ? 'rivalDeg' : 'myDeg'), 'degMs') * sensitivity,
    freshGainMs: assumptionSpread(model.source('freshGain'), 'freshGainMs') * sensitivity,
    freshDegMs: assumptionSpread(model.source('freshDeg'), 'freshDegMs') * sensitivity,
    warmupMs: assumptionSpread(model.source('warmup'), 'warmupMs') * sensitivity,
  });
  const pitSpreadMs =
    { observed: 500, circuit: 1000, override: 1000, default: 2000 }[pitLoss.source] * sensitivity;
  const run = (kind: 'undercut' | 'overcut') =>
    gap === undefined
      ? []
      : [1, 2, 3].map((k) =>
          exchangeRange({
            attacker,
            defender,
            gapMs: gap,
            pitLossMs: pitLoss.ms,
            k,
            kind,
            attackerSpread: spread(!rivalAhead),
            defenderSpread: spread(rivalAhead),
            pitSpreadMs,
          }),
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
            penaltyMs: penaltyMs(behind.num),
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
    { f: 'myPenalty', label: t('undercut.penalty', { tla: driver.tla }), unit: 's', scale: 1000 },
    { f: 'rivalPenalty', label: t('undercut.penalty', { tla: rival.tla }), unit: 's', scale: 1000 },
  ];
  // The best lap for this driver's next stop, with the same model and the chosen compound.
  const pitWindow =
    lapsLeft !== undefined ? optimalStop({ car: me, lapsLeft, pitLossMs: pitLoss.ms }) : undefined;
  const lapOf = (after: number) => driver.laps + 1 + after;
  // The Broadcast design: the pickers as capsules (the rival's team colour, the compound's tyre),
  // the threat first, and the note on the ranges at the foot.
  const tv = tvDesign;
  const pick = tv
    ? 'h-7 cursor-pointer appearance-none bg-transparent pr-6 font-display font-extrabold text-ink-1 outline-none [field-sizing:content]'
    : 'rounded border border-line bg-surface-2 px-1.5 py-0.5';
  const capsule = (lead: ReactNode, select: ReactNode) =>
    tv ? (
      <span className="relative inline-flex items-center gap-2 rounded-full bg-surface-2 pl-3">
        {lead}
        {select}
        <ChevronDown size={12} aria-hidden className="pointer-events-none absolute right-2.5" />
      </span>
    ) : (
      select
    );

  const rivalSelect = (
    <select
      aria-label={t('undercut.rival')}
      value={rival.num}
      onChange={(e) => setRivalNum(e.target.value)}
      className={pick}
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
  );
  const compoundSelect = (
    <select
      aria-label={t('undercut.compound')}
      value={next}
      onChange={(e) => setCompound(e.target.value)}
      className={pick}
    >
      {['SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE', 'WET'].map((c) => (
        <option key={c} value={c}>
          {t(`tyre.${c.toLowerCase()}`)}
        </option>
      ))}
    </select>
  );

  const controls = (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className={tv ? 'font-display text-[0.9375rem] font-extrabold' : 'font-semibold'}>
        {driver.tla}
      </span>
      <span className="text-ink-3">{t('undercut.vs')}</span>
      {capsule(
        <span aria-hidden className="h-4 w-1 shrink-0 rounded-sm" style={{ background: rival.color }} />,
        rivalSelect,
      )}
      <span className="text-ink-3">{t('undercut.onto')}</span>
      {capsule(<TyreBadge compound={next} size={14} />, compoundSelect)}
      {tv ? null : <TyreBadge compound={next} size={16} />}
      <span className="ml-auto text-ink-3 tabular">
        {gap !== undefined
          ? t(rivalAhead ? 'undercut.gapBehind' : 'undercut.gapAhead', {
              s: (Math.abs(gap) / 1000).toFixed(1),
            })
          : '–'}
      </span>
    </div>
  );

  const table = (
    <table className="w-full tabular">
      <thead className="text-[0.625rem] tracking-wide text-ink-3 uppercase">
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
  );

  const uncertainty = (
    <div
      className={tv ? 'text-[0.6875rem] text-ink-3' : 'rounded-md border border-line p-2 text-xs'}
      data-testid="strategy-uncertainty"
    >
      <p>{t('uncertainty.explanation')}</p>
      <p className="mt-1 text-ink-3">
        {t('uncertainty.pit', {
          source: t(`wheel.source.${pitLoss.source}`),
          s: (pitSpreadMs / 1000).toFixed(1),
        })}
      </p>
      <label className="mt-2 flex items-center gap-2">
        {t('uncertainty.scale')}
        <select
          value={sensitivity}
          onChange={(e) => setSensitivity(Number(e.target.value))}
          className="rounded bg-surface-2 p-1"
        >
          {[0.5, 1, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </label>
      <p className="mt-1 text-ink-3">{t('uncertainty.sources')}</p>
    </div>
  );

  const threatLine =
    threat && behind ? (
      <p className={tv ? 'text-[0.8125rem]' : 'text-xs'}>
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
    ) : null;

  const windowLine = pitWindow ? (
    <PitWindowLine window={pitWindow} lapOf={lapOf} compound={next} stopped={driver.tyre.stints >= 2} />
  ) : null;

  const inputs = (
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
            <span className="w-16 text-[0.625rem] text-ink-3">
              {unit} · {t(`undercut.source.${model.source(f)}`)}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1 text-[0.6875rem] text-ink-3">
        {t('undercut.model', { loss: (pitLoss.ms / 1000).toFixed(1) })}
      </p>
      {practice.data ? (
        <p className="mt-1 text-[0.6875rem] text-ink-3" data-testid="practice-source">
          {practice.data.sessions.length
            ? t('undercut.practiceFrom', { sessions: practice.data.sessions.map((s) => s.name).join(', ') })
            : t('undercut.practiceNone')}
          {practice.data.missing.length ? (
            <button
              type="button"
              disabled={loadingPractice}
              onClick={() => {
                setLoadingPractice(true);
                // The download runs on the server; the long runs are polled until it is done.
                for (const s of practice.data!.missing) void prepareReplay(s.id).catch(() => {});
                setTimeout(() => setLoadingPractice(false), 120_000);
              }}
              className="ml-1 underline underline-offset-2 disabled:no-underline disabled:opacity-60"
            >
              {loadingPractice
                ? t('undercut.practiceLoading')
                : t('undercut.practiceLoad', {
                    sessions: practice.data.missing.map((s) => s.name).join(', '),
                  })}
            </button>
          ) : null}
        </p>
      ) : null}
    </details>
  );

  return (
    <div
      className={`flex flex-col text-[0.8125rem] ${tv ? 'gap-2.5 px-4 pb-3' : 'gap-2 p-2'}`}
      data-testid="undercut"
    >
      {controls}
      {tv ? (
        <>
          {threatLine}
          {table}
          {windowLine}
          {inputs}
          {uncertainty}
        </>
      ) : (
        <>
          {table}
          {uncertainty}
          {threatLine}
          {windowLine}
          {inputs}
        </>
      )}
    </div>
  );
}

/**
 * The best lap for the next stop. A car that has already stopped once has met the two-compound
 * rule, so when running to the end is faster than any stop, that is what it says.
 */
function PitWindowLine({
  window: w,
  lapOf,
  compound,
  stopped,
}: {
  window: PitWindow;
  lapOf: (after: number) => number;
  compound: string;
  stopped: boolean;
}) {
  const { t } = useTranslation();
  const best = w.totalsMs[w.bestAfter]!;
  const s = (ms: number) => (ms / 1000).toFixed(1);
  if (stopped && w.noStopMs <= best) {
    return (
      <p className="rounded-md border border-line px-2 py-1.5 text-xs" data-testid="pit-window">
        <span className="font-semibold">{t('undercut.windowNone')}</span>{' '}
        <span className="text-ink-3 tabular">
          {t('undercut.windowNoneBy', { s: s(best - w.noStopMs), lap: lapOf(w.bestAfter) })}
        </span>
      </p>
    );
  }
  return (
    <div className="rounded-md border border-line px-2 py-1.5 text-xs" data-testid="pit-window">
      <div>
        <span className="text-ink-3">
          {t('undercut.window', { compound: t(`tyre.${compound.toLowerCase()}`) })}
        </span>{' '}
        <span className="font-semibold tabular">
          {w.fromAfter === w.toAfter
            ? t('undercut.windowLap', { lap: lapOf(w.bestAfter) })
            : t('undercut.windowRange', {
                from: lapOf(w.fromAfter),
                to: lapOf(w.toAfter),
                best: lapOf(w.bestAfter),
              })}
        </span>
      </div>
      <div className="mt-0.5 text-ink-3 tabular">
        {w.bestAfter > 0
          ? t('undercut.windowNow', { s: s(w.totalsMs[0]! - best) })
          : t('undercut.windowNowBest')}
        {stopped ? ` · ${t('undercut.windowNoStop', { s: `+${s(w.noStopMs - best)}` })}` : ''}
      </div>
    </div>
  );
}

function Verdict({ ex, invert, label }: { ex?: Exchange | ExchangeRange; invert?: boolean; label?: string }) {
  const { t } = useTranslation();
  if (!ex) return <span className="text-ink-3">–</span>;
  // From the chosen driver's point of view when they are the defender.
  const margin = invert ? -ex.marginMs : ex.marginMs;
  const range = 'lowMs' in ex ? (invert ? [-ex.highMs, -ex.lowMs] : [ex.lowMs, ex.highMs]) : undefined;
  const uncertain = range && range[0]! <= 0 && range[1]! >= 0;
  const verdict = uncertain ? 'close' : margin > 500 ? 'yes' : margin < -500 ? 'no' : 'close';
  const icon = verdict === 'yes' ? '✓' : verdict === 'close' ? '≈' : '✗';
  const cls = verdict === 'yes' ? 'text-t-green' : verdict === 'close' ? 'text-s-warning' : 'text-ink-3';
  return (
    <span className={`font-semibold ${cls}`} title={t(`undercut.verdict.${verdict}`)}>
      {label ?? `${icon} ${margin > 0 ? '+' : ''}${(margin / 1000).toFixed(1)} s`}
      {range ? (
        <span className="block text-[0.625rem] font-normal" title={t('uncertainty.explanation')}>
          {(range[0]! / 1000).toFixed(1)} … {(range[1]! / 1000).toFixed(1)} s
          {uncertain ? <span className="block">{t('uncertainty.close')}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
