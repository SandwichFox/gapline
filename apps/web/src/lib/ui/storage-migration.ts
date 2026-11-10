// Gapline was called F1 Dash: what it keeps in the browser was stored under f1dash.* keys. This
// moves it to the gapline.* keys once, before anything reads them (each module that does imports this first), so
// nobody loses their settings, layouts, replay progress or remembered admin token.

/** Old key → new key, in localStorage and sessionStorage alike. */
export const RENAMED_KEYS: Record<string, string> = {
  'f1dash.settings': 'gapline.settings',
  'f1dash.layout': 'gapline.layout',
  'f1dash.replay-progress': 'gapline.replay-progress',
  'f1dash.admin': 'gapline.admin',
  'f1dash.tokenBannerDismissed': 'gapline.tokenBannerDismissed',
};

type KeyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Moves each old key's value to its new key, unless the new key already has one. */
export function migrateStorage(store: KeyStore): void {
  for (const [from, to] of Object.entries(RENAMED_KEYS)) {
    const value = store.getItem(from);
    if (value === null) continue;
    if (store.getItem(to) === null) store.setItem(to, value);
    store.removeItem(from);
  }
}

// Storage can be off limits (private modes, sandboxed frames): then there is nothing to move.
for (const get of [() => window.localStorage, () => window.sessionStorage]) {
  try {
    migrateStorage(get());
  } catch {
    // Nothing stored, nothing lost.
  }
}
