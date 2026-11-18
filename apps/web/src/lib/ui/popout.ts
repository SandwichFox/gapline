// Panels popped out into their own window or an always-on-top Picture-in-Picture window.
// They are rendered through React portals, so they share the main window's state and stay in sync.

import { create } from 'zustand';
import { syncCustomDesign } from './customDesigns';
import type { PanelId } from './layout';

interface DocumentPictureInPicture {
  requestWindow(opts: { width: number; height: number }): Promise<Window>;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture;
  }
}

export const pipSupported = () => typeof window !== 'undefined' && 'documentPictureInPicture' in window;

interface PopoutState {
  windows: Partial<Record<PanelId, Window>>;
  open(id: PanelId, title: string, mode: 'window' | 'pip'): Promise<void>;
  close(id: PanelId): void;
}

/** Copies the app's styles and theme into another document. */
export function adoptStyles(doc: Document): void {
  for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) {
    const clone = node.cloneNode(true) as HTMLElement;
    if (clone instanceof HTMLLinkElement) clone.href = (node as HTMLLinkElement).href;
    doc.head.appendChild(clone);
  }
  syncTheme(doc);
}

export function syncTheme(doc: Document): void {
  const from = document.documentElement;
  const to = doc.documentElement;
  // Theme, design and the appearance variables (accent, corners, text size).
  for (const name of ['data-theme', 'data-palette', 'data-design']) {
    const value = from.getAttribute(name);
    if (value !== null) to.setAttribute(name, value);
    else to.removeAttribute(name);
  }
  to.style.cssText = from.style.cssText;
  to.lang = from.lang;
  syncCustomDesign(doc);
}

export const usePopouts = create<PopoutState>()((set, get) => ({
  windows: {},
  open: async (id, title, mode) => {
    const existing = get().windows[id];
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }
    const win =
      mode === 'pip' && window.documentPictureInPicture
        ? await window.documentPictureInPicture.requestWindow({ width: 560, height: 460 })
        : window.open('', `gapline-${id}`, 'popup,width=680,height=560');
    if (!win) return;
    const doc = win.document;
    doc.title = `${title} · Gapline`;
    adoptStyles(doc);
    doc.body.innerHTML = '';
    doc.body.style.margin = '0';
    const root = doc.createElement('div');
    root.id = 'popout-root';
    root.style.height = '100vh';
    doc.body.appendChild(root);
    win.addEventListener('pagehide', () => get().close(id));
    set({ windows: { ...get().windows, [id]: win } });
  },
  close: (id) => {
    const win = get().windows[id];
    if (!win) return;
    const next = { ...get().windows };
    delete next[id];
    set({ windows: next });
    if (!win.closed) win.close();
  },
}));

// Closing the dashboard closes its pop-outs.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    for (const w of Object.values(usePopouts.getState().windows)) w?.close();
  });
}
