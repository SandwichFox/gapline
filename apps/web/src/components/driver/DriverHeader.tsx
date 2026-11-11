import type { DriverRow } from '@gapline/core';
import { Star } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { liveDriverMedia, useSessionYear } from '../../lib/data/photos';
import { useSettings } from '../../lib/ui/settings';
import { Photo, SplitName, TeamLogo } from '../profile/parts';

/**
 * The driver as the driver pages' cards show them: their photo over the team's logo on the team's
 * colour, flag, name, team and number, with the favourite star; `children` adds controls on the right.
 */
export function DriverHeader({ row, children }: { row: DriverRow; children?: ReactNode }) {
  const { t } = useTranslation();
  const { favorites, toggleFavorite } = useSettings();
  const year = useSessionYear();
  const media = liveDriverMedia(row, year);
  const fav = favorites.includes(row.tla);
  return (
    <header
      className="podium-card relative flex h-32 shrink-0 overflow-hidden p-4"
      style={{ '--team': row.color } as CSSProperties}
      data-testid="driver-header"
    >
      {media.teamId ? (
        <TeamLogo
          id={media.teamId}
          year={year}
          className="logo-fade absolute top-1/2 right-0 h-28 w-60 -translate-y-1/2 object-[35%_50%]"
        />
      ) : (
        <span
          aria-hidden
          className="absolute right-24 -bottom-5 font-display text-[6rem] leading-none font-black text-white/10"
        >
          {row.num}
        </span>
      )}
      <Photo
        key={row.num}
        urls={media.photos(320)}
        eager
        className="absolute right-0 bottom-0 h-[95%] object-contain object-bottom"
      />
      <div className="relative flex min-w-0 flex-col">
        <span className="flex items-center gap-2 font-display text-sm font-bold text-white/80">
          {row.position ? `P${row.position}` : null}
          {media.flag ? (
            <img
              src={media.flag}
              alt={media.country}
              title={media.country}
              className="h-3 w-4.5 rounded-[2px] object-cover ring-1 ring-black/20"
              data-testid="nationality-flag"
            />
          ) : null}
          <span>{row.tla}</span>
        </span>
        <SplitName name={row.name} />
        <span className="text-xs text-white/75">
          {row.team}
          <span className="ml-2 font-display font-bold text-white">{row.num}</span>
        </span>
      </div>
      <div className="relative ml-auto flex items-start gap-2 self-start rounded-md bg-black/30 px-1.5 py-1 backdrop-blur-sm [&_select]:border-white/40 [&_select]:bg-black/30 [&_select]:text-white">
        <button
          type="button"
          onClick={() => toggleFavorite(row.tla)}
          aria-label={fav ? t('tower.unfavorite') : t('tower.favorite')}
          className={fav ? 'text-s-warning' : 'text-white/80 hover:text-white'}
        >
          <Star size={18} fill={fav ? 'currentColor' : 'none'} />
        </button>
        {children}
      </div>
    </header>
  );
}
