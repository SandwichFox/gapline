import { useTranslation } from 'react-i18next';
import type { TowerView } from '../../lib/ui/settings';

/**
 * Tabs above the tower; they stay at the left edge when the tower scrolls sideways. In the panel's
 * header (`inHead`) they are underlined tabs beside its title.
 */
export function ViewTabs({
  views,
  view,
  onChange,
  inHead = false,
}: {
  views: TowerView[];
  view: TowerView;
  onChange: (view: TowerView) => void;
  inHead?: boolean;
}) {
  const { t } = useTranslation();
  // The wrapper stays in view when the tower scrolls sideways (`seg` is positioned relative).
  return (
    <div className={inHead ? 'tower-views-head flex self-stretch' : 'sticky left-0 w-fit px-2 pt-2 pb-1'}>
      <div
        role="tablist"
        aria-label={t('tower.views')}
        className={inHead ? 'head-tabs flex gap-4' : 'seg flex w-fit gap-0.5 rounded-md p-1'}
      >
        {views.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={v === view}
            data-testid={`tower-view-${v}`}
            onClick={() => onChange(v)}
            className={
              inHead
                ? `relative text-[0.8125rem] font-semibold whitespace-nowrap ${v === view ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'}`
                : `rounded px-2.5 py-1 text-[0.6875rem] font-semibold tracking-wide uppercase ${
                    v === view ? 'bg-ink-1 text-page' : 'text-ink-3 hover:bg-surface-2 hover:text-ink-1'
                  }`
            }
          >
            {t(`tower.view.${v}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
