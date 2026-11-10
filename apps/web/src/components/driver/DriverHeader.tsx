import type { DriverRow } from '@gapline/core';
import { Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../lib/ui/settings';

/** Headshot, name, team and the favourite star; `children` adds controls on the right. */
export function DriverHeader({ row, children }: { row: DriverRow; children?: ReactNode }) {
  const { t } = useTranslation();
  const { favorites, toggleFavorite } = useSettings();
  const fav = favorites.includes(row.tla);
  return (
    <header
      className="flex items-center gap-3 border-b border-line p-3"
      style={{ borderTop: `4px solid ${row.color}` }}
    >
      {row.headshot ? (
        <img src={row.headshot} alt="" className="size-12 rounded-full bg-surface-2 object-cover" />
      ) : null}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold">{row.tla}</span>
          <span className="text-sm text-ink-3">#{row.num}</span>
        </div>
        <div className="truncate text-sm text-ink-2">
          {row.name} · {row.team}
        </div>
      </div>
      <button
        type="button"
        onClick={() => toggleFavorite(row.tla)}
        aria-label={fav ? t('tower.unfavorite') : t('tower.favorite')}
        className={`ml-auto ${fav ? 'text-s-warning' : 'text-ink-3 hover:text-ink-1'}`}
      >
        <Star size={18} fill={fav ? 'currentColor' : 'none'} />
      </button>
      {children}
    </header>
  );
}
