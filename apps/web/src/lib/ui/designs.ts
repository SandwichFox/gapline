// Designs: how the app is laid out and set, on top of the colour theme (themes.ts). The F1 design
// is formula1.com's; Broadcast is the TV graphics' (wide type, a compact session strip with the
// layouts as tabs, a floating tab bar on phones); Studio is calm and light (warm paper and white
// cards, a labelled sidebar, the session as a header with its progress). A design other than F1
// goes on <html> as data-design; its rules are in index.css.

export const DESIGN_IDS = ['f1', 'broadcast', 'studio'] as const;
export type DesignId = (typeof DESIGN_IDS)[number];
export const DEFAULT_DESIGN: DesignId = 'f1';

export const isDesign = (value: unknown): value is DesignId =>
  typeof value === 'string' && (DESIGN_IDS as readonly string[]).includes(value);

/** Panel corner radius of each design, in px, while the corners setting is left alone. */
export const DESIGN_RADIUS: Record<DesignId, number> = { f1: 8, broadcast: 12, studio: 16 };

/**
 * What the newer designs (Broadcast and Studio) share over the F1 design's layout: the session as a
 * strip with the layouts as tabs and What did I miss? as a menu, the panels' switches beside their
 * titles, one panel at a time on phones, pages headed plainly, the start page's grid and the
 * strategy panels drawn as graphics. How each looks is its own (index.css).
 */
export const isNewDesign = (design: DesignId | undefined): boolean =>
  design === 'broadcast' || design === 'studio';

/** Puts a design on a document's root element. */
export function applyDesign(root: HTMLElement, design: DesignId | undefined): void {
  if (design && design !== DEFAULT_DESIGN && isDesign(design)) root.dataset.design = design;
  else delete root.dataset.design;
}
