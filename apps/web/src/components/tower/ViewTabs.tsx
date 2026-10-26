import { useTranslation } from 'react-i18next';
import type { TowerView } from '../../lib/settings';

/** Tabs above the tower; they stay at the left edge when the tower scrolls sideways. */
export function ViewTabs({
  views,
  view,
  onChange,
}: {
  views: TowerView[];
  view: TowerView;
  onChange: (view: TowerView) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="tablist"
      aria-label={t('tower.views')}
      className="sticky left-0 flex w-fit gap-0.5 px-2 pt-1.5 pb-1"
    >
      {views.map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={v === view}
          data-testid={`tower-view-${v}`}
          onClick={() => onChange(v)}
          className={`rounded px-2 py-0.5 text-[0.6875rem] font-semibold tracking-wide uppercase ${
            v === view ? 'bg-ink-1 text-page' : 'text-ink-3 hover:bg-surface-2 hover:text-ink-1'
          }`}
        >
          {t(`tower.view.${v}`)}
        </button>
      ))}
    </div>
  );
}
