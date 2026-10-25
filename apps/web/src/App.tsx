import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppShell } from './components/AppShell';
import { Live } from './pages/Live';
import { Placeholder } from './pages/Placeholder';
import { Replay } from './pages/Replay';
import { Replays } from './pages/Replays';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } });

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Live /> },
      { path: 'replays', element: <Replays /> },
      { path: 'replays/:id', element: <Replay /> },
      { path: 'schedule', element: <Placeholder title="Schedule" /> },
      { path: 'standings', element: <Placeholder title="Standings" /> },
      { path: 'settings', element: <Placeholder title="Settings" /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
