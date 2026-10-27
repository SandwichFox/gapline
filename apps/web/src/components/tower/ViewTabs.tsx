import { useTranslation } from 'react-i18next';
import type { TowerView } from '../../lib/settings';
import { SegIndicator } from '../SegIndicator';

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
  // The wrapper stays in view when the tower scrolls sideways (`seg` is positioned relative).
  return (
    <div className="sticky left-0 w-fit px-2 pt-2 pb-1">
      <div role="tablist" aria-label={t('tower.views')} className="seg flex w-fit gap-0.5 rounded-md p-1">
        <SegIndicator />
        {views.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={v === view}
            data-testid={`tower-view-${v}`}
            onClick={() => onChange(v)}
            className={`rounded px-2.5 py-1 text-[0.6875rem] font-semibold tracking-wide uppercase ${
              v === view ? 'bg-ink-1 text-page' : 'text-ink-3 hover:bg-surface-2 hover:text-ink-1'
            }`}
          >
            {t(`tower.view.${v}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
