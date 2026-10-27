// Themes: dark, light, the system's choice, and named colour themes. A colour theme sits on dark or
// light (data-theme) and recolours the page through data-palette (the tokens are in index.css);
// it also brings its own background colours for the glass design.

export type PaletteId = 'midnight' | 'carbon' | 'nightrace' | 'paddock' | 'green' | 'oled';
export type ThemeId = 'dark' | 'light' | 'system' | PaletteId;

export interface Palette {
  base: 'dark' | 'light';
  /** Background colours for the glass design; `accent` is the user's accent colour. */
  backdrop: [string, string, string];
  /** Solid panels without the colourful background, whatever the glass settings say. */
  solid?: boolean;
  /** The picker's swatch: the page and two colours on it. */
  swatch: [string, string, string];
}

export const PALETTES: Record<PaletteId, Palette> = {
  midnight: {
    base: 'dark',
    backdrop: ['#1d4ed8', '#0e7490', '#4338ca'],
    swatch: ['#040916', '#1d4ed8', '#0e7490'],
  },
  carbon: {
    base: 'dark',
    backdrop: ['accent', '#3f3f46', '#52525b'],
    swatch: ['#080808', '#3f3f46', '#71717a'],
  },
  nightrace: {
    base: 'dark',
    backdrop: ['#db2777', '#06b6d4', '#7c3aed'],
    swatch: ['#06020e', '#db2777', '#06b6d4'],
  },
  paddock: {
    base: 'light',
    backdrop: ['#f59e0b', '#fb7185', '#fdba74'],
    swatch: ['#efe8dc', '#f59e0b', '#fb7185'],
  },
  green: {
    base: 'dark',
    backdrop: ['#065f46', '#166534', '#b45309'],
    swatch: ['#03100a', '#166534', '#b45309'],
  },
  oled: {
    base: 'dark',
    backdrop: ['#000000', '#000000', '#000000'],
    solid: true,
    swatch: ['#000000', '#ffffff', '#000000'],
  },
};

export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];
export const THEME_IDS: ThemeId[] = ['dark', 'light', 'system', ...PALETTE_IDS];

export const paletteOf = (theme: ThemeId | undefined): Palette | undefined =>
  theme && theme in PALETTES ? PALETTES[theme as PaletteId] : undefined;

/** The page's data-theme: dark or light, or none to follow the system. */
export function baseTheme(theme: ThemeId): 'dark' | 'light' | undefined {
  if (theme === 'system') return undefined;
  return paletteOf(theme)?.base ?? (theme as 'dark' | 'light');
}

/** Puts a theme on a document's root element. */
export function applyTheme(root: HTMLElement, theme: ThemeId): void {
  const base = baseTheme(theme);
  if (base) root.setAttribute('data-theme', base);
  else root.removeAttribute('data-theme');
  if (paletteOf(theme)) root.dataset.palette = theme;
  else delete root.dataset.palette;
}
