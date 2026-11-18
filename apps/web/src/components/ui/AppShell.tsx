import {
  CalendarDays,
  ChartSpline,
  Flag,
  Gamepad2,
  History,
  House,
  Radio,
  Settings as SettingsIcon,
  Trophy,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';
import { SpoilerNotice } from './SpoilerControl';
import { useReplayProgress } from '../../lib/session/replay-progress';
import { applyLanguage } from '../../i18n';
import { applyAppearance } from '../../lib/ui/appearance';
import { applyCustomDesign, useCustomDesignCss } from '../../lib/ui/customDesigns';
import { useFullscreen } from '../../lib/ui/fullscreen';
import { useGameSessions } from '../../lib/data/game';
import { usePushPrefsSync } from '../../lib/data/push';
import { useSettings } from '../../lib/ui/settings';
import { useAppearance } from '../../lib/ui/use-appearance';
import { useToast } from '../../lib/ui/toast';
import { GlobalShortcuts } from './GlobalShortcuts';
import { SiteHeader, type PageLink } from './SiteHeader';
import { TabBar } from './TabBar';
import { SideNav } from './SideNav';
import { TokenBanner } from './TokenBanner';
import { applyTheme } from '../../lib/ui/themes';

export function AppShell() {
  const { t } = useTranslation();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const { pathname } = useLocation();
  const id = decodeURIComponent(pathname.split('/')[2] ?? '');
  const finished = useReplayProgress((s) => (id ? s.entries[id]?.complete : false));
  const hidden =
    spoilerFree &&
    (/^\/(standings|season|drivers|teams|results|analysis)(\/|$)/.test(pathname) ||
      (pathname.startsWith('/summary/') && !finished));
  const theme = useSettings((s) => s.theme);
  const studio = useSettings((s) => s.design === 'studio');
  const language = useSettings((s) => s.language);
  const toast = useToast((s) => s.message);
  // Fullscreen is for watching: the dashboard gets the whole screen.
  const fullscreen = useFullscreen().active;

  useEffect(() => applyTheme(document.documentElement, theme), [theme]);

  const appearance = useAppearance();
  useEffect(() => applyAppearance(document.documentElement, appearance), [appearance]);
  const customDesign = useSettings((s) => s.customDesign);
  const customCss = useCustomDesignCss(customDesign);
  useEffect(() => applyCustomDesign(document, customDesign, customCss), [customDesign, customCss]);

  useEffect(() => applyLanguage(language), [language]);
  usePushPrefsSync();

  const hasGame = (useGameSessions().data?.length ?? 0) > 0;
  const links: PageLink[] = [
    { to: '/home', label: t('nav.home'), icon: <House size={20} /> },
    { to: '/', label: t('nav.live'), icon: <Radio size={20} />, end: true },
    { to: '/replays', label: t('nav.replays'), icon: <History size={20} /> },
    { to: '/schedule', label: t('nav.schedule'), icon: <CalendarDays size={20} /> },
    { to: '/standings', label: t('nav.standings'), icon: <Trophy size={20} /> },
    { to: '/season', label: t('nav.season'), icon: <Flag size={20} /> },
    { to: '/drivers', label: t('nav.drivers'), icon: <UserRound size={20} /> },
    { to: '/teams', label: t('nav.teams'), icon: <UsersRound size={20} /> },
    { to: '/analysis', label: t('nav.analysis'), icon: <ChartSpline size={20} /> },
    ...(hasGame ? [{ to: '/f1-25', label: t('nav.game'), icon: <Gamepad2 size={20} /> }] : []),
    { to: '/settings', label: t('nav.settings'), icon: <SettingsIcon size={20} /> },
  ];

  // The Studio design has the pages in a sidebar on wider screens (the site header stays for phones).
  const sidebar = studio && !fullscreen;
  return (
    <div className="flex min-h-full">
      {sidebar ? <SideNav links={links} /> : null}
      <div className="flex min-h-full min-w-0 flex-1 flex-col">
        {fullscreen ? null : <SiteHeader links={links} />}
        {fullscreen ? null : <TokenBanner />}
        {/* Room below the last panel, so it can scroll clear of the tab bar. */}
        <main
          className={`min-h-0 flex-1 ${fullscreen ? '' : 'pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8'}`}
        >
          {/* The pages load as chunks of their own (see App). */}
          <Suspense fallback={null}>
            {hidden ? (
              <div className="page">
                <SpoilerNotice />
              </div>
            ) : (
              <Outlet />
            )}
          </Suspense>
        </main>
      </div>
      {/* On narrower screens the pages are in a tab bar docked at the bottom, like the F1 app's. */}
      <TabBar links={links} hidden={fullscreen} />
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
