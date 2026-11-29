// Calibrates the live data delay to a TV or stream. Scan the TV finds it by itself from the
// broadcast's timing tower; by hand, the user acts at a moment they see on screen, and the delay
// becomes the time between that moment in the data and now at the live edge.

import { parseClock, parseUtc, selectDriverRows } from '@gapline/core';
import { Bookmark, Hand, Minus, Plus, ScanLine, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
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

type Tab = 'scan' | 'manual' | 'saved';

const PRIMARY =
  'shrink-0 rounded-full bg-ink-1 px-4 py-2 text-sm font-semibold text-page disabled:opacity-40';
const FIELD = 'rounded-lg border border-line bg-surface-1 px-2.5 py-2 text-sm';

/** One way of syncing by hand: what to watch for on TV, and the button to press when it happens. */
function Moment({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  return (
    <li className="rounded-xl border border-line bg-surface-2 p-3">
      <div className="font-semibold">{title}</div>
      <p className="mb-2 text-xs text-ink-3">{help}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}

export function BroadcastSync({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const live = useSession((s) => s.mode === 'live');
  const kind = useSession((s) => s.session?.kind);
  const delayMs = useSession((s) => s.clock.delayMs);
  const { liveDelayMs, delayPresets, set } = useSettings();
  const [tab, setTab] = useState<Tab>(live ? 'scan' : 'manual');
  const [clockText, setClockText] = useState('');
  const [driver, setDriver] = useState('');
  const [presetName, setPresetName] = useState('');
  const [error, setError] = useState<string>();
  const rows = useMemo(() => selectDriverRows(state), [state]);
  // Races show the lap count on TV; the timed sessions show their clock.
  const racing = kind === 'race' || kind === 'sprint';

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

  /** The lap counter on TV moves on when the leader starts a lap. */
  const syncLap = () => {
    const edge = liveEdge();
    const last = state.derived.lapStarts.filter((s) => s.t <= edge).at(-1);
    if (last === undefined) {
      setError(t('sync.noLap'));
      return;
    }
    apply(edge - last.t);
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

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'scan', label: t('sync.tabScan'), icon: <ScanLine size={14} /> },
    { id: 'manual', label: t('sync.tabManual'), icon: <Hand size={14} /> },
    { id: 'saved', label: t('sync.tabSaved'), icon: <Bookmark size={14} /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-start sm:p-4 sm:pt-[8vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={t('sync.title')}
        data-testid="broadcast-sync"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-line bg-surface-1 text-sm shadow-2xl sm:max-h-[84vh] sm:rounded-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start gap-3 px-4 pt-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{t('sync.title')}</h2>
            <p className="text-xs text-ink-3">{t('sync.intro')}</p>
          </div>
          <button
            type="button"
            className="ml-auto grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 hover:text-ink-1"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X size={16} />
          </button>
        </header>

        <section className="mx-4 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-surface-2 px-3 py-2.5">
          <div className="min-w-0">
            <div className="text-xs text-ink-3">
              {t('sync.current')}
              {Math.abs(delayMs - liveDelayMs) > 100 ? ` · ${t('sync.applying')}` : ''}
            </div>
            <div className="font-display text-3xl leading-tight font-bold tabular" data-testid="sync-delay">
              {(liveDelayMs / 1000).toFixed(1)} s
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {[-1000, -500, 500, 1000].map((d) => (
              <button
                key={d}
                type="button"
                aria-label={t('sync.adjust', { s: `${d > 0 ? '+' : '−'}${Math.abs(d) / 1000}` })}
                title={t('sync.adjust', { s: `${d > 0 ? '+' : '−'}${Math.abs(d) / 1000}` })}
                onClick={() => apply(Math.max(0, liveDelayMs + d))}
                className="inline-flex h-8 items-center gap-0.5 rounded-full bg-surface-3 px-2.5 text-xs tabular hover:bg-ink-1 hover:text-page"
              >
                {d < 0 ? <Minus size={11} /> : <Plus size={11} />}
                {Math.abs(d) / 1000}
              </button>
            ))}
            <button
              type="button"
              onClick={() => apply(0)}
              className="h-8 rounded-full px-2.5 text-xs text-ink-3 hover:text-ink-1"
            >
              {t('sync.reset')}
            </button>
          </div>
        </section>

        <div
          role="tablist"
          aria-label={t('sync.title')}
          className="mx-4 mt-3 flex rounded-full bg-surface-2 p-1"
        >
          {tabs.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={tab === x.id}
              data-testid={`sync-tab-${x.id}`}
              onClick={() => {
                setTab(x.id);
                setError(undefined);
              }}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                tab === x.id ? 'bg-surface-1 text-ink-1 shadow-sm' : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              {x.icon}
              {x.label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {/* The scan stays mounted while another tab is open, so it keeps running. */}
          <div role="tabpanel" hidden={tab !== 'scan'}>
            {live ? (
              <TowerScan onApply={apply} />
            ) : (
              <p className="rounded-xl bg-surface-2 p-3 text-xs text-ink-2">{t('sync.scanNotLive')}</p>
            )}
          </div>

          {tab === 'manual' ? (
            <ul role="tabpanel" className="flex flex-col gap-2">
              {racing ? (
                <>
                  <Moment title={t('sync.byLap')} help={t('sync.byLapHelp')}>
                    <button type="button" onClick={syncLap} className={PRIMARY}>
                      {t('sync.lapNow')}
                    </button>
                  </Moment>
                  <Moment title={t('sync.byStart')} help={t('sync.byStartHelp')}>
                    <button type="button" onClick={syncStart} className={PRIMARY}>
                      {t('sync.lightsOut')}
                    </button>
                  </Moment>
                </>
              ) : (
                <Moment title={t('sync.byClock')} help={t('sync.byClockHelp')}>
                  <input
                    value={clockText}
                    onChange={(e) => setClockText(e.target.value)}
                    placeholder="1:23:45"
                    aria-label={t('sync.clockOnTv')}
                    inputMode="numeric"
                    className={`${FIELD} w-28 tabular`}
                  />
                  <button type="button" onClick={syncClock} className={PRIMARY}>
                    {t('sync.now')}
                  </button>
                </Moment>
              )}
              <Moment title={t('sync.byLine')} help={t('sync.byLineHelp')}>
                <select
                  value={driver}
                  onChange={(e) => setDriver(e.target.value)}
                  aria-label={t('wheel.driver')}
                  className={FIELD}
                >
                  <option value="">{t('telemetry.pick')}</option>
                  {rows.map((r) => (
                    <option key={r.num} value={r.num}>
                      {r.tla}
                    </option>
                  ))}
                </select>
                <button type="button" disabled={!driver} onClick={syncCrossing} className={PRIMARY}>
                  {t('sync.crossesNow')}
                </button>
              </Moment>
            </ul>
          ) : null}

          {tab === 'saved' ? (
            <div role="tabpanel" className="flex flex-col gap-3">
              {delayPresets.length ? (
                <ul className="flex flex-col gap-1.5">
                  {delayPresets.map((p) => (
                    <li
                      key={p.name}
                      className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 py-1.5 pr-1.5 pl-3"
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                      <span className="text-ink-3 tabular">{(p.delayMs / 1000).toFixed(1)} s</span>
                      <button
                        type="button"
                        onClick={() => apply(p.delayMs)}
                        className="rounded-full bg-ink-1 px-3 py-1 text-xs font-semibold text-page"
                      >
                        {t('sync.usePreset')}
                      </button>
                      <button
                        type="button"
                        aria-label={t('sync.removePreset', { name: p.name })}
                        onClick={() => set({ delayPresets: delayPresets.filter((x) => x.name !== p.name) })}
                        className="grid size-7 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink-1"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-ink-3">{t('sync.presetsEmpty')}</p>
              )}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = presetName.trim();
                  if (!name) return;
                  set({
                    delayPresets: [
                      ...delayPresets.filter((p) => p.name !== name),
                      { name, delayMs: liveDelayMs },
                    ],
                  });
                  setPresetName('');
                }}
              >
                <input
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder={t('sync.presetName')}
                  aria-label={t('sync.presetName')}
                  className={`${FIELD} min-w-0 flex-1`}
                />
                <button type="submit" disabled={!presetName.trim()} className={PRIMARY}>
                  {t('sync.savePreset', { s: (liveDelayMs / 1000).toFixed(1) })}
                </button>
              </form>
            </div>
          ) : null}

          {error ? <p className="mt-2 text-s-critical">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}
