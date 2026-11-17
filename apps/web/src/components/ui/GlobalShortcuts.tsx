import { lazy, Suspense, useEffect, useState } from 'react';
import { toggleFullscreen } from '../../lib/ui/fullscreen';
import { PRESET_IDS, useLayout } from '../../lib/ui/layout';
import { CommandPalette } from './CommandPalette';
import { ShortcutsHelp } from './ShortcutsHelp';

// Loaded when first opened. (The palette is there at once: what is typed after Ctrl+K goes into it.)
const BroadcastSync = lazy(() =>
  import('../session/BroadcastSync').then((m) => ({ default: m.BroadcastSync })),
);

function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
    (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable),
  );
}

/** App-wide keyboard shortcuts, the command palette, the shortcuts help and the sync dialog. */
export function GlobalShortcuts() {
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [sync, setSync] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return;
      if (e.key === '?') {
        setHelp(true);
        return;
      }
      if (e.key === 'f') {
        toggleFullscreen();
        return;
      }
      // 1–6: built-in presets, 7–9: the first three saved layouts.
      const n = Number(e.key);
      const layout = useLayout.getState();
      if (n >= 1 && n <= PRESET_IDS.length) layout.applyPreset(PRESET_IDS[n - 1]!);
      else if (n > PRESET_IDS.length && n <= 9) {
        const saved = layout.userPresets[n - PRESET_IDS.length - 1];
        if (saved) layout.applyUserPreset(saved.id);
      }
    };
    const onSync = () => setSync(true);
    const onPalette = () => setPalette(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('gapline:sync', onSync);
    window.addEventListener('gapline:palette', onPalette);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('gapline:sync', onSync);
      window.removeEventListener('gapline:palette', onPalette);
    };
  }, []);

  return (
    <>
      {/* Mounted only while open: closed, it doesn't follow the session. */}
      {palette ? (
        <CommandPalette
          open
          onOpenChange={setPalette}
          onHelp={() => setHelp(true)}
          onSync={() => setSync(true)}
        />
      ) : null}
      <Suspense fallback={null}>{sync ? <BroadcastSync onClose={() => setSync(false)} /> : null}</Suspense>
      {help ? <ShortcutsHelp onClose={() => setHelp(false)} /> : null}
    </>
  );
}

export const openBroadcastSync = () => window.dispatchEvent(new Event('gapline:sync'));
export const openPalette = () => window.dispatchEvent(new Event('gapline:palette'));
