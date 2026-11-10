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

export function ContinueWatching() {
  const { t } = useTranslation();
  const entries = useReplayProgress((s) => s.entries);
  const unfinished = Object.entries(entries)
    .filter(([, p]) => !p.complete && p.t > p.start + 5000)
    .sort((a, b) => b[1].updated - a[1].updated)
    .slice(0, 4);
  if (!unfinished.length) return null;
  return (
    <section className="rounded-panel border border-line p-4" data-testid="continue-watching">
      <h2 className="mb-2 font-semibold">{t('spoiler.continue')}</h2>
      <ul className="flex flex-wrap gap-3">
        {unfinished.map(([id, p]) => (
          <li key={id}>
            <Link className="text-sm underline" to={`/replays/${encodeURIComponent(id)}`}>
              {p.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
