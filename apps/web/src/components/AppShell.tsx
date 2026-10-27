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
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { applyLanguage } from '../i18n';
import { applyAppearance } from '../lib/appearance';
import { useFullscreen } from '../lib/fullscreen';
import { usePushPrefsSync } from '../lib/push';
import { useSettings } from '../lib/settings';
import { useAppearance, useLensOn } from '../lib/use-appearance';
import { useToast } from '../lib/toast';
import { GlobalShortcuts } from './GlobalShortcuts';
import { TokenBanner } from './TokenBanner';
import { useLens } from '../lib/lens';
import { SegIndicator } from './SegIndicator';
import { applyTheme } from '../lib/themes';

export function AppShell() {
  const { t } = useTranslation();
  const theme = useSettings((s) => s.theme);
  const language = useSettings((s) => s.language);
  const toast = useToast((s) => s.message);
  // Fullscreen is for watching: the dashboard gets the whole screen.
  const fullscreen = useFullscreen().active;

  useEffect(() => applyTheme(document.documentElement, theme), [theme]);

  const { appearance, teamColors } = useAppearance();
  const navLens = useLens<HTMLElement>(useLensOn(), 12);
  useEffect(
    () => applyAppearance(document.documentElement, appearance, teamColors),
    [appearance, teamColors],
  );

  useEffect(() => applyLanguage(language), [language]);
  usePushPrefsSync();

  const links = [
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
      {appearance.design === 'glass' ? (
        <div className="app-backdrop" aria-hidden>
          <span />
          <span />
          <span />
        </div>
      ) : null}
      {fullscreen ? null : <TokenBanner />}
      {/* Room below the last panel, so it can scroll clear of the tab bar. */}
      <main className={`min-h-0 flex-1 ${fullscreen ? '' : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'}`}>
        <Outlet />
      </main>
      {/* The pages, in a tab bar floating at the bottom; the rest of the chrome is in the bar at the top. */}
      <nav
        hidden={fullscreen}
        ref={navLens}
        aria-label={t('nav.pages')}
        className="tab-bar glass lens fixed bottom-[calc(0.875rem+env(safe-area-inset-bottom))] left-1/2 z-30 max-w-[calc(100vw-1rem)] -translate-x-1/2 border border-line bg-surface-1 p-1.5"
      >
        <div className="seg flex items-center gap-0.5">
          <SegIndicator />
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              aria-label={l.label}
              title={l.label}
              className={({ isActive }) =>
                `flex shrink-0 flex-col items-center gap-1 rounded-md px-1.5 py-2 text-[0.6875rem] leading-none min-[360px]:min-w-9 min-[360px]:px-2 sm:px-3.5 ${
                  isActive ? 'bg-surface-2 font-medium text-ink-1' : 'text-ink-2 hover:text-ink-1'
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
