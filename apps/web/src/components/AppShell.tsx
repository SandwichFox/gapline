import {
  CalendarDays,
  ChartSpline,
  Flag,
  History,
  House,
  Radio,
  Settings as SettingsIcon,
  Trophy,
} from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { applyLanguage } from '../i18n';
import { applyAppearance } from '../lib/appearance';
import { useFullscreen } from '../lib/fullscreen';
import { usePushPrefsSync } from '../lib/push';
import { useSettings } from '../lib/settings';
import { useAppearance } from '../lib/use-appearance';
import { useToast } from '../lib/toast';
import { GlobalShortcuts } from './GlobalShortcuts';
import { SiteHeader, type PageLink } from './SiteHeader';
import { TokenBanner } from './TokenBanner';
import { applyTheme } from '../lib/themes';

export function AppShell() {
  const { t } = useTranslation();
  const theme = useSettings((s) => s.theme);
  const language = useSettings((s) => s.language);
  const toast = useToast((s) => s.message);
  // Fullscreen is for watching: the dashboard gets the whole screen.
  const fullscreen = useFullscreen().active;

  useEffect(() => applyTheme(document.documentElement, theme), [theme]);

  const appearance = useAppearance();
  useEffect(() => applyAppearance(document.documentElement, appearance), [appearance]);

  useEffect(() => applyLanguage(language), [language]);
  usePushPrefsSync();

  const links: PageLink[] = [
    { to: '/home', label: t('nav.home'), icon: <House size={18} /> },
    { to: '/', label: t('nav.live'), icon: <Radio size={18} />, end: true },
    { to: '/replays', label: t('nav.replays'), icon: <History size={18} /> },
    { to: '/schedule', label: t('nav.schedule'), icon: <CalendarDays size={18} /> },
    { to: '/standings', label: t('nav.standings'), icon: <Trophy size={18} /> },
    { to: '/season', label: t('nav.season'), icon: <Flag size={18} /> },
    { to: '/analysis', label: t('nav.analysis'), icon: <ChartSpline size={18} /> },
    { to: '/settings', label: t('nav.settings'), icon: <SettingsIcon size={18} /> },
  ];

  return (
    <div className="flex min-h-full flex-col">
      {fullscreen ? null : <SiteHeader links={links} />}
      {fullscreen ? null : <TokenBanner />}
      {/* Room below the last panel, so it can scroll clear of the tab bar. */}
      <main
        className={`min-h-0 flex-1 ${fullscreen ? '' : 'pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8'}`}
      >
        {/* The pages load as chunks of their own (see App). */}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
      {/* On narrower screens the pages are in a tab bar docked at the bottom, like the F1 app's. */}
      <nav
        hidden={fullscreen}
        aria-label={t('nav.pages')}
        className="tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto flex max-w-4xl">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              aria-label={l.label}
              title={l.label}
              className={({ isActive }) =>
                `relative flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pt-3 pb-2.5 text-[0.6875rem] leading-none ${
                  isActive ? 'font-semibold text-ink-1' : 'text-ink-3 hover:text-ink-1'
                }`
              }
            >
              {l.icon}
              <span className="max-sm:hidden">{l.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
      <GlobalShortcuts />
      {toast ? (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-panel bg-ink-1 px-3 py-2 text-sm text-page shadow-xl"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
