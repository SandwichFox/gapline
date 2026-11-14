import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router';
import { AppShell } from './components/ui/AppShell';
import { RouteError } from './components/ui/RouteError';
import {
  catalogQuery,
  headshotsQuery,
  pitStopsQuery,
  scheduleQuery,
  seasonQuery,
  standingsQuery,
  statusQuery,
  useServerStatus,
  type ServerStatus,
} from './lib/data/api';
import { persistQueries } from './lib/data/persist';
import { useSettings } from './lib/ui/settings';

// Each page is a chunk of its own: the one the browser opens on is fetched before the first
// render, with the language; an OBS overlay loads none of the app's pages; the rest follow once
// the browser is idle, so moving between pages doesn't wait.

/**
 * A page loaded when first needed. Once loaded it renders at once; until then it suspends, and
 * React holds back what it shows after a suspension for a moment, which a page loaded ahead
 * never meets.
 */
function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | undefined;
  const preload = () => load().then((c) => (loaded = c));
  const Lazy = lazy(() => preload().then((c) => ({ default: c })));
  function Page(props: P) {
    // Decided once per mount: swapping one for the other would remount the page.
    const [Ready] = useState(() => loaded);
    return Ready ? <Ready {...props} /> : <Lazy {...props} />;
  }
  return Object.assign(Page, { preload });
}

const Live = lazyPage(() => import('./pages/Live').then((m) => m.Live));
const Home = lazyPage(() => import('./pages/Home').then((m) => m.Home));
const Replays = lazyPage(() => import('./pages/Replays').then((m) => m.Replays));
const Replay = lazyPage(() => import('./pages/Replay').then((m) => m.Replay));
const Schedule = lazyPage(() => import('./pages/Schedule').then((m) => m.Schedule));
const Standings = lazyPage(() => import('./pages/Standings').then((m) => m.Standings));
const Season = lazyPage(() => import('./pages/Season').then((m) => m.Season));
const Drivers = lazyPage(() => import('./pages/Drivers').then((m) => m.Drivers));
const DriverProfile = lazyPage(() => import('./pages/Drivers').then((m) => m.DriverProfile));
const Compare = lazyPage(() => import('./pages/Compare').then((m) => m.Compare));
const Consistency = lazyPage(() => import('./pages/Consistency').then((m) => m.Consistency));
const SeasonPitStops = lazyPage(() => import('./pages/SeasonPitStops').then((m) => m.SeasonPitStops));
const Teams = lazyPage(() => import('./pages/Teams').then((m) => m.Teams));
const TeamProfile = lazyPage(() => import('./pages/Teams').then((m) => m.TeamProfile));
const Analysis = lazyPage(() => import('./pages/analysis/Analysis').then((m) => m.Analysis));
const GameProgress = lazyPage(() => import('./pages/GameProgress').then((m) => m.GameProgress));
const Results = lazyPage(() => import('./pages/Results').then((m) => m.Results));
const Settings = lazyPage(() => import('./pages/settings/Settings').then((m) => m.Settings));
const Admin = lazyPage(() => import('./pages/admin/Admin').then((m) => m.Admin));
const Stream = lazyPage(() => import('./pages/Stream').then((m) => m.Stream));
const Summary = lazyPage(() => import('./pages/Summary').then((m) => m.Summary));
const OverlayPage = lazyPage(() => import('./overlay/OverlayPage').then((m) => m.OverlayPage));
const PAGES = [
  Live,
  Home,
  Replays,
  Replay,
  Schedule,
  Standings,
  Season,
  Drivers,
  DriverProfile,
  Teams,
  TeamProfile,
  Analysis,
  GameProgress,
  Results,
  Settings,
  Stream,
  Summary,
];

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } });
persistQueries(queryClient, __BUILD_ID__);

/** Opening the app shows Live while a session is on or the game is sending (see Opening). */
const opensLive = (s: ServerStatus) => s.onAir || Boolean(s.game?.receiving);

/**
 * Live or Home for the app's address, as Opening will decide: Home at once (where most visits
 * end up), Live once the server's status says it is the one, or as set.
 */
function loadOpening(): Promise<unknown> {
  const { openOn, spoilerFree } = useSettings.getState();
  if (spoilerFree || openOn === 'home') return Home.preload();
  if (openOn === 'live') return Live.preload();
  return Promise.all([
    Home.preload(),
    queryClient.fetchQuery(statusQuery).then(
      (s) => (opensLive(s) ? Live.preload() : undefined),
      () => Live.preload(),
    ),
  ]);
}

/** The start page's season data, asked for while the page's code is still loading. */
function prefetchHome() {
  const year = new Date().getFullYear();
  void queryClient.prefetchQuery(scheduleQuery(year));
  void queryClient.prefetchQuery(seasonQuery(year));
  void queryClient.prefetchQuery(standingsQuery(year));
  void queryClient.prefetchQuery(pitStopsQuery(year));
  void queryClient.prefetchQuery(headshotsQuery(year));
  void queryClient.prefetchQuery(catalogQuery(year));
}

/** The page the browser opened on, loaded: the app renders after it. */
export function loadOpeningPage(): Promise<unknown> {
  const [, first = '', second] = location.pathname.split('/');
  if (first === '' || first === 'home') prefetchHome();
  const page: Record<string, { preload: () => Promise<unknown> } | undefined> = {
    '': { preload: loadOpening },
    overlay: OverlayPage,
    home: Home,
    replays: second ? Replay : Replays,
    schedule: Schedule,
    standings: Standings,
    season: Season,
    drivers:
      second === 'compare'
        ? Compare
        : second === 'consistency'
          ? Consistency
          : second
            ? DriverProfile
            : Drivers,
    teams: second === 'pitstops' ? SeasonPitStops : second ? TeamProfile : Teams,
    analysis: Analysis,
    'f1-25': GameProgress,
    results: Results,
    settings: Settings,
    admin: Admin,
    stream: Stream,
    summary: Summary,
  };
  return page[first]?.preload() ?? Promise.resolve();
}

/**
 * The app's other pages, fetched in the background once the one shown has settled: a few seconds
 * in, so they don't take the bandwidth from its data and pictures.
 */
function usePreloadPages() {
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 0));
    let id: number | undefined;
    const timer = setTimeout(() => {
      id = idle(() => PAGES.forEach((p) => void p.preload()), { timeout: 5000 }) as number;
    }, 3000);
    return () => {
      clearTimeout(timer);
      if (id !== undefined) (window.cancelIdleCallback ?? clearTimeout)(id);
    };
  }, []);
}

const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <RouteError />,
    children: [
      // A page that fails shows the error inside the app, with the navigation still there.
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Opening /> },
          { path: 'home', element: <Home /> },
          { path: 'replays', element: <Replays /> },
          { path: 'replays/:id', element: <Replay /> },
          { path: 'schedule', element: <Schedule /> },
          { path: 'standings', element: <Standings /> },
          { path: 'season', element: <Season /> },
          { path: 'drivers', element: <Drivers /> },
          { path: 'drivers/compare', element: <Compare /> },
          { path: 'drivers/consistency', element: <Consistency /> },
          { path: 'drivers/:id', element: <DriverProfile /> },
          { path: 'teams', element: <Teams /> },
          { path: 'teams/pitstops', element: <SeasonPitStops /> },
          { path: 'teams/:id', element: <TeamProfile /> },
          { path: 'analysis', element: <Navigate to="/analysis/laps" replace /> },
          { path: 'analysis/laps', element: <Analysis tab="laps" /> },
          { path: 'analysis/telemetry', element: <Analysis tab="telemetry" /> },
          { path: 'f1-25', element: <GameProgress /> },
          { path: 'results/:year/:round', element: <Results /> },
          { path: 'settings', element: <Settings /> },
          { path: 'admin', element: <Admin /> },
          { path: 'stream', element: <Stream /> },
          { path: 'summary/:id', element: <Summary /> },
        ],
      },
    ],
  },
  // Stream overlays: transparent pages without the app around them.
  { path: 'overlay', element: <Overlay />, errorElement: <RouteError /> },
  { path: 'overlay/:widget', element: <Overlay />, errorElement: <RouteError /> },
]);

function Shell() {
  usePreloadPages();
  return <AppShell />;
}

function Overlay() {
  return (
    <Suspense fallback={null}>
      <OverlayPage />
    </Suspense>
  );
}

/**
 * Live, except when the app is being opened: then Home, unless a session is on or the game is
 * sending (or as set). The Live tab, links and the back button always show Live.
 */
function Opening() {
  const location = useLocation();
  const openOn = useSettings((s) => (s.spoilerFree ? 'home' : s.openOn));
  const status = useServerStatus();
  // Decided once: a session ending or the game pausing doesn't take Live away while watching.
  const [shown, setShown] = useState<'live' | 'home'>();
  // The page the browser opened with has no history key; share links carry a query.
  const opening = location.key === 'default' && !location.search;
  let choice = shown;
  if (!choice) {
    if (!opening || openOn === 'live') choice = 'live';
    else if (openOn === 'home') choice = 'home';
    else if (status.isPending) return null;
    else choice = status.isError || opensLive(status.data) ? 'live' : 'home';
    setShown(choice);
  }
  return choice === 'live' ? <Live /> : <Navigate to="/home" replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
