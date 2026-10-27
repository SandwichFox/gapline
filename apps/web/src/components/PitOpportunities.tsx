// Who gains from a stop under a safety car or VSC: for every car, where it would rejoin after a
// stop now compared with a stop under green flags. Under green flags it shows the same as a
// what-if for a VSC or a safety car.

import { stopCosts, type PitLossMode } from '@f1dash/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStrategy } from '../lib/strategy';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Chip, Empty, markScrolled } from './Panel';
import { TyreBadge } from './TyreBadge';

const s = (ms: number) => (ms / 1000).toFixed(1);
const NEUTRAL = new Set(['4', '6', '7']);

export function PitOpportunities() {
  const { t } = useTranslation();
  const state = useSession((st) => st.state);
  const { rows, cars, lapMs, greenPitLoss, pitLossFor, penaltyMs } = useStrategy();
  const select = useUi((u) => u.select);
  const status = state.topics.TrackStatus?.Status;
  const neutral = NEUTRAL.has(status ?? '');
  const live: PitLossMode = status === '4' ? 'sc' : 'vsc';
  const [whatIf, setWhatIf] = useState<PitLossMode>('vsc');
  const mode = neutral ? live : whatIf;
  const now = pitLossFor(mode);

  // Start of the current SC/VSC period, to mark cars that already stopped during it.
  const since = useMemo(() => {
    if (!neutral) return undefined;
    const log = state.derived.trackStatusLog;
    let i = log.length - 1;
    while (i > 0 && NEUTRAL.has(log[i - 1]!.status)) i--;
    return log[i]?.t;
  }, [neutral, state.derived.trackStatusLog]);

  const costs = useMemo(
    () => stopCosts({ cars, lapMs, nowLossMs: now.ms, greenLossMs: greenPitLoss.ms, extraMs: penaltyMs }),
    [cars, lapMs, now.ms, greenPitLoss.ms, penaltyMs],
  );

  if (cars.length < 2) return <Empty>{t('wheel.waiting')}</Empty>;
  const byNum = new Map(rows.map((r) => [r.num, r]));

  return (
    <div className="flex h-full flex-col text-[0.8125rem]" data-testid="stop-board">
      <div
        className={`flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5 text-xs ${neutral ? 'bg-s-serious/15' : ''}`}
      >
        {neutral ? (
          <span className="rounded bg-s-serious px-1.5 py-0.5 font-bold text-white uppercase">
            {t(`stops.live.${mode}`)}
          </span>
        ) : (
          <>
            <span className="text-ink-3">{t('stops.whatIf')}</span>
            {(['vsc', 'sc'] as const).map((m) => (
              <Chip key={m} active={whatIf === m} onClick={() => setWhatIf(m)}>
                {t(`wheel.mode.${m}`)}
              </Chip>
            ))}
          </>
        )}
        <span className="ml-auto text-ink-3 tabular">
          {t('stops.losses', {
            now: s(now.ms),
            green: s(greenPitLoss.ms),
            saving: s(greenPitLoss.ms - now.ms),
          })}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto" onScroll={markScrolled}>
        <table className="w-full tabular">
          <thead className="panel-sticky sticky top-0 bg-surface-1 text-[0.625rem] tracking-wide text-ink-3 uppercase">
            <tr>
              <th className="py-1 pl-2 text-left font-semibold">{t('stops.car')}</th>
              <th className="text-left font-semibold">{t('stops.tyre')}</th>
              <th className="text-right font-semibold">
                {t('stops.now', { mode: t(`wheel.mode.${mode}`) })}
              </th>
              <th className="text-right font-semibold">{t('stops.green')}</th>
              <th className="pr-2 text-right font-semibold">{t('stops.gain')}</th>
            </tr>
          </thead>
          <tbody>
            {costs.map((c) => {
              const r = byNum.get(c.num);
              const stops = state.derived.pitStops[c.num] ?? [];
              const stoppedNow = since !== undefined && stops.some((p) => p.inT >= since);
              const pen = penaltyMs(c.num);
              return (
                <tr
                  key={c.num}
                  onClick={() => select(c.num)}
                  className={`cursor-pointer border-t border-line/50 hover:bg-surface-2 ${c.placesSaved > 0 && !stoppedNow ? '' : 'text-ink-3'}`}
                  data-testid="stop-row"
                >
                  <td className="py-1 pl-2">
                    <span className="inline-block w-7 text-ink-3">P{c.position}</span>
                    <span className="font-semibold" style={{ color: r?.color }}>
                      {r?.tla ?? c.num}
                    </span>
                    {pen ? (
                      <span className="ml-1 text-[0.6875rem] font-bold text-s-warning">+{pen / 1000}</span>
                    ) : null}
                    {stoppedNow ? <span className="ml-1 text-[0.6875rem]">{t('stops.stopped')}</span> : null}
                  </td>
                  <td>
                    <span className="inline-flex items-center gap-1">
                      <TyreBadge compound={r?.tyre.compound} size={14} />
                      {r?.tyre.age ?? '–'}
                    </span>
                  </td>
                  <td className="text-right font-semibold">P{c.nowPosition}</td>
                  <td className="text-right">P{c.greenPosition}</td>
                  <td className={`pr-2 text-right font-semibold ${c.placesSaved > 0 ? 'text-t-green' : ''}`}>
                    {c.placesSaved > 0 ? `+${c.placesSaved}` : '±0'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-2 py-1 text-[0.6875rem] text-ink-3">{t('stops.note')}</p>
    </div>
  );
}
