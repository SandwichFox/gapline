// The site header, as formula1.com's: across the top of every page, the mark with the connection
// state and, on wider screens, the pages (phones have them in the tab bar at the bottom instead).

import { Bell, Search, Settings as SettingsIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';
import { useServerStatus } from '../../lib/data/api';
import { useSession } from '../../lib/session/store';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { openPalette } from './GlobalShortcuts';
import { Mark } from './Mark';
import { NavIndicator } from './NavIndicator';

export interface PageLink {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

export function SiteHeader({ links }: { links: PageLink[] }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The Broadcast design: Live marked while a session is on, and search, notifications and the
  // settings as round buttons at the end instead of Settings among the pages.
  const broadcast = useSettings((s) => s.design === 'broadcast');
  const onAir = useServerStatus().data?.onAir ?? false;
  const pages = broadcast ? links.filter((l) => l.to !== '/settings') : links;
  return (
    <header className="site-header z-30" data-testid="site-header">
      <div className="mx-auto flex h-14 max-w-[100rem] items-stretch gap-6 px-4 md:px-8 lg:h-16 lg:px-12">
        <Brand />
        <nav aria-label={t('nav.pages')} className="relative hidden items-stretch gap-1 lg:flex xl:gap-3">
          {pages.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `relative flex items-center px-2.5 font-display text-[1.0625rem] whitespace-nowrap ${
                  isActive ? 'text-ink-1' : 'text-ink-1/85 hover:text-ink-1'
                }`
              }
            >
              {l.label}
              {broadcast && l.to === '/' && onAir ? (
                <span
                  aria-hidden
                  data-testid="nav-live-dot"
                  className="ml-1.5 size-1.5 rounded-full bg-accent"
                />
              ) : null}
            </NavLink>
          ))}
          <NavIndicator watch={pathname} className="nav-indicator-under" />
        </nav>
        {broadcast ? (
          <div className="ml-auto flex items-center gap-2" data-testid="header-actions">
            <button
              type="button"
              onClick={openPalette}
              aria-label={t('nav.search')}
              className="header-search grid size-9 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-ink-2 hover:text-ink-1 md:inline-flex md:w-auto md:gap-2 md:px-3.5 md:py-1.5"
            >
              <Search size={15} aria-hidden />
              <span className="max-md:sr-only">{t('nav.search')}</span>
              <kbd className="hidden font-sans text-xs text-ink-3 md:inline">⌘K</kbd>
            </button>
            <Link
              to="/settings#notifications"
              title={t('push.title')}
              aria-label={t('push.title')}
              className="hidden size-9 place-items-center rounded-full bg-surface-2 text-ink-1 hover:bg-surface-3 md:grid"
            >
              <Bell size={16} />
            </Link>
            <NavLink
              to="/settings"
              title={t('nav.settings')}
              aria-label={t('nav.settings')}
              className="header-settings grid size-9 place-items-center rounded-full bg-surface-2 text-ink-1 hover:bg-surface-3"
            >
              <SettingsIcon size={16} />
            </NavLink>
          </div>
        ) : null}
      </div>
    </header>
  );
}

/** The mark, leading home, with the connection state as a dot (and the name in the newer designs). */
export function Brand() {
  const { t } = useTranslation();
  const connection = useSession((s) => s.connection);
  const design = useSettings((s) => s.design);
  const named = isNewDesign(design);
  const label = `Gapline · ${t(`connection.${connection}`)}`;
  return (
    <Link to="/home" title={label} aria-label={label} className="flex shrink-0 items-center gap-2.5">
      <Mark className="h-6 w-auto shrink-0 text-accent" />
      {named ? (
        <span
          aria-hidden
          className={
            design === 'studio'
              ? 'text-lg leading-none font-bold text-ink-1'
              : 'font-wide text-base leading-none font-extrabold text-ink-1 uppercase'
          }
        >
          Gapline
        </span>
      ) : null}
      <span
        data-testid="connection"
        data-state={connection}
        className={`size-2 rounded-full ${
          connection === 'open' ? 'bg-s-good' : connection === 'connecting' ? 'bg-s-warning' : 'bg-ink-3'
        }`}
      />
    </Link>
  );
}
