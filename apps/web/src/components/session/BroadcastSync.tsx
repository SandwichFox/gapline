// Calibrates the live data delay to a TV or stream: the user acts at a moment they see on screen,
// and the delay becomes the time between that moment in the data and now at the live edge.

import { parseClock, parseUtc, selectDriverRows } from '@gapline/core';
import { Minus, Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../lib/ui/settings';
import { playbackNow, useSession } from '../../lib/session/store';
import { TowerScan } from './TowerScan';

/** Current time at the live edge on F1's clock. */
function liveEdge(): number {
  const { clock } = useSession.getState();
  return playbackNow(clock) + clock.delayMs;
}

/** F1 time at which the session clock showed `remainingMs`, if the clock was running. */
export function timeOfClock(clockUtc: number, remainingAtUtc: number, remainingMs: number): number {
  return clockUtc + (remainingAtUtc - remainingMs);
}

export function BroadcastSync({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const delayMs = useSession((s) => s.clock.delayMs);
  const { liveDelayMs, delayPresets, set } = useSettings();
  const [clockText, setClockText] = useState('');
  const [driver, setDriver] = useState('');
  const [presetName, setPresetName] = useState('');
  const [error, setError] = useState<string>();
  const rows = useMemo(() => selectDriverRows(state), [state]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const apply = (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0 || ms > 4 * 3600_000) {
      setError(t('sync.outOfRange'));
      return;
    }
    setError(undefined);
    set({ liveDelayMs: Math.round(ms / 100) * 100 });
  };

  const syncClock = () => {
    const remaining = parseClock(clockText.trim().length <= 5 ? `0:${clockText.trim()}` : clockText.trim());
    const c = state.topics.ExtrapolatedClock;
    const at = parseUtc(c?.Utc);
    const was = parseClock(c?.Remaining);
    if (remaining === undefined || at === undefined || was === undefined) {
      setError(t('sync.noClock'));
      return;
    }
    apply(liveEdge() - timeOfClock(at, was, remaining));
  };

  const syncStart = () => {
    const started = state.derived.sessionStatusLog.find((s) => s.status === 'Started')?.t;
    if (started === undefined) {
      setError(t('sync.noStart'));
      return;
    }
    apply(liveEdge() - started);
  };

  const syncCrossing = () => {
    const edge = liveEdge();
    const crossings = (state.derived.laps[driver] ?? []).map((l) => l.t).filter((x) => x <= edge);
    const last = crossings[crossings.length - 1];
    if (last === undefined) {
      setError(t('sync.noCrossing'));
      return;
    }
    apply(edge - last);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[10vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={t('sync.title')}
        data-testid="broadcast-sync"
        className="w-full max-w-lg rounded-dialog border border-line bg-surface-1 p-4 text-sm shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center">
          <h2 className="font-semibold">{t('sync.title')}</h2>
          <button
            type="button"
            className="ml-auto text-ink-3 hover:text-ink-1"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>
        <p className="mb-3 text-ink-2">{t('sync.intro')}</p>

        <div className="mb-3 flex items-center gap-2 rounded-lg bg-surface-2 p-2">
          <span className="text-ink-3">{t('sync.current')}</span>
          <span className="text-lg font-semibold tabular" data-testid="sync-delay">
            {(liveDelayMs / 1000).toFixed(1)} s
          </span>
          {Math.abs(delayMs - liveDelayMs) > 100 ? (
            <span className="text-xs text-ink-3">({t('sync.applying')})</span>
          ) : null}
          <div className="ml-auto flex gap-1">
            {[-1000, -500, 500, 1000].map((d) => (
              <button
                key={d}
                type="button"
                aria-label={t('sync.adjust', { s: `${d > 0 ? '+' : '−'}${Math.abs(d) / 1000}` })}
                title={t('sync.adjust', { s: `${d > 0 ? '+' : '−'}${Math.abs(d) / 1000}` })}
                onClick={() => apply(Math.max(0, liveDelayMs + d))}
                className="inline-flex items-center rounded bg-surface-3 px-1.5 py-1 text-xs tabular hover:bg-ink-1 hover:text-page"
              >
                {d < 0 ? <Minus size={11} /> : <Plus size={11} />}
                {Math.abs(d) / 1000}
              </button>
            ))}
            <button
              type="button"
              onClick={() => apply(0)}
              className="rounded bg-surface-3 px-2 py-1 text-xs hover:bg-ink-1 hover:text-page"
            >
              {t('sync.reset')}
            </button>
          </div>
        </div>

        <TowerScan onApply={apply} />

        <ol className="flex flex-col gap-3">
          <li>
            <div className="mb-1 font-medium">{t('sync.byClock')}</div>
            <div className="flex gap-2">
              <input
                value={clockText}
                onChange={(e) => setClockText(e.target.value)}
                placeholder="1:23:45"
                aria-label={t('sync.clockOnTv')}
                className="w-28 rounded border border-line bg-surface-2 px-2 py-1 tabular"
              />
              <button type="button" onClick={syncClock} className="rounded bg-ink-1 px-3 py-1 text-page">
                {t('sync.now')}
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-3">{t('sync.byClockHelp')}</p>
          </li>
          <li>
            <div className="mb-1 font-medium">{t('sync.byStart')}</div>
            <button type="button" onClick={syncStart} className="rounded bg-ink-1 px-3 py-1 text-page">
              {t('sync.lightsOut')}
            </button>
          </li>
          <li>
            <div className="mb-1 font-medium">{t('sync.byLine')}</div>
            <div className="flex gap-2">
              <select
                value={driver}
                onChange={(e) => setDriver(e.target.value)}
                aria-label={t('wheel.driver')}
                className="rounded border border-line bg-surface-2 px-2 py-1"
              >
                <option value="">{t('telemetry.pick')}</option>
                {rows.map((r) => (
                  <option key={r.num} value={r.num}>
                    {r.tla}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!driver}
                onClick={syncCrossing}
                className="rounded bg-ink-1 px-3 py-1 text-page disabled:opacity-40"
              >
                {t('sync.crossesNow')}
              </button>
            </div>
          </li>
        </ol>
        {error ? <p className="mt-2 text-s-critical">{error}</p> : null}

        <div className="mt-4 border-t border-line pt-3">
          <div className="mb-1 font-medium">{t('sync.presets')}</div>
          <ul className="mb-2 flex flex-wrap gap-1">
            {delayPresets.map((p) => (
              <li key={p.name} className="inline-flex items-center gap-1 rounded bg-surface-2 pl-2 text-xs">
                <button type="button" onClick={() => apply(p.delayMs)} className="py-1">
                  {p.name} · {(p.delayMs / 1000).toFixed(1)} s
                </button>
                <button
                  type="button"
                  aria-label={t('sync.removePreset', { name: p.name })}
                  onClick={() => set({ delayPresets: delayPresets.filter((x) => x.name !== p.name) })}
                  className="px-1 text-ink-3 hover:text-ink-1"
                >
                  <Trash2 size={11} />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder={t('sync.presetName')}
              className="flex-1 rounded border border-line bg-surface-2 px-2 py-1"
            />
            <button
              type="button"
              disabled={!presetName.trim()}
              onClick={() => {
                set({
                  delayPresets: [
                    ...delayPresets.filter((p) => p.name !== presetName.trim()),
                    { name: presetName.trim(), delayMs: liveDelayMs },
                  ],
                });
                setPresetName('');
              }}
              className="inline-flex items-center gap-1 rounded bg-surface-3 px-2 py-1 disabled:opacity-40"
            >
              <Save size={13} /> {t('sync.savePreset')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
