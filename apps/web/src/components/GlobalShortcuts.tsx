import { useEffect, useState } from 'react';
import { PRESET_IDS, useLayout } from '../lib/layout';
import { BroadcastSync } from './BroadcastSync';
import { CommandPalette } from './CommandPalette';
import { ShortcutsHelp } from './ShortcutsHelp';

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
      const n = Number(e.key);
      if (n >= 1 && n <= PRESET_IDS.length) useLayout.getState().applyPreset(PRESET_IDS[n - 1]!);
    };
    const onSync = () => setSync(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('f1dash:sync', onSync);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('f1dash:sync', onSync);
    };
  }, []);

  return (
    <>
      <CommandPalette
        open={palette}
        onOpenChange={setPalette}
        onHelp={() => setHelp(true)}
        onSync={() => setSync(true)}
      />
      {help ? <ShortcutsHelp onClose={() => setHelp(false)} /> : null}
      {sync ? <BroadcastSync onClose={() => setSync(false)} /> : null}
    </>
  );
}

export const openBroadcastSync = () => window.dispatchEvent(new Event('f1dash:sync'));
