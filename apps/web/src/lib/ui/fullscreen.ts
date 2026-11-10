// Fullscreen for the whole page (Fullscreen API). Dialogs such as the command palette render
// outside the dashboard, so the document goes fullscreen rather than the grid.

import { useSyncExternalStore } from 'react';

export const fullscreenSupported = () =>
  typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

function subscribe(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
}

export function toggleFullscreen(): void {
  if (!fullscreenSupported()) return;
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}

export function useFullscreen(): { supported: boolean; active: boolean; toggle: () => void } {
  const active = useSyncExternalStore(
    subscribe,
    () => Boolean(document.fullscreenElement),
    () => false,
  );
  return { supported: fullscreenSupported(), active, toggle: toggleFullscreen };
}
