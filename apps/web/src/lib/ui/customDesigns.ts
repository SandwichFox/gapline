// Custom designs: a stylesheet laid over a built-in design (it names which in its first comment),
// from the server's designs folder or uploaded in this browser. Checked here as on the server
// (checkCustomDesign): nothing that loads from elsewhere. Gapline neither makes nor checks what one
// looks like, so choosing one asks first (CustomDesigns), and `?design=f1` in the address turns it
// off again when it hides the way back.

import {
  checkCustomDesign,
  CUSTOM_DESIGN_ID,
  type CustomDesignError,
  type CustomDesignMeta,
} from '@gapline/core';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, ApiError } from '../data/api';
import { isDesign } from './designs';
import { useSettings } from './settings';

/** A design uploaded in this browser, kept in its storage. */
export interface LocalDesign extends CustomDesignMeta {
  id: string;
  fileName: string;
  css: string;
  added: number;
}

/** A design in the server's designs folder. */
export interface ServerDesign extends CustomDesignMeta {
  id: string;
  bytes: number;
  error?: CustomDesignError;
}

/** A custom design in the settings: where it is from and its id. */
export const customDesignKey = (source: 'server' | 'local', id: string) => `${source}:${id}`;

/** At most this many uploads are kept: each can take up to MAX_DESIGN_BYTES of the browser's storage. */
export const MAX_LOCAL_DESIGNS = 12;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\.css$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'design';

interface LocalDesigns {
  designs: LocalDesign[];
  /** Adds a stylesheet, if it may be a design; the same name again replaces the earlier one. */
  add(
    fileName: string,
    css: string,
  ): { ok: true; design: LocalDesign } | { ok: false; error: CustomDesignError | 'full' };
  remove(id: string): void;
}

export const useLocalDesigns = create<LocalDesigns>()(
  persist(
    (set, get) => ({
      designs: [],
      add: (fileName, css) => {
        const check = checkCustomDesign(css);
        if (!check.ok) return { ok: false, error: check.error };
        const id = slug(check.meta.name ?? fileName);
        const others = get().designs.filter((d) => d.id !== id);
        if (others.length >= MAX_LOCAL_DESIGNS) return { ok: false, error: 'full' };
        const design: LocalDesign = { ...check.meta, id, fileName, css, added: Date.now() };
        set({ designs: [...others, design] });
        return { ok: true, design };
      },
      remove: (id) => {
        set({ designs: get().designs.filter((d) => d.id !== id) });
        const settings = useSettings.getState();
        if (settings.customDesign === customDesignKey('local', id)) settings.set({ customDesign: undefined });
      },
    }),
    {
      name: 'gapline.designs',
      version: 1,
      // Only what still passes the check (storage can be edited by hand).
      merge: (persisted, current) => {
        const list = (persisted as Partial<LocalDesigns> | undefined)?.designs ?? [];
        return {
          ...current,
          designs: list.filter(
            (d) =>
              d && CUSTOM_DESIGN_ID.test(d.id) && typeof d.css === 'string' && checkCustomDesign(d.css).ok,
          ),
        };
      },
    },
  ),
);

export function useServerDesigns() {
  return useQuery({
    queryKey: ['designs'],
    queryFn: () => api<{ designs: ServerDesign[] }>('/api/designs'),
    staleTime: 60_000,
  });
}

/** The stylesheet of a custom design, once it is in and passes the check. */
export function useCustomDesignCss(key: string | undefined): string | undefined {
  const local = useLocalDesigns((s) =>
    key?.startsWith('local:')
      ? s.designs.find((d) => customDesignKey('local', d.id) === key)?.css
      : undefined,
  );
  const serverId = key?.startsWith('server:') ? key.slice('server:'.length) : undefined;
  const server = useQuery({
    queryKey: ['design', serverId],
    enabled: serverId !== undefined,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/designs/${encodeURIComponent(serverId!)}`);
      if (!res.ok) throw new ApiError(res.status, `${res.status}`);
      return res.text();
    },
  });
  const css = local ?? server.data;
  return css !== undefined && checkCustomDesign(css).ok ? css : undefined;
}

const STYLE_ID = 'gapline-custom-design';

/**
 * Puts a custom design's stylesheet into a document, after the app's own so it wins where both
 * say something, and marks the root with it; without one, takes both away.
 */
export function applyCustomDesign(doc: Document, key: string | undefined, css: string | undefined): void {
  const root = doc.documentElement;
  let style = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!key || css === undefined) {
    style?.remove();
    delete root.dataset.customDesign;
    return;
  }
  if (!style) {
    style = doc.createElement('style');
    style.id = STYLE_ID;
  }
  if (style.textContent !== css) style.textContent = css;
  if (doc.head.lastElementChild !== style) doc.head.appendChild(style);
  root.dataset.customDesign = key;
}

/** Copies the custom design from this document into another (a popped-out panel's window). */
export function syncCustomDesign(doc: Document): void {
  const style = document.getElementById(STYLE_ID);
  applyCustomDesign(doc, document.documentElement.dataset.customDesign, style?.textContent ?? undefined);
}

/**
 * `?design=f1` (or `broadcast`) in the address: that design, with no custom one. The way back when
 * a custom design hides the settings; it takes itself out of the address.
 */
export function applyDesignFromAddress(): void {
  const url = new URL(window.location.href);
  const design = url.searchParams.get('design');
  if (!isDesign(design)) return;
  useSettings.getState().set({ design, customDesign: undefined });
  url.searchParams.delete('design');
  window.history.replaceState(window.history.state, '', url);
}
