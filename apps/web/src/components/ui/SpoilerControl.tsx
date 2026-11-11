import { formatClock } from '@gapline/core';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useSettings } from '../../lib/ui/settings';
import { useReplayProgress } from '../../lib/session/replay-progress';

export function SpoilerControl() {
  const { t } = useTranslation();
  const enabled = useSettings((s) => s.spoilerFree);
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ink-2">
      <input
        type="checkbox"
        checked={enabled}
        data-testid="spoiler-toggle"
        onChange={(e) => useSettings.getState().set({ spoilerFree: e.target.checked })}
      />
      {t('spoiler.label')}
    </label>
  );
}

export function SpoilerNotice() {
  const { t } = useTranslation();
  return (
    <div className="rounded-panel border border-line bg-surface-2 p-4" data-testid="spoiler-notice">
      <p className="mb-3 text-sm text-ink-2">{t('spoiler.hidden')}</p>
      <SpoilerControl />
    </div>
  );
}

export function ContinueWatching({
  listClassName = 'sm:grid-cols-2 xl:grid-cols-4',
}: {
  /** The list's columns, narrower where it shares the row. */
  listClassName?: string;
} = {}) {
  const { t } = useTranslation();
  const entries = useReplayProgress((s) => s.entries);
  const unfinished = Object.entries(entries)
    .filter(([, p]) => !p.complete && p.t > p.start + 5000)
    .sort((a, b) => b[1].updated - a[1].updated)
    .slice(0, 4);
  if (!unfinished.length) return null;
  return (
    <section data-testid="continue-watching">
      <h2 className="section-title mb-5">{t('spoiler.continue')}</h2>
      <ul className={`grid gap-2 ${listClassName}`}>
        {unfinished.map(([id, p]) => {
          const pct = Math.round(((p.t - p.start) / (p.end - p.start)) * 100);
          const [meeting, session] = p.name.split(' – ');
          return (
            <li key={id}>
              <Link
                to={`/replays/${encodeURIComponent(id)}`}
                className="group relative flex items-center gap-3 overflow-hidden rounded-panel border border-line bg-surface-1 px-3 py-2.5 hover:border-ink-3"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-white">
                  <Play size={13} className="ml-px" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{meeting}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {session ? `${session} · ` : ''}
                    {t('spoiler.at', { time: formatClock(p.t - p.start) })}
                  </span>
                </span>
                <span className="text-xs font-semibold text-ink-2 tabular">{pct}%</span>
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-surface-3" aria-hidden>
                  <span className="block h-full bg-accent" style={{ width: `${pct}%` }} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
