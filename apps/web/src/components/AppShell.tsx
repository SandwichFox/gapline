import {
  CalendarDays,
  ChartSpline,
  Flag,
  History,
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
import { useSession } from '../lib/store';
import { useAppearance, useLensOn } from '../lib/use-appearance';
import { useToast } from '../lib/toast';
import { GlobalShortcuts } from './GlobalShortcuts';
import { TokenBanner } from './TokenBanner';
import { useLens } from '../lib/lens';
import { SegIndicator } from './SegIndicator';

export function AppShell() {
  const { t } = useTranslation();
  const theme = useSettings((s) => s.theme);
  const language = useSettings((s) => s.language);
  const connection = useSession((s) => s.connection);
  const toast = useToast((s) => s.message);
  // Fullscreen is for watching: the dashboard gets the whole screen.
  const fullscreen = useFullscreen().active;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
  }, [theme]);

  const { appearance, teamColors } = useAppearance();
  const navLens = useLens<HTMLElement>(useLensOn(), 12);
  useEffect(
    () => applyAppearance(document.documentElement, appearance, teamColors),
    [appearance, teamColors],
  );

  useEffect(() => applyLanguage(language), [language]);
  usePushPrefsSync();

  const links = [
    { to: '/', label: t('nav.live'), icon: <Radio size={15} />, end: true },
    { to: '/replays', label: t('nav.replays'), icon: <History size={15} /> },
    { to: '/schedule', label: t('nav.schedule'), icon: <CalendarDays size={15} /> },
    { to: '/standings', label: t('nav.standings'), icon: <Trophy size={15} /> },
    { to: '/season', label: t('nav.season'), icon: <Flag size={15} /> },
    { to: '/analysis', label: t('nav.analysis'), icon: <ChartSpline size={15} /> },
    { to: '/settings', label: t('nav.settings'), icon: <SettingsIcon size={15} /> },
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
      <nav
        hidden={fullscreen}
        ref={navLens}
        className="app-nav glass lens sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-page/95 px-3 backdrop-blur lg:px-4"
      >
        <NavLink
          to="/"
          className="mr-1 flex shrink-0 items-center gap-1.5 font-bold tracking-tight whitespace-nowrap lg:mr-3"
          aria-label="F1 Dash"
        >
          <img src="/favicon.svg" alt="" className="size-5" />
          <span className="max-sm:hidden">F1 Dash</span>
        </NavLink>
        <div className="seg scroll-thin flex min-w-0 items-center gap-0.5 overflow-x-auto p-1">
          <SegIndicator />
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              aria-label={l.label}
              title={l.label}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-2 text-sm lg:px-3 ${
                  isActive ? 'bg-surface-2 font-medium text-ink-1' : 'text-ink-2 hover:text-ink-1'
                }`
              }
            >
              {l.icon}
              <span className="hidden lg:inline">{l.label}</span>
            </NavLink>
          ))}
        </div>
        <div
          className="ml-auto flex items-center gap-1.5 text-xs text-ink-3"
          title={t(`connection.${connection}`)}
        >
          <span
            className={`size-2 rounded-full ${
              connection === 'open' ? 'bg-s-good' : connection === 'connecting' ? 'bg-s-warning' : 'bg-ink-3'
            }`}
          />
          <span className="hidden md:inline">{t(`connection.${connection}`)}</span>
        </div>
      </nav>
      {fullscreen ? null : <TokenBanner />}
      <main className="min-h-0 flex-1">
        <Outlet />
      </main>
      <GlobalShortcuts />
      {toast ? (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-panel bg-ink-1 px-3 py-2 text-sm text-page shadow-xl"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
