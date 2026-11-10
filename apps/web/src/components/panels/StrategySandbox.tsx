import {
  DEFAULT_FRESH_GAIN,
  fitDegradation,
  observedFreshGain,
  referencePace,
  simulateRacePlan,
  type CompoundModel,
  type PlannedStop,
  type RacePlanInput,
  type RacePlanResult,
} from '@gapline/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStrategy } from '../../lib/session/strategy';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { LineChart } from '../charts/LineChart';
import { Empty } from '../ui/Panel';

const COMPOUNDS = ['SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE', 'WET'];
const COLORS = ['var(--ink-3)', 'var(--t-green)', 'var(--accent)'];

export function StrategySandbox() {
  const session = useSession((s) => s.session);
  const { driver } = useStrategy();
  return <Sandbox key={`${session?.id}-${driver?.num}`} />;
}

function Sandbox() {
  const { t } = useTranslation();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const state = useSession((s) => s.state);
  const session = useSession((s) => s.session);
  const { driver, greenPitLoss, penaltyMs } = useStrategy();
  const [scenario, setScenario] = useState<RacePlanInput>();
  const [plans, setPlans] = useState<PlannedStop[][]>([]);
  const [source, setSource] = useState('');
  const [anchorTime, setAnchorTime] = useState(0);
  const total = state.topics.LapCount?.TotalLaps;
  const start = Math.max(1, state.topics.LapCount?.CurrentLap ?? (driver ? driver.laps + 1 : 1));
  const canStart =
    driver && total && start <= total && (session?.kind === 'race' || session?.kind === 'sprint');
  const capture = () => {
    if (!canStart) return;
    const laps = state.derived.laps[driver.num] ?? [];
    const measuredPace = referencePace(laps);
    const measuredDeg = fitDegradation(laps);
    const compounds = Object.fromEntries(
      COMPOUNDS.map((c) => [
        c,
        {
          gainMs: observedFreshGain(state.derived.laps, c) ?? DEFAULT_FRESH_GAIN[c] ?? 1000,
          degMs: c === 'SOFT' ? 100 : c === 'HARD' ? 40 : 60,
          warmupMs: 300,
        },
      ]),
    );
    const next = driver.tyre.compound === 'HARD' ? 'MEDIUM' : 'HARD';
    const remaining = total - start + 1;
    const stop = (lap: number, compound: string): PlannedStop => ({
      lap,
      compound,
      pitLossMs: greenPitLoss.ms,
    });
    setScenario({
      startLap: start,
      totalLaps: total,
      paceMs: measuredPace ?? 90_000,
      degMs: measuredDeg?.slopeMs ?? 50,
      currentCompound: driver.tyre.compound ?? 'UNKNOWN',
      compounds,
      stops: [],
      penaltyMs: penaltyMs(driver.num),
      usedCompounds: [...new Set(laps.flatMap((l) => (l.compound ? [l.compound] : [])))],
      requireTwoCompounds: session?.kind === 'race',
    });
    setPlans([
      [],
      [stop(start + Math.floor(remaining / 2), next)],
      remaining >= 2
        ? [
            stop(start + Math.floor(remaining / 3), 'MEDIUM'),
            stop(Math.min(total, start + Math.floor((2 * remaining) / 3)), 'HARD'),
          ]
        : [],
    ]);
    setSource(
      t('sandbox.sources', {
        pace: t(`undercut.source.${measuredPace === undefined ? 'default' : 'measured'}`),
        deg: t(`undercut.source.${measuredDeg ? 'measured' : 'default'}`),
        pit: t(`wheel.source.${greenPitLoss.source}`),
      }),
    );
    setAnchorTime(state.t);
  };
  if (spoilerFree && scenario && state.t < anchorTime)
    return (
      <div className="p-3 text-sm">
        <p>{t('sandbox.futureAnchor')}</p>
        <button type="button" className="mt-2 underline" onClick={() => setScenario(undefined)}>
          {t('sandbox.reset')}
        </button>
      </div>
    );
  if (!driver) return <Empty>{t('undercut.waiting')}</Empty>;
  const results: (RacePlanResult | undefined)[] = scenario
    ? plans.map((stops, i) => {
        if (i === 2 && stops.length !== 2) return undefined;
        try {
          return simulateRacePlan({ ...scenario, stops });
        } catch {
          return undefined;
        }
      })
    : [];
  const base = results[0];
  const best = Math.min(...results.filter((r) => r?.compoundRuleMet).map((r) => r!.totalMs));
  const names = [t('sandbox.stay'), t('sandbox.one'), t('sandbox.two')];
  const editStop = (plan: number, index: number, patch: Partial<PlannedStop>) =>
    setPlans((old) =>
      old.map((stops, i) =>
        i === plan ? stops.map((s, j) => (j === index ? { ...s, ...patch } : s)) : stops,
      ),
    );
  const editCompound = (compound: string, field: keyof CompoundModel, value: number) =>
    setScenario((old) =>
      old
        ? {
            ...old,
            compounds: { ...old.compounds, [compound]: { ...old.compounds[compound]!, [field]: value } },
          }
        : old,
    );
  return (
    <div className="flex flex-col gap-3 p-3 text-sm" data-testid="strategy-sandbox">
      <div className="flex flex-wrap items-center gap-2">
        <strong>{driver.tla}</strong>
        <button
          type="button"
          disabled={!canStart}
          onClick={capture}
          className="rounded bg-ink-1 px-3 py-1 text-page disabled:opacity-40"
        >
          {t(scenario ? 'sandbox.reset' : 'sandbox.start')}
        </button>
        {scenario ? (
          <span className="text-xs text-ink-3">{t('sandbox.anchor', { lap: scenario.startLap })}</span>
        ) : null}
      </div>
      <p className="text-xs text-ink-3">{t('sandbox.hint')}</p>
      {!canStart && !scenario ? <p>{t('sandbox.unavailable')}</p> : null}
      {scenario ? (
        <>
          {state.t < anchorTime ? (
            <p className="text-xs text-s-warning">{t('sandbox.futureAnchor')}</p>
          ) : null}
          <p className="text-xs text-ink-3">{source}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <NumberField
              label={t('sandbox.pace')}
              value={scenario.paceMs / 1000}
              min={1}
              max={600}
              step={0.1}
              onChange={(n) => setScenario({ ...scenario, paceMs: n * 1000 })}
            />
            <NumberField
              label={t('sandbox.deg')}
              value={scenario.degMs / 1000}
              min={-1}
              max={5}
              step={0.01}
              onChange={(n) => setScenario({ ...scenario, degMs: n * 1000 })}
            />
            <NumberField
              label={t('sandbox.finishLap')}
              value={scenario.totalLaps}
              min={scenario.startLap}
              max={200}
              onChange={(n) => setScenario({ ...scenario, totalLaps: n })}
            />
            <NumberField
              label={t('sandbox.penalty')}
              value={scenario.penaltyMs / 1000}
              min={0}
              max={120}
              onChange={(n) => setScenario({ ...scenario, penaltyMs: n * 1000 })}
            />
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {plans.map((stops, i) => (
              <section key={i} className="rounded-md border border-line p-2" data-testid={`plan-${i}`}>
                <h3 className="font-semibold" style={{ color: COLORS[i] }}>
                  {names[i]}
                </h3>
                {stops.map((stop, j) => (
                  <fieldset key={j} className="mt-2 grid grid-cols-2 gap-2">
                    <legend className="text-xs text-ink-3">{t('sandbox.stop', { n: j + 1 })}</legend>
                    <NumberField
                      label={t('sandbox.stopLap')}
                      value={stop.lap}
                      min={scenario.startLap}
                      max={scenario.totalLaps}
                      onChange={(lap) => editStop(i, j, { lap })}
                    />
                    <label className="text-xs">
                      {t('undercut.compound')}
                      <select
                        className="mt-1 block w-full rounded border border-line bg-surface-2 p-1"
                        value={stop.compound}
                        onChange={(e) => editStop(i, j, { compound: e.target.value })}
                      >
                        {COMPOUNDS.map((c) => (
                          <option key={c} value={c}>
                            {t(`tyre.${c.toLowerCase()}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <NumberField
                      label={t('sandbox.pitLoss')}
                      value={stop.pitLossMs / 1000}
                      min={0}
                      max={120}
                      step={0.1}
                      onChange={(n) => editStop(i, j, { pitLossMs: n * 1000 })}
                    />
                  </fieldset>
                ))}
                {results[i] ? (
                  <div className="mt-2 text-xs tabular">
                    <p>{t('sandbox.total', { s: (results[i]!.totalMs / 1000).toFixed(1) })}</p>
                    {base ? (
                      <p>
                        {t('sandbox.delta', { s: ((results[i]!.totalMs - base.totalMs) / 1000).toFixed(1) })}
                      </p>
                    ) : null}
                    {!results[i]!.compoundRuleMet ? (
                      <p className="mt-1 text-s-warning">{t('sandbox.rule')}</p>
                    ) : results[i]!.totalMs === best ? (
                      <p className="mt-1 font-semibold text-t-green">{t('sandbox.fastest')}</p>
                    ) : null}
                  </div>
                ) : (
                  <p role="status" className="mt-2 text-xs text-s-warning">
                    {t('sandbox.invalid')}
                  </p>
                )}
              </section>
            ))}
          </div>
          {base ? (
            <LineChart
              ariaLabel={t('sandbox.chart')}
              testId="strategy-plan-chart"
              xTitle={t('sandbox.lap')}
              yFormat={(v) => `${v.toFixed(1)} s`}
              series={results.flatMap((r, i) =>
                r
                  ? [
                      {
                        id: String(i),
                        label: names[i]!,
                        color: COLORS[i]!,
                        points: [
                          { x: scenario.startLap - 1, y: 0 },
                          ...r.laps.map((lap, j) => ({
                            x: lap.lap,
                            y: (lap.cumulativeMs - base.laps[j]!.cumulativeMs) / 1000,
                          })),
                        ],
                      },
                    ]
                  : [],
              )}
            />
          ) : null}
          <p className="text-xs text-ink-3">{t('sandbox.chart')}</p>
          <details className="rounded bg-surface-2 p-2">
            <summary className="cursor-pointer text-xs">{t('sandbox.compounds')}</summary>
            <p className="my-2 text-xs text-ink-3">{t('sandbox.compoundHint')}</p>
            {COMPOUNDS.map((c) => (
              <fieldset key={c} className="mb-2 grid grid-cols-3 gap-2">
                <legend className="text-xs font-semibold">{t(`tyre.${c.toLowerCase()}`)}</legend>
                {(['gainMs', 'degMs', 'warmupMs'] as const).map((field) => (
                  <NumberField
                    key={field}
                    label={t(`sandbox.${field}`)}
                    value={scenario.compounds[c]![field] / 1000}
                    min={field === 'warmupMs' ? 0 : -5}
                    max={10}
                    step={0.01}
                    onChange={(n) => editCompound(c, field, n * 1000)}
                  />
                ))}
              </fieldset>
            ))}
          </details>
        </>
      ) : null}
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="text-xs text-ink-2">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n) && n >= min && n <= max && (step !== 1 || Number.isInteger(n))) onChange(n);
        }}
        className="mt-1 block w-full rounded border border-line bg-surface-1 p-1 tabular"
      />
    </label>
  );
}
