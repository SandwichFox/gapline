// The look of the app, after formula1.com: its colours and type, with options for the accent
// colour, density, text size, corners and spacing. It all ends up as CSS variables on <html>, so
// pop-out windows can copy it.

import { applyDesign, DEFAULT_DESIGN, DESIGN_RADIUS, isDesign, type DesignId } from './designs';
import type { PaletteId } from './themes';

export type Density = 'compact' | 'normal' | 'comfortable';

export interface Appearance {
  /** Highlight colour, as #rrggbb. */
  accent: string;
  density: Density;
  /** Text size in percent. */
  textScale: number;
  /** Panel corner radius in px; undefined is the design's own. */
  radius?: number;
  /** Space between dashboard panels in px. */
  panelGap: number;
  /** The colour theme, if one is chosen (see themes.ts). */
  palette?: PaletteId;
  /** The design (see designs.ts); it brings its own corners. */
  design?: DesignId;
}

export const DEFAULT_APPEARANCE: Appearance = {
  accent: '#e10600',
  density: 'normal',
  textScale: 100,
  panelGap: 16,
};

export const ACCENTS: { id: string; color: string }[] = [
  { id: 'f1', color: '#e10600' },
  { id: 'papaya', color: '#ff8000' },
  { id: 'teal', color: '#27f4d2' },
  { id: 'blue', color: '#3671c6' },
  { id: 'green', color: '#229971' },
  { id: 'pink', color: '#ff87bc' },
  { id: 'violet', color: '#8b5cf6' },
  { id: 'silver', color: '#a1a1aa' },
];

export const TEXT_SCALE = { min: 90, max: 125 };
export const RADIUS = { min: 0, max: 28 };
export const PANEL_GAP = { min: 4, max: 24 };
/** Panel corner radius of the F1 design, in px (formula1.com's cards). */
export const DEFAULT_RADIUS = DESIGN_RADIUS[DEFAULT_DESIGN];

/** The corners while the setting is left alone: the design's own. */
export const designRadius = (design: DesignId | undefined): number =>
  isDesign(design) ? DESIGN_RADIUS[design] : DEFAULT_RADIUS;

const SPACING: Record<Density, number> = { compact: 0.875, normal: 1, comfortable: 1.125 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);

/** Grid row height in px, so panels keep their content as text and spacing grow. */
export function rowHeight(a: Appearance): number {
  return Math.round(
    34 * (clamp(a.textScale, TEXT_SCALE.min, TEXT_SCALE.max) / 100) * (0.5 + SPACING[a.density] / 2),
  );
}

/** The CSS variables for <html>. */
export function appearanceVars(a: Appearance): Record<string, string> {
  return {
    '--accent': isHex(a.accent) ? a.accent : DEFAULT_APPEARANCE.accent,
    '--panel-radius': `${clamp(a.radius ?? designRadius(a.design), RADIUS.min, RADIUS.max)}px`,
    '--spacing': `${0.25 * SPACING[a.density]}rem`,
  };
}

/** Writes the appearance onto a document's root element: its variables and its design. */
export function applyAppearance(root: HTMLElement, a: Appearance): void {
  for (const [k, v] of Object.entries(appearanceVars(a))) root.style.setProperty(k, v);
  applyDesign(root, a.design);
  root.style.fontSize = `${clamp(a.textScale, TEXT_SCALE.min, TEXT_SCALE.max)}%`;
}
