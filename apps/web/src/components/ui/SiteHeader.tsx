// The site header, as formula1.com's: across the top of every page, the mark with the connection
// state and, on wider screens, the pages (phones have them in the tab bar at the bottom instead).

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';
import { useSession } from '../../lib/session/store';
import { useSettings } from '../../lib/ui/settings';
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
  return (
    <header className="site-header z-30" data-testid="site-header">
      <div className="mx-auto flex h-14 max-w-[100rem] items-stretch gap-6 px-4 md:px-8 lg:h-16 lg:px-12">
        <Brand />
        <nav aria-label={t('nav.pages')} className="relative hidden items-stretch gap-1 lg:flex xl:gap-3">
          {links.map((l) => (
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
            </NavLink>
          ))}
          <NavIndicator watch={pathname} className="nav-indicator-under" />
        </nav>
      </div>
    </header>
  );
}

/** The mark, leading home, with the connection state as a dot (and the name in the Broadcast design). */
function Brand() {
  const { t } = useTranslation();
  const connection = useSession((s) => s.connection);
  const named = useSettings((s) => s.design === 'broadcast');
  const label = `Gapline · ${t(`connection.${connection}`)}`;
  return (
    <Link to="/home" title={label} aria-label={label} className="flex shrink-0 items-center gap-2.5">
      <Mark className="h-6 w-auto shrink-0 text-accent" />
      {named ? (
        <span aria-hidden className="font-wide text-base leading-none font-extrabold text-ink-1 uppercase">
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
