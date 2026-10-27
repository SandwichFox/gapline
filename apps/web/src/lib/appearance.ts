// The look of the app: Glass (translucent panels over a colourful background, after Apple's
// Liquid Glass) or Classic (the original flat design), plus options that apply to both. It all
// ends up as attributes and CSS variables on <html>, so pop-out windows can copy it.

import { PALETTES, type PaletteId } from './themes';

export type Design = 'glass' | 'classic';
export type Backdrop = 'aurora' | 'gradient' | 'team';
export type Density = 'compact' | 'normal' | 'comfortable';

export interface Appearance {
  design: Design;
  /** Highlight colour, as #rrggbb. */
  accent: string;
  backdrop: Backdrop;
  /** Glass strength, 0–100: more blur and more see-through. */
  glass: number;
  /** Nearly opaque panels without blur (also when the system asks for less transparency). */
  reduceTransparency: boolean;
  /** The background bends at the edges of glass controls, like a lens (Chromium browsers). */
  refraction: boolean;
  density: Density;
  /** Text size in percent. */
  textScale: number;
  /** Panel corner radius in px; undefined is the design's own. */
  radius?: number;
  /** Space between dashboard panels in px. */
  panelGap: number;
  /** The colour theme, if one is chosen (see themes.ts). */
  palette?: PaletteId;
}

export const DEFAULT_APPEARANCE: Appearance = {
  design: 'glass',
  accent: '#e10600',
  backdrop: 'aurora',
  glass: 60,
  reduceTransparency: false,
  refraction: true,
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

const SPACING: Record<Density, number> = { compact: 0.875, normal: 1, comfortable: 1.125 };
/** Panel corner radius of each design, in px. */
export const DESIGN_RADIUS: Record<Design, number> = { glass: 24, classic: 8 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);

/** Colours of the background: the team colours of the favourite drivers, the theme's, or the default. */
export function backdropColors(a: Appearance, teamColors: string[]): [string, string, string] {
  const accent = isHex(a.accent) ? a.accent : DEFAULT_APPEARANCE.accent;
  const team = [...new Set(teamColors.filter(isHex).map((c) => c.toLowerCase()))];
  if (a.backdrop === 'team' && team.length) return [team[0]!, team[1] ?? accent, team[2] ?? '#3b2a8f'];
  const theme = a.palette && PALETTES[a.palette]?.backdrop;
  if (theme) return theme.map((c) => (c === 'accent' ? accent : c)) as [string, string, string];
  return [accent, '#1d4ed8', '#7c3aed'];
}

/** Solid panels: asked for, or the theme's own (High Contrast OLED Mode). */
const solid = (a: Appearance) => a.reduceTransparency || Boolean(a.palette && PALETTES[a.palette]?.solid);

/** Grid row height in px, so panels keep their content as text and spacing grow. */
export function rowHeight(a: Appearance): number {
  return Math.round(
    34 * (clamp(a.textScale, TEXT_SCALE.min, TEXT_SCALE.max) / 100) * (0.5 + SPACING[a.density] / 2),
  );
}

/** The CSS variables for <html>. */
export function appearanceVars(a: Appearance, teamColors: string[] = []): Record<string, string> {
  const strength = clamp(a.glass, 0, 100) / 100;
  const reduce = solid(a);
  const [bg1, bg2, bg3] = backdropColors(a, teamColors);
  return {
    '--accent': isHex(a.accent) ? a.accent : DEFAULT_APPEARANCE.accent,
    // Liquid glass is clear rather than frosted: stronger means less tint and a little more blur;
    // reduced is almost solid and sharp.
    '--glass-blur': `${reduce ? 0 : Math.round(6 + 18 * strength)}px`,
    '--glass-alpha': (reduce ? 0.94 : 0.72 - 0.4 * strength).toFixed(2),
    '--panel-radius': `${clamp(a.radius ?? DESIGN_RADIUS[a.design], RADIUS.min, RADIUS.max)}px`,
    '--spacing': `${0.25 * SPACING[a.density]}rem`,
    '--bg-1': bg1,
    '--bg-2': bg2,
    '--bg-3': bg3,
  };
}

/**
 * Whether the browser applies SVG filters behind elements (backdrop-filter: url()), which the
 * lens effect needs: Chromium does; Safari and Firefox keep the blur.
 */
export function supportsRefraction(): boolean {
  const ua = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData;
  return Boolean(ua?.brands.some((b) => /Chromium/i.test(b.brand)));
}

/** Writes the appearance onto a document's root element. */
export function applyAppearance(root: HTMLElement, a: Appearance, teamColors: string[] = []): void {
  root.dataset.design = a.design;
  const reduce = solid(a);
  const lens = a.design === 'glass' && a.refraction && !reduce && supportsRefraction();
  if (lens) root.dataset.refraction = '';
  else delete root.dataset.refraction;
  root.dataset.backdrop = a.backdrop;
  if (reduce) root.dataset.reduceTransparency = '';
  else delete root.dataset.reduceTransparency;
  for (const [k, v] of Object.entries(appearanceVars(a, teamColors))) root.style.setProperty(k, v);
  root.style.fontSize = `${clamp(a.textScale, TEXT_SCALE.min, TEXT_SCALE.max)}%`;
}
