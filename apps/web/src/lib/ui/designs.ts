// Designs: how the app is laid out and set, on top of the colour theme (themes.ts). The F1 design
// is formula1.com's; Broadcast is the TV graphics' (wide type, a compact session strip with the
// layouts as tabs, a floating tab bar on phones). A design other than F1 goes on <html> as
// data-design; its rules are in index.css.

export const DESIGN_IDS = ['f1', 'broadcast'] as const;
export type DesignId = (typeof DESIGN_IDS)[number];
export const DEFAULT_DESIGN: DesignId = 'f1';

export const isDesign = (value: unknown): value is DesignId =>
  typeof value === 'string' && (DESIGN_IDS as readonly string[]).includes(value);

/** Panel corner radius of each design, in px, while the corners setting is left alone. */
export const DESIGN_RADIUS: Record<DesignId, number> = { f1: 8, broadcast: 12 };

/** Puts a design on a document's root element. */
export function applyDesign(root: HTMLElement, design: DesignId | undefined): void {
  if (design && design !== DEFAULT_DESIGN && isDesign(design)) root.dataset.design = design;
  else delete root.dataset.design;
}
