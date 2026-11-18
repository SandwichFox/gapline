// The Studio design's pages, in a sidebar down the left on wider screens instead of the site
// header: search, the start page, then the pages by what they are for (watch, the season, analyse),
// and at the foot the settings and a switch between light and dark. Phones keep the tab bar.

import { Moon, Search, Sun } from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { useServerStatus } from '../../lib/data/api';
import { useSettings } from '../../lib/ui/settings';
import { openPalette } from './GlobalShortcuts';
import { Brand, type PageLink } from './SiteHeader';

const GROUPS: { id: 'watch' | 'season' | 'analyse'; pages: string[] }[] = [
  { id: 'watch', pages: ['/', '/replays'] },
  { id: 'season', pages: ['/schedule', '/standings', '/season', '/drivers', '/teams'] },
  { id: 'analyse', pages: ['/analysis', '/f1-25'] },
];

export function SideNav({ links }: { links: PageLink[] }) {
  const { t } = useTranslation();
  const onAir = useServerStatus().data?.onAir ?? false;
  const theme = useSettings((s) => s.theme);
  const set = useSettings((s) => s.set);
  const byPath = new Map(links.map((l) => [l.to, l]));
  const item = (l: PageLink | undefined) =>
    l ? (
      <NavLink
        key={l.to}
        to={l.to}
        end={l.end}
        className={({ isActive }) =>
          `side-nav-item flex items-center gap-3 rounded-lg px-2.5 py-2 text-[0.9375rem] ${
            isActive ? 'bg-ink-1 font-semibold text-page' : 'text-ink-2 hover:bg-surface-2 hover:text-ink-1'
          }`
        }
      >
        <span className="shrink-0 [&>svg]:size-[1.125rem]">{l.icon}</span>
        <span className="min-w-0 flex-1 truncate">{l.label}</span>
        {l.to === '/' && onAir ? (
          <span
            data-testid="side-nav-live"
            className="rounded-full bg-accent px-1.5 text-[0.625rem] leading-4 font-bold text-white uppercase"
          >
            {t('header.live')}
          </span>
        ) : null}
      </NavLink>
    ) : null;
  return (
    <aside
      className="side-nav sticky top-0 z-30 hidden h-dvh w-[14.25rem] shrink-0 flex-col border-r border-line bg-surface-1 px-3.5 pt-5 pb-4 lg:flex"
      data-testid="side-nav"
    >
      <div className="px-1.5">
        <Brand />
      </div>
      <button
        type="button"
        onClick={openPalette}
        className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-3 hover:text-ink-1"
      >
        <Search size={15} aria-hidden />
        {t('nav.search')}
        <kbd className="ml-auto font-sans text-xs">⌘K</kbd>
      </button>
      <nav
        aria-label={t('nav.pages')}
        className="scroll-thin mt-3 flex min-h-0 flex-col gap-0.5 overflow-y-auto"
      >
        {item(byPath.get('/home'))}
        {GROUPS.map((g) => {
          const pages = g.pages.map((p) => byPath.get(p)).filter(Boolean);
          if (!pages.length) return null;
          return (
            <Fragment key={g.id}>
              <p className="mt-4 mb-1 px-2.5 text-[0.6875rem] font-semibold tracking-wider text-ink-3 uppercase">
                {t(`nav.groups.${g.id}`)}
              </p>
              {pages.map(item)}
            </Fragment>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-3 pt-4">
        {item(byPath.get('/settings'))}
        <div
          role="group"
          aria-label={t('settings.theme')}
          className="grid grid-cols-2 rounded-full bg-surface-2 p-1"
        >
          {(['light', 'dark'] as const).map((th) => (
            <button
              key={th}
              type="button"
              aria-pressed={theme === th}
              aria-label={t(`settings.${th}`)}
              title={t(`settings.${th}`)}
              onClick={() => set({ theme: th })}
              className={`grid place-items-center rounded-full py-1.5 ${
                theme === th ? 'bg-surface-1 text-ink-1 shadow-sm' : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              {th === 'light' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
