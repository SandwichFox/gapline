// The site header, as formula1.com's: across the top of every page, the mark with the connection
// state and, on wider screens, the pages (phones have them in the tab bar at the bottom instead).

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { useSession } from '../lib/store';

export interface PageLink {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

export function SiteHeader({ links }: { links: PageLink[] }) {
  const { t } = useTranslation();
  return (
    <header className="site-header z-30" data-testid="site-header">
      <div className="mx-auto flex h-14 max-w-[100rem] items-stretch gap-6 px-4 md:px-8 lg:h-16 lg:px-12">
        <Brand />
        <nav aria-label={t('nav.pages')} className="hidden items-stretch gap-1 lg:flex xl:gap-3">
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
        </nav>
      </div>
    </header>
  );
}

/** The mark, leading home, with the connection state as a dot. */
function Brand() {
  const { t } = useTranslation();
  const connection = useSession((s) => s.connection);
  const label = `F1 Dash · ${t(`connection.${connection}`)}`;
  return (
    <Link to="/home" title={label} aria-label={label} className="flex shrink-0 items-center gap-2.5">
      <svg viewBox="6 11 20 10" className="h-6 w-12 text-accent" aria-hidden>
        <path d="M6 21 13 11h13l-3 4h-8l-1.4 2H22l-3 4z" fill="currentColor" />
      </svg>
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
