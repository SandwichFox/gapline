// The pages docked along the bottom on narrower screens, like the F1 app's tab bar: every page
// with its icon and name on a tablet; on a phone the four most used and More, which opens the
// rest as a sheet from the bottom. Live wears a red dot while a session is on.

import { ChevronRight, Ellipsis, MonitorPlay, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { matchPath, NavLink, useLocation } from 'react-router';
import { useServerStatus } from '../../lib/data/api';
import { NavIndicator } from './NavIndicator';
import type { PageLink } from './SiteHeader';

/** On a phone, the tabs before More. */
const ON_BAR = 4;

export function TabBar({ links, hidden }: { links: PageLink[]; hidden: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const onAir = useServerStatus().data?.onAir ?? false;
  const [open, setOpen] = useState(false);
  const more: PageLink[] = [
    ...links.slice(ON_BAR),
    { to: '/stream', label: t('stream.title'), icon: <MonitorPlay size={20} /> },
  ];
  const inMore = more.some((l) => matchPath({ path: l.to, end: l.end ?? false }, pathname));

  // Shut once a page is chosen, or with Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-30 sm:hidden" data-testid="tab-sheet">
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/50"
          />
          <div
            role="dialog"
            aria-label={t('nav.more')}
            className="tab-sheet absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-surface-1 text-ink-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <h2 className="font-display text-xl font-extrabold uppercase">{t('nav.more')}</h2>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-full bg-surface-2 text-ink-2"
              >
                <X size={18} />
              </button>
            </div>
            <ul className="flex flex-col px-3 pb-2">
              {more.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      `flex items-center gap-4 rounded-xl px-3 py-3.5 text-base font-semibold ${isActive ? 'bg-surface-2' : ''}`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={`grid size-10 place-items-center rounded-full ${isActive ? 'bg-surface-3 text-accent' : 'bg-surface-2 text-ink-2'}`}
                        >
                          {l.icon}
                        </span>
                        <span className="flex-1">{l.label}</span>
                        <ChevronRight size={18} className="text-ink-3" />
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      <nav
        hidden={hidden}
        aria-label={t('nav.pages')}
        className="tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="relative mx-auto flex max-w-4xl">
          {links.map((l, i) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              title={l.label}
              className={({ isActive }) =>
                `relative min-w-0 flex-1 flex-col items-center gap-1.5 px-1 pt-3 pb-2.5 text-[0.6875rem] leading-none ${
                  i >= ON_BAR ? 'hidden sm:flex' : 'flex'
                } ${isActive ? 'font-bold text-ink-1' : 'font-medium text-ink-3 hover:text-ink-1'}`
              }
            >
              <span className="relative">
                {l.icon}
                {l.to === '/' && onAir ? (
                  <span
                    aria-hidden
                    data-testid="tab-live-dot"
                    className="absolute -top-0.5 -right-1 size-2 rounded-full bg-s-critical ring-2 ring-surface-1"
                  />
                ) : null}
              </span>
              <span className="max-w-full truncate">{l.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            aria-expanded={open}
            aria-current={inMore && !open ? 'page' : undefined}
            onClick={() => setOpen(!open)}
            data-testid="tab-more"
            className={`relative flex min-w-0 flex-1 flex-col items-center gap-1.5 px-1 pt-3 pb-2.5 text-[0.6875rem] leading-none sm:hidden ${
              open || inMore ? 'font-bold text-ink-1' : 'font-medium text-ink-3'
            }`}
          >
            <Ellipsis size={20} />
            <span>{t('nav.more')}</span>
          </button>
          <NavIndicator watch={`${pathname} ${open} ${hidden}`} className="nav-indicator-over" />
        </div>
      </nav>
    </>
  );
}
