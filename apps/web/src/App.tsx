import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { AppShell } from './components/AppShell';
import { OverlayPage } from './overlay/OverlayPage';
import { Analysis } from './pages/analysis/Analysis';
import { Live } from './pages/Live';
import { Replay } from './pages/Replay';
import { Replays } from './pages/Replays';
import { Results } from './pages/Results';
import { Schedule } from './pages/Schedule';
import { Season } from './pages/Season';
import { Settings } from './pages/Settings';
import { Standings } from './pages/Standings';
import { Stream } from './pages/Stream';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } });

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Live /> },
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

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
