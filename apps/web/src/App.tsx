import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router';
import { AppShell } from './components/AppShell';
import { useServerStatus } from './lib/api';
import { useSettings } from './lib/settings';
import { OverlayPage } from './overlay/OverlayPage';
import { Analysis } from './pages/analysis/Analysis';
import { Home } from './pages/Home';
import { Live } from './pages/Live';
import { Replay } from './pages/Replay';
import { Replays } from './pages/Replays';
import { Results } from './pages/Results';
import { Schedule } from './pages/Schedule';
import { Season } from './pages/Season';
import { Settings } from './pages/settings/Settings';
import { Standings } from './pages/Standings';
import { Stream } from './pages/Stream';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } });

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Opening /> },
      { path: 'home', element: <Home /> },
      { path: 'replays', element: <Replays /> },
      { path: 'replays/:id', element: <Replay /> },
      { path: 'schedule', element: <Schedule /> },
      { path: 'standings', element: <Standings /> },
      { path: 'season', element: <Season /> },
      { path: 'analysis', element: <Navigate to="/analysis/laps" replace /> },
      { path: 'analysis/laps', element: <Analysis tab="laps" /> },
      { path: 'analysis/telemetry', element: <Analysis tab="telemetry" /> },
      { path: 'results/:year/:round', element: <Results /> },
      { path: 'settings', element: <Settings /> },
      { path: 'stream', element: <Stream /> },
    ],
  },
  // Stream overlays: transparent pages without the app around them.
  { path: 'overlay', element: <OverlayPage /> },
  { path: 'overlay/:widget', element: <OverlayPage /> },
]);

/**
 * Live, except when the app is being opened: then Home, unless a session is on or the game is
 * sending (or as set). The Live tab, links and the back button always show Live.
 */
function Opening() {
  const location = useLocation();
  const openOn = useSettings((s) => s.openOn);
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
    else choice = status.isError || status.data.onAir || status.data.game?.receiving ? 'live' : 'home';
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
